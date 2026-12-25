/**
 * What happens with a WhatsApp message that somebody sends to ByKonsol. Meta can deliver the same message twice, also at the
 * same moment. So every path first saves the message, and only the delivery that saved it acts and answers.
 */
import { createHash } from 'crypto'
import { speaker } from '@/infra/i18n/speaker'
import { needed } from '@/shared/lib/answers'
import type { AnyDb } from '@/infra/supabase/types'
import { waConfirmLink, waMatchShipment, waOpenShipments, waStepAction, waUserByPhone } from '../data/api'
import {
  alreadySaved,
  lastShipmentOfPhone,
  saveIncoming,
  saveReply,
  saveSender,
  shipmentOfMessage,
  shipmentReference,
  stepShipment,
  storeMedia,
  type WaRow,
} from '../data/waInbound'
import { fetchMedia, sendText } from './whatsapp'

type Media = { id?: string; mime_type?: string; caption?: string; filename?: string }
/** the parts of a Meta WhatsApp webhook message that are read here */
export type WaMessage = {
  id: string
  from?: string
  type: string
  text?: { body?: string }
  button?: { text?: string; payload?: string }
  interactive?: { button_reply?: { id?: string; title?: string } }
  context?: { id?: string }
  document?: Media
} & Record<string, unknown>

type Who = { user_id: string; name: string; organization_id: string; company: string; language?: string | null }
type Place = { shipment: string | null; step: string | null }
/** one message on its way through: the row to save and who sent it */
type Inbound = { db: AnyDb; m: WaMessage; from: string; text: string; row: WaRow }
type Known = Inbound & { who: Who }

const MEDIA = ['image', 'document', 'video', 'audio', 'sticker']
/** a message within this time of the last one goes to the same shipment */
const SAME_SHIPMENT_MS = 30 * 60 * 1000

const mediaOf = (m: WaMessage) => (MEDIA.includes(m.type) ? (m[m.type] as Media | undefined) : undefined)
const textOf = (m: WaMessage) =>
  m.text?.body || m.button?.text || m.interactive?.button_reply?.title || mediaOf(m)?.caption || ''

/** A text in the language of the person */
const inLanguage = async (english: string, who: Who | null) => (await speaker(who?.language))(english)

async function reply(i: Inbound, english: string, who: Who | null, shipment: string | null = null) {
  const text = await inLanguage(english, who)
  const r = await sendText(i.from, text, i.m.id)
  await saveReply(i.db, {
    direction: 'out',
    organization_id: who?.organization_id || null,
    user_id: who?.user_id || null,
    phone: i.from,
    kind: 'reply',
    body: text,
    wa_id: r.id || null,
    shipment_id: shipment,
    status: r.id ? 'sent' : 'failed',
    error: r.error || null,
    sent_at: r.id ? new Date().toISOString() : null,
  })
}

/** "LINK 123456", sent from the link button of the profile */
async function link(i: Inbound, code: string) {
  if (!(await saveIncoming(i.db, { ...i.row, event: 'link' }))) return
  const { data: r } = await waConfirmLink(i.db, { p_phone: i.from, p_code: code })
  if (!r?.ok) {
    const failed =
      'That code is not valid or has expired. Open your profile in MyLogistics and press LINK WHATSAPP again.'
    return reply(i, failed, null)
  }
  const { data: w } = await waUserByPhone(i.db, { p_phone: i.from })
  const who: Who = {
    ...{ organization_id: '', ...w },
    ...{ user_id: r.user_id, name: r.name, company: r.company },
  }
  await saveSender(i.db, i.m.id, who)
  await reply(
    i,
    `✓ Linked. This WhatsApp now belongs to ${r.name} at ${r.company} in MyLogistics. Alerts will arrive here; reply to an alert to file photos or documents on that shipment.`,
    who,
  )
}

async function unknownSender(i: Inbound) {
  if (!(await saveIncoming(i.db, { ...i.row, event: 'unknown' }))) return
  await reply(
    i,
    'This number is not linked to a MyLogistics user. Sign in to the portal and use LINK WHATSAPP in your profile.',
    null,
  )
}

/** A tap on DONE or HELP under an alert. */
async function stepButton(i: Known, act: string, step: string, shipment: string | null) {
  const event = act === 'done' ? 'step_done' : 'help'
  if (!(await saveIncoming(i.db, { ...i.row, event, shipment_id: shipment, shipment_step_id: step }))) return
  if (act === 'help') {
    const noted =
      'Noted. Your request for help is on the shipment in the portal. Write here what you need and it will be filed with it.'
    return reply(i, noted, i.who, shipment)
  }
  const { data: r } = await waStepAction(i.db, {
    p_user: i.who.user_id,
    p_ss: step,
    p_status: 'COMPLETED',
    p_outcome: null,
  })
  const answer = r?.ok
    ? `✓ ${r.reference} · "${r.step}" marked done.`
    : `Not done: ${r?.error || 'this step cannot be completed from WhatsApp'}. Open the portal to act on it.`
  await reply(i, answer, i.who, shipment)
}

