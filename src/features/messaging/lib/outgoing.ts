import type { AnyDb } from '@/infra/supabase/types'
import { emailSmtpCreds, lastMessageIds } from '../data/api'
import { friendlyError, imapClient, smtpTransport } from './imap'

// What every e-mail that leaves ByKonsol needs, written by a person or by an AI agent.

/** The saved sign-in of a mailbox (public.fn_email_smtp_creds). */
export type Creds = NonNullable<Awaited<ReturnType<typeof emailSmtpCreds>>['data']>

/** The text of an e-mail without its layout, for programs that show no layout. */
export const toText = (html: string) =>
  html
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
/** Answers belong under the last message of a conversation: its id, and the ids before it. */
export async function answerTo(db: AnyDb, threadId: string) {
  const { data: last } = await lastMessageIds(db, threadId)
  const inReplyTo = last?.message_id_header || null
  return { inReplyTo, references: inReplyTo ? [...(last?.references_ids || []), inReplyTo].slice(-20) : [] }
}

/** Sends a finished message. Returns why it could not be sent, or null. */
export async function sendRaw(cred: Creds, accessToken: string | undefined, to: string[], raw: Buffer) {
  try {
    const server = await smtpTransport({
      host: cred.smtp_host,
      port: cred.smtp_port,
      secure: cred.smtp_ssl !== false,
      user: cred.username,
      password: cred.password,
      accessToken,
    })
    await server.sendMail({ envelope: { from: cred.email, to }, raw })
    return null
  } catch (e) {
    return friendlyError(e, 'SMTP')
  }
}

/** Providers that already file messages sent through their SMTP server into Sent. */
const AUTO_SENT = /(^|\.)(gmail\.com|googlemail\.com|office365\.com|outlook\.com)$/i
/** Files a copy in Sent, for mailboxes whose provider does not do that. An e-mail that went out is not called failed for this. */
export async function fileInSent(cred: Creds, accessToken: string | undefined, bcc: string[], raw: Buffer) {
  if (AUTO_SENT.test(String(cred.smtp_host))) return true
  let filed = false
  let c: Awaited<ReturnType<typeof imapClient>> | undefined
  try {
    c = await imapClient({
      host: cred.imap_host,
      port: cred.imap_port,
      secure: cred.imap_ssl !== false,
      user: cred.username,
      password: cred.password,
      accessToken,
    })
    await c.connect()
    const sent = (await c.list()).find(f => f.specialUse === '\\Sent')?.path
    if (sent) {
      // the copy in Sent does say who got it as bcc, as in other mail programs
      const copy = bcc.length ? Buffer.concat([Buffer.from(`Bcc: ${bcc.join(', ')}\n`), raw]) : raw
      await c.append(sent, copy, ['\\Seen'])
      filed = true
    }
    await c.logout()
  } catch {
    try {
      c?.close()
    } catch {}
  }
  return filed
}
