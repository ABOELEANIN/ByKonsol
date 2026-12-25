import { ImapFlow, type FetchMessageObject } from 'imapflow'
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser'
import nodemailer from 'nodemailer'
import { mailHost } from './mailHost'

/** Server-only helpers for IMAP/SMTP mailboxes (custom domains, Gmail with an app password, M365 with IMAP). */

export type ImapJob = {
  kind: 'shared' | 'personal'
  id: string
  organization_id: string
  email: string
  host: string
  port: number
  secure: boolean
  user: string
  password: string
  auth?: 'password' | 'google' | 'microsoft'
  refresh_token?: string | null
  accessToken?: string
  cursor: { folders?: Record<string, { uidValidity: string; lastUid: number }> }
}

export type OutMessage = {
  key: string
  message_id: string | null
  in_reply_to: string | null
  references: string[]
  from: string | null
  from_name: string | null
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string | null
  html: string | null
  text: string | null
  date: string | null
  seen: boolean
  folder: string
  attachments: { name: string; size: number; mime: string }[]
  _files?: { name: string; mime: string; content: Buffer }[]
}

const FIRST_SYNC_DAYS = 30
const FIRST_SYNC_MAX = 150 // messages per folder on the very first sync
const PER_RUN_MAX = 120 // messages per folder per run afterwards
const MAX_SOURCE_BYTES = 15 * 1024 * 1024
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024

/** Sign-in for a mailbox: a password, or a Google access token (Gmail connected with "Sign in with Google"). */
type MailAuth = {
  host: string
  port: number
  secure: boolean
  user: string
  password?: string | null
  accessToken?: string | null
}

export async function imapClient(o: MailAuth) {
  const client = new ImapFlow({
    ...(await mailHost('imap', o.host, o.port || 993)),
    secure: o.secure !== false,
    auth: o.accessToken ? { user: o.user, accessToken: o.accessToken } : { user: o.user, pass: o.password || '' },
    logger: false,
    socketTimeout: 40_000,
    greetingTimeout: 15_000,
    connectionTimeout: 15_000,
  })
  // a connection that breaks also fails the command that waits for it; an event nobody listens to would stop the server
  client.on('error', () => {})
  return client
}

/** What is wrong with a connection, in the order it is looked for. */
const TROUBLE: { re: RegExp; says: string }[] = [
  { re: /ENOTFOUND|getaddrinfo/i, says: 'the server name was not found. Check the host.' },
  { re: /ECONNREFUSED/i, says: 'the server refused the connection. Check the port.' },
  {
    re: /timed? ?out|ETIMEDOUT/i,
    says: 'no answer from the server. Check the host and port, or the server may block outside connections.',
  },
]
const SECURE = {
  re: /certificate|self.signed|SSL|TLS|wrong version/i,
  says: 'secure connection failed. Try switching SSL on or off to match the port (993/465 = SSL on, 143/587 = SSL off).',
}
/** What is wrong with a sign-in. */
const SIGN_IN: { re: RegExp; says: string }[] = [
  {
    re: /SmtpClientAuthentication is disabled|5\.7\.139|5\.7\.3/i,
    says: 'Microsoft 365 blocks sending for this mailbox. An admin must switch on "Authenticated SMTP" for it in the Microsoft 365 admin centre (Users → the user → Mail → Manage email apps).',
  },
  {
    re: /XOAUTH|oauth|invalid_grant/i,
    says: 'the provider refused the sign-in. Reconnect the mailbox in Email Setup.',
  },
  {
    re: /^/,
    says: 'the server refused the username or password. Gmail and Microsoft 365 need an app password, not your normal password.',
  },
]
const IS_SIGN_IN = /auth|credential|password|login|535|534|invalid user/i

type MailError = Partial<Record<'responseText' | 'response' | 'message' | 'code', string>> & {
  authenticationFailed?: boolean
}
const reasonOf = (e: MailError | null) => String([e?.responseText, e?.response, e?.message, e].find(Boolean) || '')

/** Plain-language explanation of common connection failures. */
export function friendlyError(err: unknown, what: 'IMAP' | 'SMTP' = 'IMAP'): string {
  const e = err as MailError | null
  const raw = reasonOf(e)
  const known =
    e?.authenticationFailed || IS_SIGN_IN.test(raw)
      ? SIGN_IN.find(x => x.re.test(raw))
      : TROUBLE.find(x => x.re.test(raw) || x.re.test(String(e?.code || ''))) || [SECURE].find(x => x.re.test(raw))
  return `${what}: ${known?.says || raw.slice(0, 200) || 'connection failed'}`
}

