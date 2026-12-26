import type { AnyDb } from '@/infra/supabase/types'
import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import nodemailer from 'nodemailer'
import { createClient } from '@/infra/supabase/server'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { answerTo, fileInSent, sendRaw, toText } from '@/features/messaging/mailServer'
import { hasLogin, withToken } from '@/features/messaging/mailServer'
import { fields, id, listOf, numberIn, oneOf, rawText, readBody, text } from '@/infra/http/input'
import {
  emailMyMailboxes,
  emailRecordSent,
  emailSmtpCreds,
  threadMailbox,
  downloadAttachment,
  messageAttachments,
  uploadAttachment,
  removeAttachment,
  setMessageAttachments,
} from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * Send an email as a person (new / reply / reply all / forward).
 * Body: { kind, mailbox_id, thread_id?, mode, to[], cc[], bcc[], subject, html,
 *         attachments: [{ path, name, mime }]            -- files the user uploaded to their outbox
 *         forward_files: [{ message_id, index }] }       -- attachments of an earlier message (forward)
 */
const MAIL = {
  kind: oneOf('shared', 'personal'),
  mailbox_id: id,
  thread_id: id,
  mode: text,
  to: listOf(text),
  cc: listOf(text),
  bcc: listOf(text),
  subject: text,
  html: rawText,
  attachments: listOf(fields({ path: rawText, name: rawText, mime: text })),
  forward_files: listOf(fields({ message_id: id, index: numberIn(0, 1000) })),
}

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/
const MAX_BYTES = 20 * 1024 * 1024
const clean = (list: string[]) => Array.from(new Set(list.map(s => s.toLowerCase()).filter(Boolean)))
type Attached = { name: string; mime: string; content: Buffer; from?: string }

type Stored = { storage_path?: string; name?: string; mime?: string }
async function fileOf(admin: AnyDb, path: string, att: Stored): Promise<Attached> {
  const name = att.name || 'attachment'
  const { data, error } = await downloadAttachment(admin, path)
  if (error || !data) throw new Error(`Could not read ${name}`)
  return { name, mime: att.mime || 'application/octet-stream', content: Buffer.from(await data.arrayBuffer()) }
}

/** The chosen attachments of the emails that are forwarded. One that cannot be read stops it: never sent without it in silence. */
async function forwardedFiles(db: AnyDb, admin: AnyDb, chosen: { message_id: string; index: number | null }[]) {
  const files: Attached[] = []
  for (const f of chosen) {
    if (f.index === null) continue
    const { data: m, error: hidden } = await messageAttachments(db, f.message_id) // RLS: must see it
    if (hidden) throw new Error('Could not read the file')
    const att = (m?.attachments as Stored[] | null)?.[f.index]
    if (att?.storage_path) files.push(await fileOf(admin, att.storage_path, att))
  }
  return files
}

type Mail = Awaited<ReturnType<typeof readBody<typeof MAIL>>>
type Creds = NonNullable<Awaited<ReturnType<typeof emailSmtpCreds>>['data']>
type People = { to: string[]; cc: string[]; bcc: string[] }

/** What is wrong with the addresses, or empty. */
function addressProblem({ to, cc, bcc }: People) {
  const all = [...to, ...cc, ...bcc]
  const bad = all.filter(a => !EMAIL.test(a))
  if (!to.length) return 'Add at least one recipient'
  if (bad.length) return `Check these addresses: ${bad.join(', ')}`
  return all.length > 50 ? 'Up to 50 recipients per email' : ''
}

const NEW_CONVERSATION = { id: null, inReplyTo: null, references: [] as string[] }
/** The conversation that is answered or forwarded: it must be visible to the person and belong to this mailbox. Null when it is not. */
async function conversation(db: AnyDb, b: Mail) {
  const { data: t } = await threadMailbox(db, b.thread_id)
  const mailbox = b.kind === 'shared' ? t?.mailbox_id : t?.user_mailbox_id
  if (!t || mailbox !== b.mailbox_id) return null
  const { inReplyTo, references } = b.mode === 'forward' ? NEW_CONVERSATION : await answerTo(db, t.id)
  return { id: t.id as string | null, inReplyTo, references }
}
type Conversation = NonNullable<Awaited<ReturnType<typeof conversation>>>

