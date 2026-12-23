/**
 * Fetches the messages that people in WeChat sent. WeCom only says "there is something new"; the messages are asked for page by page.
 * A page is saved before its place is remembered, and a message that comes twice is saved once, so a break never loses one.
 */
import { createHash } from 'crypto'
import type { AnyDb } from '@/infra/supabase/types'
import { alreadySaved, saveDeliveryStatus, storeMedia } from '../data/waInbound'
import { accountsInUse, saveCursor, saveSynced, saveWecomMessage } from '../data/wecomInbound'
import { kfDownload, kfMessages, nicknames, wecomKeys, type KfMessage, type WecomKeys } from './wecom'

const FROM_PERSON = 3
const FROM_WECOM = 4
const FROM_COLLEAGUE = 5
/** More than 4,000 messages at once wait for the next run. */
const MAX_PAGES = 20
const MEDIA = ['image', 'voice', 'video', 'file']

type Account = Awaited<ReturnType<typeof accountsInUse>>[number]
type Part = Record<string, string | number | undefined>
const part = (m: KfMessage, name: string) => (m[name] || {}) as Part

const joined = (...words: (string | number | undefined)[]) => words.filter(Boolean).join(' · ')
const WORDS = new Map<string | undefined, (p: Part) => string>([
  ['text', p => String(p.content || '')],
  ['location', p => joined(p.name, p.address, `${p.latitude}, ${p.longitude}`)],
  ['link', p => joined(p.title, p.url)],
  ['miniprogram', p => String(p.title || '')],
  ...MEDIA.map(type => [type, () => ''] as const),
])

/** What a message says, in words that can be read and searched. */
export const wordsOf = (m: KfMessage) =>
  WORDS.get(m.msgtype)?.(part(m, m.msgtype || '')) ?? `[${m.msgtype || 'message'}]`

/** Why WeChat did not deliver an answer (fail_type of WeCom). */
const NOT_DELIVERED: Record<number, string> = {
  4: 'More than 48 hours have passed. The person has to write again first',
  5: 'The conversation was closed in WeCom',
  6: 'All 5 answers are used. The person has to write again first',
  8: 'WeCom has not verified the organization of the account yet',
  10: 'The person does not accept messages from this account',
  11: 'Nobody of the account has signed in to the WeCom app yet',
}

async function handleEvent(db: AnyDb, m: KfMessage) {
  const e = part(m, 'event')
  if (e.event_type === 'msg_send_fail' && e.fail_msgid)
    await saveDeliveryStatus(
      db,
      String(e.fail_msgid),
      'failed',
      NOT_DELIVERED[Number(e.fail_type)] || 'WeChat did not deliver this message',
    )
  if (e.event_type === 'user_recall_msg' && e.recall_msgid)
    await saveDeliveryStatus(db, String(e.recall_msgid), 'recalled', null)
}

const ENDING: Record<string, string> = { image: '.jpg', voice: '.amr', video: '.mp4' }

const madeUpName = (m: KfMessage, unique: string) =>
  `${m.msgtype}-${unique.slice(0, 6)}${ENDING[m.msgtype || ''] || ''}`

/** Photos and documents go to private storage. The path follows from the message, so a second delivery stores nothing new. */
async function keepFile(db: AnyDb, keys: WecomKeys, account: Account, m: KfMessage) {
  const media = part(m, m.msgtype || '').media_id
  if (!media) return {}
  const unique = createHash('sha256').update(m.msgid).digest('hex').slice(0, 16)
  const file = await kfDownload(keys, String(media))
  const name = file?.name || madeUpName(m, unique)
  const kept = { media_id: String(media), media_name: name, media_mime: file?.mime || null }
  if (!file) return kept
  const safe = name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)
  const path = `${account.organization_id}/wecom/${unique}-${safe}`
  return (await storeMedia(db, path, { data: file.data.buffer, mime: file.mime }))
    ? { ...kept, media_path: path }
    : kept
}

/** A message that can be saved: it has an id, a sender and a time, and comes from the person or a colleague. */
const complete = (m: KfMessage): m is KfMessage & { external_userid: string } =>
  !!m.msgid && !!m.external_userid && !!Number(m.send_time) && [FROM_PERSON, FROM_COLLEAGUE].includes(m.origin || 0)

async function handleMessage(db: AnyDb, keys: WecomKeys, account: Account, m: KfMessage, names: Map<string, string>) {
  if (m.origin === FROM_WECOM) return handleEvent(db, m)
  if (!complete(m) || (await alreadySaved(db, m.msgid))) return
  await saveWecomMessage(db, account.id, {
    ...{ msgid: m.msgid, external_userid: m.external_userid, send_time: Number(m.send_time) },
    direction: m.origin === FROM_PERSON ? 'in' : 'out',
    kind: m.msgtype || 'text',
    body: wordsOf(m) || null,
    nickname: names.get(m.external_userid) || null,
    ...(await keepFile(db, keys, account, m)),
  })
}

/** Saves one page. The names of the people are asked for once. */
async function savePage(db: AnyDb, keys: WecomKeys, account: Account, list: KfMessage[]) {
  const people = list.filter(m => m.origin === FROM_PERSON).map(m => m.external_userid || '')
  const names = await nicknames(keys, [...new Set(people.filter(Boolean))])
  for (const m of list) await handleMessage(db, keys, account, m, names)
}

/** Fetches everything new of one account. Returns what went wrong, null when all is saved. */
async function syncAccount(db: AnyDb, keys: WecomKeys, account: Account, token?: string): Promise<string | null> {
  let cursor = account.sync_cursor
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await kfMessages(keys, account.open_kfid, cursor, token)
    if (!r.data) return r.error || 'WeCom did not answer'
    await savePage(db, keys, account, r.data.msg_list || [])
    if (r.data.next_cursor) {
      cursor = r.data.next_cursor
      const { error } = await saveCursor(db, account.id, cursor)
      if (error) return 'The place in the messages was not saved'
    }
    if (!r.data.has_more) return null
  }
  return null
}

/** Fetches the new messages of one account (WeCom called) or of all accounts in use (every half hour). */
export async function syncWecom(db: AnyDb, only?: { openKfid: string; token: string }) {
  const keys = await wecomKeys()
  if (!keys?.secret) return { accounts: 0, failed: 0 }
  const accounts = await accountsInUse(db, only?.openKfid)
  let failed = 0
  for (const a of accounts) {
    const problem = await syncAccount(db, keys, a, only?.token).catch((e: Error) => e.message)
    if (problem) failed++
    await saveSynced(db, a.id, problem)
  }
  return { accounts: accounts.length, failed }
}