export async function testImap(o: { host: string; port: number; secure: boolean; user: string; password: string }) {
  let c: ImapFlow | undefined
  try {
    c = await imapClient(o)
    await c.connect()
    const list = await c.list()
    await c.logout()
    return { ok: true as const, folders: list.length }
  } catch (e) {
    try {
      c?.close()
    } catch {}
    return { ok: false as const, error: friendlyError(e, 'IMAP') }
  }
}

export async function smtpTransport(o: MailAuth) {
  return nodemailer.createTransport({
    ...(await mailHost('smtp', o.host, o.port || 465)),
    secure: o.secure !== false,
    auth: o.accessToken
      ? { type: 'OAuth2', user: o.user, accessToken: o.accessToken }
      : { user: o.user, pass: o.password || '' },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 40_000,
  })
}

export async function testSmtp(o: { host: string; port: number; secure: boolean; user: string; password: string }) {
  try {
    await (await smtpTransport(o)).verify()
    return { ok: true as const }
  } catch (e) {
    return { ok: false as const, error: friendlyError(e, 'SMTP') }
  }
}

const addrs = (a: AddressObject | AddressObject[] | undefined) =>
  (Array.isArray(a) ? a : a ? [a] : [])
    .flatMap(x => x.value || [])
    .map(v => (v.address || '').toLowerCase())
    .filter(Boolean)

const ids = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v : v ? String(v).split(/\s+/) : []).map(s => s.trim()).filter(Boolean)

const tooLarge = (m: FetchMessageObject) => (m.size || 0) > MAX_SOURCE_BYTES

/** The first of these that is a date. */
const isoOf = (...given: (string | Date | undefined)[]) =>
  given.flatMap(d => (d && Number.isFinite(+new Date(d)) ? [new Date(d).toISOString()] : []))[0] ?? null

type Envelope = FetchMessageObject['envelope']
type Address = { address?: string; name?: string }
const lower = (x?: Address) => (x?.address || '').toLowerCase()
const named = (from?: Address, listed?: Address) => ({
  from: lower(from) || lower(listed) || null,
  from_name: from?.name || listed?.name || null,
})
const plain = (list: Address[] | undefined) => (list || []).map(lower)
/** Who wrote and who got it. From the message itself, or from what the server lists when it was not read. */
function peopleOf(env: Envelope, p: ParsedMail | null) {
  const got = p
    ? { to: addrs(p.to), cc: addrs(p.cc), bcc: addrs(p.bcc) }
    : { to: plain(env?.to), cc: plain(env?.cc), bcc: [] }
  return { ...named(p?.from?.value?.[0], env?.from?.[0]), ...got }
}
/** What it says. A message that was not read says why. */
function wordsOf(msg: FetchMessageObject, p: ParsedMail | null) {
  if (p) return { html: typeof p.html === 'string' ? p.html : null, text: p.text ?? null }
  const large = '(This message is too large to show here. Open it in your email app.)'
  const unread = '(This message cannot be shown here. Open it in your email app.)'
  return { html: null, text: tooLarge(msg) ? large : unread }
}
/** Its files, without the pictures inside the text and without files that are too large. */
const filesOf = (p: ParsedMail | null) =>
  (p?.attachments || [])
    .filter(a => !a.related && (a.size || a.content?.length || 0) <= MAX_ATTACHMENT_BYTES)
    .map(a => ({
      name: a.filename || 'attachment',
      size: a.size || a.content.length,
      mime: a.contentType || 'application/octet-stream',
      content: a.content,
    }))

const NOT_READ: Partial<ParsedMail> = {}
const NOT_LISTED: NonNullable<Envelope> = {}
/** What identifies the message, what it answers and what it is about */
function headOf(env: NonNullable<Envelope>, p: Partial<ParsedMail>) {
  return {
    message_id: (p.messageId || env.messageId || '').trim() || null,
    in_reply_to: (p.inReplyTo || env.inReplyTo || '').trim() || null,
    references: ids(p.references),
    subject: p.subject ?? env.subject ?? null,
  }
}

