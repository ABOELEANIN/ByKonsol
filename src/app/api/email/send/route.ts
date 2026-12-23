import type { AnyDb } from '@/infra/supabase/types'
import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import nodemailer from 'nodemailer'
import { createClient } from '@/infra/supabase/server'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { friendlyError, imapClient, smtpTransport } from '@/features/messaging/mailServer'
import { hasLogin, withToken } from '@/features/messaging/mailServer'
import { fields, id, listOf, numberIn, oneOf, rawText, readBody, text } from '@/infra/http/input'
import {
  emailMyMailboxes,
  emailRecordSent,
  emailSmtpCreds,
  threadMailbox,
  lastMessageIds,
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
const toText = (html: string) =>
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
// providers that already file messages sent through their SMTP server into Sent
const AUTO_SENT = /(^|\.)(gmail\.com|googlemail\.com|office365\.com|outlook\.com)$/i

type Attached = { name: string; mime: string; content: Buffer; from?: string }

/** The chosen attachments of the emails that are forwarded. One that cannot be read stops it: never sent without it in silence. */
async function forwardedFiles(db: AnyDb, admin: AnyDb, chosen: { message_id: string; index: number | null }[]) {
  const files: Attached[] = []
  for (const f of chosen) {
    if (f.index === null) continue
    const { data: m, error: hidden } = await messageAttachments(db, f.message_id) // RLS: must see it
    if (hidden) throw new Error('Could not read the file')
    const att = (m?.attachments as { storage_path?: string; name?: string; mime?: string }[] | null)?.[f.index]
    if (!att?.storage_path) continue
    const name = att.name || 'attachment'
    const { data, error } = await downloadAttachment(admin, att.storage_path)
    if (error || !data) throw new Error(`Could not read ${name}`)
    files.push({
      name,
      mime: att.mime || 'application/octet-stream',
      content: Buffer.from(await data.arrayBuffer()),
    })
  }
  return files
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return refuse('Please sign in again', 401)
  const b = await readBody(req, MAIL, { large: true })
  if (!b.mailbox_id || !b.kind) return refuse('Choose a mailbox', 400)

  const to = clean(b.to),
    cc = clean(b.cc),
    bcc = clean(b.bcc)
  const bad = [...to, ...cc, ...bcc].filter(a => !EMAIL.test(a))
  if (!to.length) return refuse('Add at least one recipient', 400)
  if (bad.length) return refuse(`Check these addresses: ${bad.join(', ')}`, 400)
  if (to.length + cc.length + bcc.length > 50) return refuse('Up to 50 recipients per email', 400)

  // 1. may this person send from this mailbox? (shared = their function, personal = their own)
  const { data: mine } = await emailMyMailboxes(supabase)
  const box = (mine || []).find(m => m.mailbox_id === b.mailbox_id && m.kind === b.kind && m.is_active)
  if (!box) return refuse('You cannot send from this mailbox', 403)

  // 2. reply / forward: the thread must be visible to them and belong to this mailbox
  let inReplyTo: string | null = null,
    references: string[] = []
  let thread: { id: string } | null = null
  if (b.thread_id) {
    const { data: t } = await threadMailbox(supabase, b.thread_id)
    if (!t || (b.kind === 'shared' ? t.mailbox_id : t.user_mailbox_id) !== b.mailbox_id) {
      return refuse('This conversation is not in that mailbox', 403)
    }
    thread = t
    if (b.mode !== 'forward') {
      const { data: last } = await lastMessageIds(supabase, t.id)
      if (last?.message_id_header) {
        inReplyTo = last.message_id_header
        references = [...(last.references_ids || []), last.message_id_header].slice(-20)
      }
    }
  }

  const admin = createAdminClient()
  const { data: cred, error: cErr } = await emailSmtpCreds(admin, {
    p_kind: b.kind,
    p_mailbox: b.mailbox_id,
  })
  if (cErr || !hasLogin(cred)) return refuse('This mailbox has no saved sign-in. Reconnect it in Email Setup.', 400)
  let accessToken: string | undefined
  try {
    accessToken = (await withToken(cred)).accessToken
  } catch (e) {
    return refuse(errorText(e), 400)
  }

  // 3. attachments: the sender's own uploads + (forward) attachments of the original message
  const files: Attached[] = []
  const outboxPrefix = `${cred.organization_id}/outbox/${user.id}/`
  for (const a of b.attachments) {
    if (!a.path.startsWith(outboxPrefix)) return refuse('Attachment not found', 400)
    const { data, error } = await downloadAttachment(admin, a.path)
    if (error || !data) return refuse(`Could not read ${a.name}`, 400)
    files.push({
      name: a.name,
      mime: a.mime || data.type || 'application/octet-stream',
      content: Buffer.from(await data.arrayBuffer()),
      from: a.path,
    })
  }
  try {
    files.push(...(await forwardedFiles(supabase, admin, b.forward_files)))
  } catch (e) {
    return refuse(errorText(e), 400)
  }
  if (files.reduce((s, f) => s + f.content.length, 0) > MAX_BYTES)
    return refuse('Attachments are over 20 MB in total', 400)

  // 4. build the message once, send it, then file the same copy in Sent
  const domain = String(cred.email).split('@')[1] || 'bykonsol.app'
  const messageId = `<${randomUUID()}@${domain}>`
  const subject = b.subject || '(no subject)'
  const { html } = b
  const text = toText(html)
  const fromHeader = cred.display_name
    ? { name: String(cred.display_name), address: String(cred.email) }
    : String(cred.email)
  const built = await nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' }).sendMail({
    from: fromHeader,
    to,
    cc: cc.length ? cc : undefined, // the bcc addresses are only in the envelope below, never in the e-mail itself
    subject,
    html,
    text,
    messageId,
    inReplyTo: inReplyTo || undefined,
    references: references.length ? references : undefined,
    headers: { 'X-Mailer': 'ByKonsol' },
    attachments: files.map(f => ({ filename: f.name, content: f.content, contentType: f.mime })),
  })
  const raw = built.message as Buffer

  try {
    await (
      await smtpTransport({
        host: cred.smtp_host,
        port: cred.smtp_port,
        secure: cred.smtp_ssl !== false,
        user: cred.username,
        password: cred.password,
        accessToken,
      })
    ).sendMail({ envelope: { from: cred.email, to: [...to, ...cc, ...bcc] }, raw })
  } catch (e) {
    return refuse(friendlyError(e, 'SMTP'), 502)
  }

  let filed = AUTO_SENT.test(String(cred.smtp_host))
  if (!filed) {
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
  }

  // 5. record it in ByKonsol and move the attachments next to the conversation
  const { data: rec, error: rErr } = await emailRecordSent(admin, {
    p_kind: b.kind,
    p_mailbox: b.mailbox_id,
    p_thread: thread?.id || null,
    p_user: user.id,
    p_msg: {
      message_id: messageId,
      in_reply_to: inReplyTo,
      references,
      from: String(cred.email).toLowerCase(),
      from_name: cred.display_name,
      to,
      cc,
      bcc,
      subject,
      html,
      text,
      has_attachments: files.length > 0,
    },
  })
  if (rErr) return NextResponse.json({ ok: true, warning: 'Sent, but ByKonsol could not file a copy: ' + rErr.message })
  if (files.length && rec?.message) {
    const meta: { name: string; size: number; mime: string; storage_path: string | null }[] = []
    for (let i = 0; i < files.length; i++) {
      const f = files[i]
      const path = `${rec.company}/${rec.thread}/${rec.message}/${i}-${f.name.replace(/[^\w.\-() ]+/g, '_').slice(-120)}`
      const up = await uploadAttachment(admin, path, f.content, f.mime)
      meta.push({ name: f.name, size: f.content.length, mime: f.mime, storage_path: up.error ? null : path })
      if (f.from) await removeAttachment(admin, f.from)
    }
    await setMessageAttachments(admin, rec.message, meta)
  }
  return NextResponse.json({ ok: true, thread_id: rec?.thread, message_id: rec?.message, filed_in_sent: filed })
}