/** The files the sender uploaded for this e-mail: only from their own outbox. */
async function ownFiles(admin: AnyDb, outbox: string, chosen: Mail['attachments']) {
  const files: Attached[] = []
  for (const a of chosen) {
    if (!a.path.startsWith(outbox)) throw new Error('Attachment not found')
    const { data, error } = await downloadAttachment(admin, a.path)
    if (error || !data) throw new Error(`Could not read ${a.name}`)
    files.push({
      name: a.name,
      mime: a.mime || data.type || 'application/octet-stream',
      content: Buffer.from(await data.arrayBuffer()),
      from: a.path,
    })
  }
  return files
}

/** Moves the attachments next to the conversation and writes down where they are. */
async function keepFiles(admin: AnyDb, rec: { company: string; thread: string; message: string }, files: Attached[]) {
  const meta: { name: string; size: number; mime: string; storage_path: string | null }[] = []
  for (const [i, f] of files.entries()) {
    const path = `${rec.company}/${rec.thread}/${rec.message}/${i}-${f.name.replace(/[^\w.\-() ]+/g, '_').slice(-120)}`
    const up = await uploadAttachment(admin, path, f.content, f.mime)
    meta.push({ name: f.name, size: f.content.length, mime: f.mime, storage_path: up.error ? null : path })
    if (f.from) await removeAttachment(admin, f.from)
  }
  await setMessageAttachments(admin, rec.message, meta)
}

/** Builds the message once and sends it. Returns the same copy for Sent. */
async function sendOut(
  cred: Creds,
  accessToken: string | undefined,
  { to, cc, bcc }: People,
  mail: { subject: string; html: string; text: string; messageId: string; files: Attached[]; talk: Conversation },
) {
  const { subject, html, text, messageId, files, talk } = mail
  const address = String(cred.email)
  const built = await nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' }).sendMail({
    from: cred.display_name ? { name: String(cred.display_name), address } : address,
    to,
    cc: cc.length ? cc : undefined, // the bcc addresses are only in the envelope below, never in the e-mail itself
    subject,
    html,
    text,
    messageId,
    inReplyTo: talk.inReplyTo || undefined,
    references: talk.references.length ? talk.references : undefined,
    headers: { 'X-Mailer': 'MyLogistics' },
    attachments: files.map(f => ({ filename: f.name, content: f.content, contentType: f.mime })),
  })
  const raw = built.message as Buffer
  const failed = await sendRaw(cred, accessToken, [...to, ...cc, ...bcc], raw)
  return failed ? refuse(failed, 502) : raw
}

/** The saved sign-in of the mailbox, with a fresh token when it uses one. */
async function signInOf(admin: AnyDb, b: Mail) {
  const { data: cred, error } = await emailSmtpCreds(admin, { p_kind: b.kind, p_mailbox: b.mailbox_id })
  if (error || !hasLogin(cred)) return refuse('This mailbox has no saved sign-in. Reconnect it in Email Setup.', 400)
  try {
    return { cred, accessToken: (await withToken(cred)).accessToken }
  } catch (e) {
    return refuse(errorText(e), 400)
  }
}

/** The sender's own uploads, and the chosen files of the message that is forwarded; together up to 20 MB */
async function allFiles(db: AnyDb, admin: AnyDb, outbox: string, b: Mail) {
  try {
    const files = [
      ...(await ownFiles(admin, outbox, b.attachments)),
      ...(await forwardedFiles(db, admin, b.forward_files)),
    ]
    const size = files.reduce((s, f) => s + f.content.length, 0)
    return size > MAX_BYTES ? refuse('Attachments are over 20 MB in total', 400) : files
  } catch (e) {
    return refuse(errorText(e), 400)
  }
}