function toMessage(folder: string, uidValidity: string, msg: FetchMessageObject, p: ParsedMail | null): OutMessage {
  const env = msg.envelope ?? NOT_LISTED
  const head = headOf(env, p ?? NOT_READ)
  const files = filesOf(p)
  return {
    key: head.message_id || `imap:${folder}:${uidValidity}:${msg.uid}`,
    ...head,
    ...peopleOf(env, p),
    ...wordsOf(msg, p),
    date: isoOf(p?.date, env.date, msg.internalDate),
    seen: !!msg.flags?.has('\\Seen'),
    folder,
    attachments: files.map(({ name, size, mime }) => ({ name, size, mime })),
    _files: files.map(({ name, mime, content }) => ({ name, mime, content })),
  }
}

type FolderState = { uidValidity: string; lastUid: number }

/** The messages to read now: those after the last one that was read, or the newest ones of a folder that is read for the first time. */
async function newUids(client: ImapFlow, state: FolderState) {
  if (state.lastUid > 0) {
    const later = (await client.search({ uid: `${state.lastUid + 1}:*` }, { uid: true })) || []
    return later
      .filter(u => u > state.lastUid)
      .sort((a, b) => a - b)
      .slice(0, PER_RUN_MAX)
  }
  const since = new Date(Date.now() - FIRST_SYNC_DAYS * 86400_000)
  const recent = (await client.search({ since }, { uid: true })) || []
  return recent.sort((a, b) => a - b).slice(-FIRST_SYNC_MAX)
}

/** One message of the open folder, or null when it is gone meanwhile. */
async function readMessage(client: ImapFlow, folder: string, uidValidity: string, uid: number) {
  const head = await client.fetchOne(
    String(uid),
    { uid: true, flags: true, size: true, envelope: true, internalDate: true },
    { uid: true },
  )
  if (!head) return null
  if (tooLarge(head)) return toMessage(folder, uidValidity, head, null)
  const full = await client.fetchOne(String(uid), { source: true }, { uid: true })
  // one message that cannot be taken apart does not hold back the ones after it
  const parsed =
    full && full.source ? await simpleParser(full.source, { skipImageLinks: true }).catch(() => null) : null
  return toMessage(folder, uidValidity, head, parsed)
}

/** How far the folder was read; from the start again when the server numbered its mail anew. */
const stateNow = (known: FolderState | undefined, uidValidity: string): FolderState =>
  known?.uidValidity === uidValidity ? known : { uidValidity, lastUid: 0 }

/** Reads the new mail of the folder that is open now, and hands it over in batches with how far it got. */
async function syncFolder(
  client: ImapFlow,
  folder: string,
  known: FolderState | undefined,
  deadline: number,
  keep: (state: FolderState, batch: OutMessage[]) => Promise<void>,
) {
  const box = client.mailbox
  if (!box) return
  const uidValidity = String(box.uidValidity)
  const state = stateNow(known, uidValidity)
  const uids = await newUids(client, state)
  if (!uids.length && !state.lastUid) state.lastUid = Math.max(0, (box.uidNext || 1) - 1)

  let batch: OutMessage[] = []
  for (const uid of uids) {
    if (Date.now() > deadline) break
    const message = await readMessage(client, folder, uidValidity, uid)
    if (message) batch.push(message)
    state.lastUid = uid
    if (batch.length >= 20) {
      await keep(state, batch)
      batch = []
    }
  }
  await keep(state, batch)
}

/** Says goodbye to the server; a server that does not answer is simply left. */
async function leave(client: ImapFlow) {
  try {
    await client.logout()
  } catch {
    try {
      client.close()
    } catch {}
  }
}

/**
 * Reads new mail from INBOX and the Sent folder. Calls `save` in batches so progress is kept even if
 * the run is cut short, and returns the new cursor.
 */
export async function syncImap(
  job: ImapJob,
  deadline: number,
  save: (batch: OutMessage[], cursor: ImapJob['cursor']) => Promise<void>,
) {
  const folders: Record<string, FolderState> = { ...job.cursor?.folders }
  const cursor: ImapJob['cursor'] = { folders }
  const client = await imapClient({
    host: job.host,
    port: job.port,
    secure: job.secure,
    user: job.user,
    password: job.password,
    accessToken: job.accessToken,
  })
  await client.connect()
  try {
    const sent = (await client.list()).find(f => f.specialUse === '\\Sent')?.path
    for (const folder of new Set(['INBOX', sent || 'INBOX'])) {
      if (Date.now() > deadline) break
      const lock = await client.getMailboxLock(folder)
      try {
        await syncFolder(client, folder, folders[folder], deadline, async (state, batch) => {
          folders[folder] = { ...state }
          if (batch.length) await save(batch, cursor)
        })
      } finally {
        lock.release()
      }
    }
  } finally {
    await leave(client)
  }
  return cursor
}
