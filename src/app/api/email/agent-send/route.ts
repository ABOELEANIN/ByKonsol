import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import nodemailer from 'nodemailer'
import { createAdminClient } from '@/infra/supabase/admin'
import { friendlyError, imapClient, smtpTransport } from '@/features/messaging/mailServer'
import { hasLogin, withToken } from '@/features/messaging/mailServer'
import { escapeHtml, errorText } from '@/shared/lib/format'
import {
  agentEmailJobs,
  agentEmailSent,
  agentEmailThreadsTable,
  emailMessagesTable,
  emailSmtpCreds,
} from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * Sends queued agent emails (agent_email_outbox). Called by the database (fn_agent_email_kick) with the shared secret.
 * Rules enforced in the database: shared mailboxes only, sent to that same mailbox, one follow-up per 24h unless approved.
 */
const AUTO_SENT = /(^|\.)(gmail\.com|googlemail\.com|office365\.com|outlook\.com)$/i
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
const human = (intent: string) => intent.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())

type Job = {
  id: string
  company_id: string
  mailbox_id: string
  kind: 'initial' | 'follow_up'
  agent_thread_id: string | null
  agent_id: string
  intent: string
  subject: string
  body_html: string
  expires_at: string | null
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-email-secret') || ''
  if (!secret) return NextResponse.json({ ok: false }, { status: 401 })
  const admin = createAdminClient()
  const { data: jobs, error } = await agentEmailJobs(admin, { p_secret: secret, p_limit: 10 })
  if (error)
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: /not allowed/.test(error.message) ? 401 : 500 },
    )

  const results: { id: string; status: string; error?: string }[] = []
  for (const j of (jobs || []) as Job[]) {
    const fail = async (msg: string) => {
      const { data } = await agentEmailSent(admin, {
        p_secret: secret,
        p_outbox: j.id,
        p_msg: null,
        p_error: msg,
      })
      results.push({ id: j.id, status: data?.status || 'queued', error: msg })
    }
    try {
      const { data: cred } = await emailSmtpCreds(admin, { p_kind: 'shared', p_mailbox: j.mailbox_id })
      if (!hasLogin(cred)) {
        await fail('The shared mailbox has no saved sign-in')
        continue
      }
      let accessToken: string | undefined
      try {
        accessToken = (await withToken(cred)).accessToken
      } catch (e) {
        await fail(errorText(e))
        continue
      }
      const own = String(cred.email).toLowerCase()

      // Follow-ups thread under the agent's earlier email.
      let inReplyTo: string | null = null
      let references: string[] = []
      if (j.kind === 'follow_up' && j.agent_thread_id) {
        const { data: at } = await agentEmailThreadsTable(admin)
          .select('thread_id')
          .eq('id', j.agent_thread_id)
          .maybeSingle()
        if (at?.thread_id) {
          const { data: last } = await emailMessagesTable(admin)
            .select('message_id_header,references_ids')
            .eq('thread_id', at.thread_id)
            .order('sent_at', { ascending: false })
            .limit(1)
            .maybeSingle()
          if (last?.message_id_header) {
            inReplyTo = last.message_id_header
            references = [...(last.references_ids || []), last.message_id_header].slice(-20)
          }
        }
      }

      const due = j.expires_at ? new Date(j.expires_at).toUTCString().replace(' GMT', ' UTC') : null
      const banner =
        `<div style="border:1px solid #c7d2fe;background:#eef2ff;border-radius:6px;padding:8px 12px;margin:0 0 14px;font:13px Arial,sans-serif;color:#3730a3">` +
        `🤖 Sent by ByKonsol AI · ${escapeHtml(human(j.intent))}${j.kind === 'follow_up' ? ' · follow-up' : ''}<br>` +
        `<span style="color:#4b5563">Reply to this email with your decision${due ? ` before ${escapeHtml(due)}` : ''}. Anyone in this team can answer.</span></div>`
      const html = banner + j.body_html
      const domain = own.split('@')[1] || 'bykonsol.app'
      const messageId = `<agent.${randomUUID()}@${domain}>`
      const fromHeader = {
        name: cred.display_name ? `${cred.display_name} (ByKonsol AI)` : 'ByKonsol AI',
        address: own,
      }
      const built = await nodemailer
        .createTransport({ streamTransport: true, buffer: true, newline: 'unix' })
        .sendMail({
          from: fromHeader,
          to: own,
          subject: j.subject,
          html,
          text: toText(html),
          messageId,
          inReplyTo: inReplyTo || undefined,
          references: references.length ? references : undefined,
          headers: {
            'X-Mailer': 'ByKonsol',
            'X-ByKonsol-Agent': j.agent_id,
            'X-ByKonsol-Intent': j.intent,
            'Auto-Submitted': 'auto-generated',
          },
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
        }).sendMail({ envelope: { from: own, to: [own] }, raw })
      } catch (e) {
        await fail(friendlyError(e, 'SMTP'))
        continue
      }

      if (!AUTO_SENT.test(String(cred.smtp_host))) {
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
          if (sent) await c.append(sent, raw, ['\\Seen'])
          await c.logout()
        } catch {
          try {
            c.close()
          } catch {}
        }
      }

      const { data: rec, error: rErr } = await agentEmailSent(admin, {
        p_secret: secret,
        p_outbox: j.id,
        p_error: null,
        p_msg: {
          message_id: messageId,
          in_reply_to: inReplyTo,
          references,
          from: own,
          from_name: fromHeader.name,
          to: [own],
          cc: [],
          bcc: [],
          subject: j.subject,
          html,
          text: toText(html),
        },
      })
      if (rErr) results.push({ id: j.id, status: 'sent', error: 'Sent, but not recorded: ' + rErr.message })
      else results.push({ id: j.id, status: rec?.status || 'sent' })
    } catch (e) {
      await fail(String(errorText(e) || e))
    }
  }
  return NextResponse.json({ ok: true, processed: results.length, results })
}