/** May this person send from this mailbox (shared = their function, personal = their own), and which conversation is it? */
async function allowedTalk(db: AnyDb, b: Mail) {
  const { data: mine, error } = await emailMyMailboxes(db)
  if (error) return refuse('Something went wrong. Please try again.', 503)
  const box = (mine || []).find(m => m.mailbox_id === b.mailbox_id && m.kind === b.kind && m.is_active)
  if (!box) return refuse('You cannot send from this mailbox', 403)
  const talk = b.thread_id ? await conversation(db, b) : NEW_CONVERSATION
  return talk ?? refuse('This conversation is not in that mailbox', 403)
}

type Sent = {
  cred: Creds
  people: People
  talk: Conversation
  mail: { subject: string; html: string; text: string; messageId: string }
  files: Attached[]
}
/** Writes the sent e-mail down in its conversation, or in a new one */
const recorded = (admin: AnyDb, user: string, b: Mail, { cred, people, talk, mail, files }: Sent) =>
  emailRecordSent(admin, {
    p_kind: b.kind,
    p_mailbox: b.mailbox_id,
    p_thread: talk.id,
    p_user: user,
    p_msg: {
      message_id: mail.messageId,
      in_reply_to: talk.inReplyTo,
      references: talk.references,
      from: String(cred.email).toLowerCase(),
      from_name: cred.display_name,
      ...people,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      has_attachments: files.length > 0,
    },
  })

/** The person, the mailbox and the addresses of a call, or why it cannot be sent */
async function readMail(req: NextRequest) {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return refuse('Please sign in again', 401)
  const b = await readBody(req, MAIL, { large: true })
  if (!b.mailbox_id || !b.kind) return refuse('Choose a mailbox', 400)
  const people = { to: clean(b.to), cc: clean(b.cc), bcc: clean(b.bcc) }
  const wrong = addressProblem(people)
  return wrong ? refuse(wrong, 400) : { supabase, user: data.user, b, people }
}

// the mail with all it needs, or why it may not go
async function readyMail(req: NextRequest, admin: ReturnType<typeof createAdminClient>) {
  const asked = await readMail(req)
  if (asked instanceof Response) return asked
  const { supabase, user, b } = asked
  const talk = await allowedTalk(supabase, b)
  if (talk instanceof Response) return talk
  const signIn = await signInOf(admin, b)
  if (signIn instanceof Response) return signIn
  const files = await allFiles(supabase, admin, `${signIn.cred.organization_id}/outbox/${user.id}/`, b)
  return files instanceof Response ? files : { ...asked, ...signIn, talk, files }
}

const newMessageId = (from: string) => `<${randomUUID()}@${from.split('@')[1] || 'bykonsol.app'}>`

export async function POST(req: NextRequest) {
  const admin = createAdminClient()
  const ready = await readyMail(req, admin)
  if (ready instanceof Response) return ready
  const { user, b, people, talk, cred, accessToken, files } = ready

  // send it, then file the same copy in Sent
  const messageId = newMessageId(String(cred.email))
  const mail = { subject: b.subject || '(no subject)', html: b.html, text: toText(b.html), messageId }
  const raw = await sendOut(cred, accessToken, people, { ...mail, files, talk })
  if (raw instanceof Response) return raw
  const filed = await fileInSent(cred, accessToken, people.bcc, raw)

  // record it in ByKONSOL and move the attachments next to the conversation
  const { data: rec, error: rErr } = await recorded(admin, user.id, b, { cred, people, talk, mail, files })
  if (rErr)
    return NextResponse.json({ ok: true, warning: 'Sent, but MyLogistics could not file a copy: ' + rErr.message })
  if (files.length && rec?.message) await keepFiles(admin, rec, files)
  return NextResponse.json({ ok: true, thread_id: rec?.thread, message_id: rec?.message, filed_in_sent: filed })
}