/** The shipment a message is about: the alert it answers, a reference in the text, or the shipment of a moment ago. */
async function findPlace(i: Known): Promise<Place> {
  const orig = i.row.context_wa_id ? await shipmentOfMessage(i.db, i.row.context_wa_id) : null
  if (orig?.shipment_id) return { shipment: orig.shipment_id, step: orig.shipment_step_id }
  const hit = i.text ? needed(await waMatchShipment(i.db, { p_company: i.who.organization_id, p_text: i.text })) : null
  const shipment = hit || (await lastShipmentOfPhone(i.db, i.from, new Date(Date.now() - SAME_SHIPMENT_MS)))
  return { shipment, step: orig?.shipment_step_id || null }
}

/** Photos and documents go to private storage. The path follows from the message, so a second delivery stores nothing new. */
async function keepMedia(i: Known, media: Media & { id: string }, shipment: string | null) {
  const name = i.m.document?.filename || `${i.m.type}-${i.m.id.slice(-8)}`
  const kept: Partial<WaRow> = { media_id: media.id, media_mime: media.mime_type || null, media_name: name }
  const file = await fetchMedia(media.id)
  if (!file) return kept
  const safe = name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80)
  const unique = createHash('sha256').update(i.m.id).digest('hex').slice(0, 16)
  const path = `${i.who.organization_id}/${shipment || 'unfiled'}/${unique}-${safe}`
  return (await storeMedia(i.db, path, file)) ? { ...kept, media_path: path } : kept
}

async function fileMessage(i: Known, place: Place) {
  const media = mediaOf(i.m)
  const kept = media?.id ? await keepMedia(i, { ...media, id: media.id }, place.shipment) : {}
  const row = { ...i.row, ...kept, event: 'message', shipment_id: place.shipment, shipment_step_id: place.step }
  if (!(await saveIncoming(i.db, row))) return

  if (place.shipment) {
    if (!MEDIA.includes(i.m.type)) return
    const reference = await shipmentReference(i.db, place.shipment)
    return reply(i, `✓ Filed on ${reference || 'the shipment'}.`, i.who, place.shipment)
  }
  const { data: open } = await waOpenShipments(i.db, { p_company: i.who.organization_id })
  const refs = ((open as { reference: string | null }[] | null) || []).map(o => o.reference).filter(Boolean)
  const example = refs.length ? `, e.g. ${refs.slice(0, 6).join(', ')}` : ''
  await reply(
    i,
    `Saved in MyLogistics for ${i.who.company}. To file it on a shipment, reply to an alert or send the shipment reference${example}.`,
    i.who,
  )
}

/** The row to save for a message */
const rowOf = (m: WaMessage, from: string, text: string): WaRow => ({
  direction: 'in',
  phone: from,
  kind: m.type,
  body: text || null,
  wa_id: m.id,
  context_wa_id: m.context?.id || null,
  status: 'received',
})

/** What was pressed, by its id: "ss:<step>:done" */
const pressed = (m: WaMessage) => (m.button?.payload || m.interactive?.button_reply?.id || '').split(':')
/** The step a button under an alert belongs to, and which button it was */
async function tapped(i: Inbound) {
  const [kind, stepId, act] = pressed(i.m)
  const step = kind === 'ss' && stepId ? await stepShipment(i.db, stepId) : null
  return { step, act: act === 'done' || act === 'help' ? act : null }
}

/** Handles one message. Throws only when it could not be saved: then Meta has to deliver it again. */
export async function handleIncoming(db: AnyDb, m: WaMessage) {
  const from = String(m.from || '').replace(/[^0-9]/g, '')
  if (!from || !m.id || (await alreadySaved(db, m.id))) return
  const text = textOf(m)
  const row = rowOf(m, from, text)
  const i: Inbound = { db, m, from, text, row }

  const code = /^\s*LINK\s+(\d{6})\s*$/i.exec(m.text?.body || '')
  if (code) return link(i, code[1])

  // a sender who cannot be looked up now is not a stranger: nothing is saved yet, so Meta delivers it again
  const who = needed(await waUserByPhone(db, { p_phone: from })) as Who | null
  if (!who) return unknownSender(i)
  const known: Known = { ...i, who, row: { ...row, organization_id: who.organization_id, user_id: who.user_id } }

  await fromKnown(known)
}

/** A message of a person of ByKonsol: a button under an alert, or something to file */
async function fromKnown(known: Known) {
  const { step, act } = await tapped(known)
  if (step && act) return stepButton(known, act, step.id, step.shipment_id)
  await fileMessage(known, step?.shipment_id ? { shipment: step.shipment_id, step: step.id } : await findPlace(known))
}
