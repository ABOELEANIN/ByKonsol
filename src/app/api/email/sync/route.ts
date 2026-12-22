import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { friendlyError, syncImap, type ImapJob, type OutMessage } from '@/features/messaging/mailServer'
import { withToken } from '@/features/messaging/mailServer'
import { jsonBody } from '@/infra/http/body'
import { emailAttachmentsBucket, emailSetAttachments, emailSyncJobs, emailSyncSave } from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * Mailbox sync worker. The database (pg_cron, every 5 minutes, or "Sync now") calls this with the
 * email sync secret. Each run takes the mailboxes that are due, reads new mail over IMAP and saves it.
 */
export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-email-secret') || ''
  if (!secret) return NextResponse.json({ ok: false }, { status: 401 })
  const body = await jsonBody(req)
  const admin = createAdminClient()
  const started = Date.now()
  const deadline = started + 48_000

  const { data: jobs, error } = await emailSyncJobs(admin, {
    p_secret: secret,
    p_limit: 10,
    p_only: (body?.only as string | undefined) || null,
  })
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 403 })

  const report: Record<string, unknown>[] = []
  for (const job of (jobs || []) as ImapJob[]) {
    if (Date.now() > deadline) break
    let saved = 0,
      replies = 0
    const save = async (batch: OutMessage[], cursor: ImapJob['cursor'], final = false, err: string | null = null) => {
      const files = new Map(batch.map(m => [m.key, m._files || []]))
      const clean = batch.map(({ _files, ...m }) => m)
      const { data, error } = await emailSyncSave(admin, {
        p_secret: secret,
        p_kind: job.kind,
        p_mailbox: job.id,
        p_messages: clean,
        p_cursor: cursor,
        p_error: err,
        p_final: final,
      })
      if (error) throw new Error(error.message)
      replies += (data?.agent_replies || []).length
      for (const s of (data?.saved || []) as { key: string; message: string; thread: string; new: boolean }[]) {
        if (!s.new) continue
        saved++
        const list = files.get(s.key) || []
        if (!list.length) continue
        const meta: { name: string; size: number; mime: string; storage_path: string | null }[] = []
        for (let i = 0; i < list.length; i++) {
          const f = list[i]
          const safe = f.name.replace(/[^\w.\-() ]+/g, '_').slice(-120) || 'file'
          const path = `${job.company_id}/${s.thread}/${s.message}/${i}-${safe}`
          const up = await emailAttachmentsBucket(admin).upload(path, f.content, { contentType: f.mime, upsert: true })
          meta.push({ name: f.name, size: f.content.length, mime: f.mime, storage_path: up.error ? null : path })
        }
        await emailSetAttachments(admin, { p_secret: secret, p_message: s.message, p_attachments: meta })
      }
    }
    try {
      const ready = await withToken(job)
      const cursor = await syncImap(ready, deadline, (b, c) => save(b, c))
      await save([], cursor, true, null)
      report.push({ mailbox: job.id, kind: job.kind, saved, agent_replies: replies, ok: true })
    } catch (e) {
      const msg = friendlyError(e, 'IMAP')
      await emailSyncSave(admin, {
        p_secret: secret,
        p_kind: job.kind,
        p_mailbox: job.id,
        p_messages: [],
        p_cursor: null,
        p_error: msg,
        p_final: true,
      })
      report.push({ mailbox: job.id, kind: job.kind, saved, ok: false, error: msg })
    }
  }
  return NextResponse.json({ ok: true, ms: Date.now() - started, mailboxes: report })
}
