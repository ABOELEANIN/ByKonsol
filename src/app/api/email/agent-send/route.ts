import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import nodemailer from 'nodemailer'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
import { answerTo, fileInSent, sendRaw, toText, type Creds } from '@/features/messaging/mailServer'
import { hasLogin, withToken } from '@/features/messaging/mailServer'
import { escapeHtml, errorText } from '@/shared/lib/format'
import { agentEmailJobs, agentEmailSent, emailSmtpCreds, agentThread } from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * Sends queued agent emails (agent_email_outbox). Called by the database (fn_agent_email_kick) with the shared secret.
 * Rules enforced in the database: shared mailboxes only, sent to that same mailbox, one follow-up per 24h unless approved.
 */
const human = (intent: string) => intent.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())

type Job = {
  id: string
  organization_id: string
  mailbox_id: string
  kind: 'initial' | 'follow_up'
  agent_thread_id: string | null
  agent_id: string
  intent: string
  subject: string
  body_html: string
  expires_at: string | null
}

type Admin = ReturnType<typeof createAdminClient>

/** The words above the e-mail: who wrote it, about what, and until when an answer counts. */
function bannerOf(j: Job) {
  const due = j.expires_at ? new Date(j.expires_at).toUTCString().replace(' GMT', ' UTC') : null
  const about = `${escapeHtml(human(j.intent))}${j.kind === 'follow_up' ? ' · follow-up' : ''}`
  return (
    `<div style="border:1px solid #c7d2fe;background:#eef2ff;border-radius:6px;padding:8px 12px;margin:0 0 14px;font:13px Arial,sans-serif;color:#3730a3">` +
    `🤖 Sent by MyLogistics AI · ${about}<br>` +
    `<span style="color:#4b5563">Reply to this email with your decision${due ? ` before ${escapeHtml(due)}` : ''}. Anyone in this team can answer.</span></div>`
  )
}

/** Follow-ups thread under the agent's earlier email. */
async function talkOf(admin: Admin, j: Job) {
  const { data: at } =
    j.kind === 'follow_up' && j.agent_thread_id ? await agentThread(admin, j.agent_thread_id) : { data: null }
  return at?.thread_id ? answerTo(admin, at.thread_id) : { inReplyTo: null, references: [] as string[] }
}

/** The e-mail of one job, ready to send and to be written down. */
async function buildMail(admin: Admin, j: Job, cred: Creds) {
  const own = String(cred.email).toLowerCase()
  const { inReplyTo, references } = await talkOf(admin, j)
  const html = bannerOf(j) + j.body_html
  const text = toText(html)
  const messageId = `<agent.${randomUUID()}@${own.split('@')[1] || 'bykonsol.app'}>`
  const name = cred.display_name ? `${cred.display_name} (MyLogistics AI)` : 'MyLogistics AI'
  const built = await nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' }).sendMail({
    from: { name, address: own },
    to: own,
    subject: j.subject,
    html,
    text,
    messageId,
    inReplyTo: inReplyTo || undefined,
    references: references.length ? references : undefined,
    headers: {
      'X-Mailer': 'MyLogistics',
      'X-ByKonsol-Agent': j.agent_id,
      'X-ByKonsol-Intent': j.intent,
      'Auto-Submitted': 'auto-generated',
    },
  })
  return {
    own,
    raw: built.message as Buffer,
    record: {
      message_id: messageId,
      in_reply_to: inReplyTo,
      references,
      from: own,
      from_name: name,
      to: [own],
      cc: [],
      bcc: [],
      subject: j.subject,
      html,
      text,
    },
  }
}

/** Sends one e-mail and writes it down. Fails with the reason when it did not go out. */
async function sendJob(admin: Admin, secret: string, j: Job): Promise<{ status: string; error?: string }> {
  const { data: cred } = await emailSmtpCreds(admin, { p_kind: 'shared', p_mailbox: j.mailbox_id })
  if (!hasLogin(cred)) throw new Error('The shared mailbox has no saved sign-in')
  const { accessToken } = await withToken(cred)
  const { own, raw, record } = await buildMail(admin, j, cred)
  const failed = await sendRaw({ ...cred, email: own }, accessToken, [own], raw)
  if (failed) throw new Error(failed)
  await fileInSent(cred, accessToken, [], raw)
  const { data: rec, error } = await agentEmailSent(admin, {
    p_secret: secret,
    p_outbox: j.id,
    p_error: null,
    p_msg: record,
  })
  return error
    ? { status: 'sent', error: 'Sent, but not recorded: ' + error.message }
    : { status: rec?.status || 'sent' }
}

type Outcome = { id: string; status: string; error?: string }

// Sends one e-mail. One that did not go out is written down with the reason, so that the next one can follow.
async function trySending(admin: Admin, secret: string, j: Job): Promise<Outcome> {
  try {
    return { id: j.id, ...(await sendJob(admin, secret, j)) }
  } catch (e) {
    const why = String(errorText(e) || e)
    const { data } = await agentEmailSent(admin, { p_secret: secret, p_outbox: j.id, p_msg: null, p_error: why })
    return { id: j.id, status: data?.status || 'queued', error: why }
  }
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-email-secret') || ''
  if (!secret) return refuse('Not allowed', 401)
  const admin = createAdminClient()
  const { data: jobs, error } = await agentEmailJobs(admin, { p_secret: secret, p_limit: 10 })
  if (error) return refuse(error.message, /not allowed/.test(error.message) ? 401 : 500)

  const results: Outcome[] = []
  for (const j of (jobs || []) as Job[]) results.push(await trySending(admin, secret, j))
  return NextResponse.json({ ok: true, processed: results.length, results })
}
