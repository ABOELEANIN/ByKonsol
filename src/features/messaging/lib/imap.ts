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

/** Plain-language explanation of common connection failures. */
export function friendlyError(err: unknown, what: 'IMAP' | 'SMTP' = 'IMAP'): string {
  const e = err as {
    responseText?: string
    response?: string
    message?: string
    code?: string
    authenticationFailed?: boolean
  } | null
  const raw = String(e?.responseText || e?.response || e?.message || e || '')
  const code = String(e?.code || '')
  if (e?.authenticationFailed || /auth|credential|password|login|535|534|invalid user/i.test(raw)) {
    if (/SmtpClientAuthentication is disabled|5\.7\.139|5\.7\.3/i.test(raw))
      return `${what}: Microsoft 365 blocks sending for this mailbox. An admin must switch on "Authenticated SMTP" for it in the Microsoft 365 admin centre (Users → the user → Mail → Manage email apps).`
    if (/XOAUTH|oauth|invalid_grant/i.test(raw))
      return `${what}: the provider refused the sign-in. Reconnect the mailbox in Email Setup.`
    return `${what}: the server refused the username or password. Gmail and Microsoft 365 need an app password, not your normal password.`
  }
  if (code === 'ENOTFOUND' || /ENOTFOUND|getaddrinfo/i.test(raw))
    return `${what}: the server name was not found. Check the host.`
  if (code === 'ECONNREFUSED' || /ECONNREFUSED/i.test(raw))
    return `${what}: the server refused the connection. Check the port.`
  if (code === 'ETIMEDOUT' || /timed? ?out|ETIMEDOUT/i.test(raw))
    return `${what}: no answer from the server. Check the host and port, or the server may block outside connections.`
  if (/certificate|self.signed|SSL|TLS|wrong version/i.test(raw))
    return `${what}: secure connection failed. Try switching SSL on or off to match the port (993/465 = SSL on, 143/587 = SSL off).`
  return `${what}: ${raw.slice(0, 200) || 'connection failed'}`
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

function toMessage(folder: string, uidValidity: string, msg: FetchMessageObject, p: ParsedMail | null): OutMessage {
  const env = msg.envelope
  const messageId = (p?.messageId || env?.messageId || '').trim() || null
  const files = (p?.attachments || []).filter(
    a => !a.related && (a.size || a.content?.length || 0) <= MAX_ATTACHMENT_BYTES,
  )
  return {
    key: messageId || `imap:${folder}:${uidValidity}:${msg.uid}`,
    message_id: messageId,
    in_reply_to: (p?.inReplyTo || env?.inReplyTo || '').trim() || null,
    references: ids(p?.references),
    from: (p?.from?.value?.[0]?.address || env?.from?.[0]?.address || '').toLowerCase() || null,
    from_name: p?.from?.value?.[0]?.name || env?.from?.[0]?.name || null,
    to: p ? addrs(p.to) : (env?.to || []).map(x => (x.address || '').toLowerCase()),
    cc: p ? addrs(p.cc) : (env?.cc || []).map(x => (x.address || '').toLowerCase()),
    bcc: p ? addrs(p.bcc) : [],
    subject: p?.subject ?? env?.subject ?? null,
    html: p && typeof p.html === 'string' ? p.html : null,
    text:
      p?.text ??
      (p
        ? null
        : `(This message ${tooLarge(msg) ? 'is too large to show' : 'cannot be shown'} here. Open it in your email app.)`),
    date: isoOf(p?.date, env?.date, msg.internalDate),
    seen: !!msg.flags?.has('\\Seen'),
    folder,
    attachments: files.map(a => ({
      name: a.filename || 'attachment',
      size: a.size || a.content.length,
      mime: a.contentType || 'application/octet-stream',
    })),
    _files: files.map(a => ({
      name: a.filename || 'attachment',
      mime: a.contentType || 'application/octet-stream',
      content: a.content,
    })),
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
  const cursor: ImapJob['cursor'] = { folders: { ...(job.cursor?.folders || {}) } }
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
    const list = await client.list()
    const sent = list.find(f => f.specialUse === '\\Sent')?.path
    const folders = ['INBOX', ...(sent && sent !== 'INBOX' ? [sent] : [])]

    for (const folder of folders) {
      if (Date.now() > deadline) break
      const lock = await client.getMailboxLock(folder)
      try {
        const box = client.mailbox
        if (!box) continue
        const uidValidity = String(box.uidValidity)
        let state = cursor.folders![folder]
        if (!state || state.uidValidity !== uidValidity) state = { uidValidity, lastUid: 0 }

        let uids: number[]
        if (state.lastUid > 0) {
          uids = ((await client.search({ uid: `${state.lastUid + 1}:*` }, { uid: true })) || []).filter(
            u => u > state.lastUid,
          )
          uids = uids.sort((a, b) => a - b).slice(0, PER_RUN_MAX)
        } else {
          const since = new Date(Date.now() - FIRST_SYNC_DAYS * 86400_000)
          uids = ((await client.search({ since }, { uid: true })) || []).sort((a, b) => a - b).slice(-FIRST_SYNC_MAX)
          if (!uids.length) state.lastUid = Math.max(0, (box.uidNext || 1) - 1)
        }

        let batch: OutMessage[] = []
        for (const uid of uids) {
          if (Date.now() > deadline) break
          const head = await client.fetchOne(
            String(uid),
            { uid: true, flags: true, size: true, envelope: true, internalDate: true },
            { uid: true },
          )
          if (!head) {
            state.lastUid = uid
            continue
          }
          let parsed: ParsedMail | null = null
          if (!tooLarge(head)) {
            const full = await client.fetchOne(String(uid), { source: true }, { uid: true })
            // one message that cannot be taken apart does not hold back the ones after it
            if (full && full.source)
              parsed = await simpleParser(full.source, { skipImageLinks: true }).catch(() => null)
          }
          batch.push(toMessage(folder, uidValidity, head, parsed))
          state.lastUid = uid
          if (batch.length >= 20) {
            cursor.folders![folder] = { ...state }
            await save(batch, cursor)
            batch = []
          }
        }
        cursor.folders![folder] = { ...state }
        if (batch.length) await save(batch, cursor)
      } finally {
        lock.release()
      }
    }
  } finally {
    try {
      await client.logout()
    } catch {
      try {
        client.close()
      } catch {}
    }
  }
  return cursor
}
