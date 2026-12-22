import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import nodemailer from 'nodemailer'
import { createClient } from '@/infra/supabase/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { friendlyError, imapClient, smtpTransport } from '@/features/messaging/mailServer'
import { hasLogin, withToken } from '@/features/messaging/mailServer'
import { jsonBody, BODY_MAX_LARGE } from '@/infra/http/body'
import {
  emailAttachmentsBucket,
  emailMessagesTable,
  emailMyMailboxes,
  emailRecordSent,
  emailSmtpCreds,
  emailThreadsTable,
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
type Body = {
  kind: 'shared' | 'personal'
  mailbox_id: string
  thread_id?: string | null
  mode: 'new' | 'reply' | 'reply_all' | 'forward'
  to: string[]
  cc?: string[]
  bcc?: string[]
  subject: string
  html: string
  attachments?: { path: string; name: string; mime?: string }[]
  forward_files?: { message_id: string; index: number }[]
}

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/
const MAX_BYTES = 20 * 1024 * 1024
const clean = (list?: string[]) => Array.from(new Set((list || []).map(s => s.trim().toLowerCase()).filter(Boolean)))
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

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ ok: false, error: 'Please sign in again' }, { status: 401 })
  const b = (await jsonBody(req, { max: BODY_MAX_LARGE, fallback: null })) as Body | null
  if (!b || !b.mailbox_id || !['shared', 'personal'].includes(b.kind))
    return NextResponse.json({ ok: false, error: 'Choose a mailbox' }, { status: 400 })

  const to = clean(b.to),
    cc = clean(b.cc),
    bcc = clean(b.bcc)
  const bad = [...to, ...cc, ...bcc].filter(a => !EMAIL.test(a))
  if (!to.length) return NextResponse.json({ ok: false, error: 'Add at least one recipient' }, { status: 400 })
  if (bad.length)
    return NextResponse.json({ ok: false, error: `Check these addresses: ${bad.join(', ')}` }, { status: 400 })
  if (to.length + cc.length + bcc.length > 50)
    return NextResponse.json({ ok: false, error: 'Up to 50 recipients per email' }, { status: 400 })

  // 1. may this person send from this mailbox? (shared = their function, personal = their own)
  const { data: mine } = await emailMyMailboxes(supabase)
  const box = (mine || []).find(m => m.mailbox_id === b.mailbox_id && m.kind === b.kind && m.is_active)
  if (!box) return NextResponse.json({ ok: false, error: 'You cannot send from this mailbox' }, { status: 403 })

  // 2. reply / forward: the thread must be visible to them and belong to this mailbox
  let inReplyTo: string | null = null,
    references: string[] = []
  let thread: { id: string } | null = null
  if (b.thread_id) {
    const { data: t } = await emailThreadsTable(supabase)
      .select('id,mailbox_id,user_mailbox_id')
      .eq('id', b.thread_id)
      .maybeSingle()
    if (!t || (b.kind === 'shared' ? t.mailbox_id : t.user_mailbox_id) !== b.mailbox_id) {
      return NextResponse.json({ ok: false, error: 'This conversation is not in that mailbox' }, { status: 403 })
    }
    thread = t
    if (b.mode !== 'forward') {
      const { data: last } = await emailMessagesTable(supabase)
        .select('message_id_header,references_ids')
        .eq('thread_id', t.id)
        .order('sent_at', { ascending: false })
        .limit(1)
        .maybeSingle()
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
  if (cErr || !hasLogin(cred))
    return NextResponse.json(
      { ok: false, error: 'This mailbox has no saved sign-in. Reconnect it in Email Setup.' },
      { status: 400 },
    )
  let accessToken: string | undefined
  try {
    accessToken = (await withToken(cred)).accessToken
  } catch (e) {
    return NextResponse.json({ ok: false, error: errorText(e) }, { status: 400 })
  }

  // 3. attachments: the sender's own uploads + (forward) attachments of the original message
  const files: { name: string; mime: string; content: Buffer; from?: string }[] = []
  const outboxPrefix = `${cred.company_id}/outbox/${user.id}/`
  for (const a of b.attachments || []) {
    if (!a.path?.startsWith(outboxPrefix))
      return NextResponse.json({ ok: false, error: 'Attachment not found' }, { status: 400 })
    const { data, error } = await emailAttachmentsBucket(admin).download(a.path)
    if (error || !data) return NextResponse.json({ ok: false, error: `Could not read ${a.name}` }, { status: 400 })
    files.push({
      name: a.name,
      mime: a.mime || data.type || 'application/octet-stream',
      content: Buffer.from(await data.arrayBuffer()),
      from: a.path,
    })
  }
  for (const f of b.forward_files || []) {
    const { data: m } = await emailMessagesTable(supabase)
      .select('attachments,thread_id')
      .eq('id', f.message_id)
      .maybeSingle() // RLS: must see it
    const att = (m?.attachments as { storage_path?: string; name?: string; mime?: string }[] | null)?.[f.index]
    if (!att?.storage_path) continue
    const { data } = await emailAttachmentsBucket(admin).download(att.storage_path)
    if (data)
      files.push({
        name: att.name || 'attachment',
        mime: att.mime || 'application/octet-stream',
        content: Buffer.from(await data.arrayBuffer()),
      })
  }
  if (files.reduce((s, f) => s + f.content.length, 0) > MAX_BYTES)
    return NextResponse.json({ ok: false, error: 'Attachments are over 20 MB in total' }, { status: 400 })

  // 4. build the message once, send it, then file the same copy in Sent
  const domain = String(cred.email).split('@')[1] || 'bykonsol.app'
  const messageId = `<${randomUUID()}@${domain}>`
  const subject = (b.subject || '').trim() || '(no subject)'
  const html = b.html || ''
  const text = toText(html)
  const fromHeader = cred.display_name
    ? { name: String(cred.display_name), address: String(cred.email) }
    : String(cred.email)
  const built = await nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' }).sendMail({
    from: fromHeader,
    to,
    cc: cc.length ? cc : undefined,
    bcc: bcc.length ? bcc : undefined,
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
    await smtpTransport({
      host: cred.smtp_host,
      port: cred.smtp_port,
      secure: cred.smtp_ssl !== false,
      user: cred.username,
      password: cred.password,
      accessToken,
    }).sendMail({ envelope: { from: cred.email, to: [...to, ...cc, ...bcc] }, raw })
  } catch (e) {
    return NextResponse.json({ ok: false, error: friendlyError(e, 'SMTP') }, { status: 502 })
  }

  let filed = AUTO_SENT.test(String(cred.smtp_host))
  if (!filed) {
    const c = imapClient({
      host: cred.imap_host,
      port: cred.imap_port,
      secure: cred.imap_ssl !== false,
      user: cred.username,
      password: cred.password,
      accessToken,
    })
    try {
      await c.connect()
      const sent = (await c.list()).find(f => f.specialUse === '\\Sent')?.path
      if (sent) {
        await c.append(sent, raw, ['\\Seen'])
        filed = true
      }
      await c.logout()
    } catch {
      try {
        c.close()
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
      const up = await emailAttachmentsBucket(admin).upload(path, f.content, { contentType: f.mime, upsert: true })
      meta.push({ name: f.name, size: f.content.length, mime: f.mime, storage_path: up.error ? null : path })
      if (f.from) await emailAttachmentsBucket(admin).remove([f.from])
    }
    await emailMessagesTable(admin).update({ attachments: meta }).eq('id', rec.message)
  }
  return NextResponse.json({ ok: true, thread_id: rec?.thread, message_id: rec?.message, filed_in_sent: filed })
}
