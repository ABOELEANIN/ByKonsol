import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
import { friendlyError, syncImap, type ImapJob, type OutMessage } from '@/features/messaging/mailServer'
import { withToken } from '@/features/messaging/mailServer'
import { readBody, text } from '@/infra/http/input'
import { emailSetAttachments, emailSyncJobs, emailSyncSave, uploadAttachment } from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

type Admin = ReturnType<typeof createAdminClient>
type Saved = { key: string; message: string; thread: string; new: boolean }

// puts the files of a message that was saved into the store; one that was refused keeps its name, without a place
async function storeFiles(admin: Admin, secret: string, folder: string, message: string, list: OutMessage['_files']) {
  if (!list?.length) return
  const meta: { name: string; size: number; mime: string; storage_path: string | null }[] = []
  for (const [i, f] of list.entries()) {
    const safe = f.name.replace(/[^\w.\-() ]+/g, '_').slice(-120) || 'file'
    const path = `${folder}/${message}/${i}-${safe}`
    const up = await uploadAttachment(admin, path, f.content, f.mime)
    meta.push({ name: f.name, size: f.content.length, mime: f.mime, storage_path: up.error ? null : path })
  }
  await emailSetAttachments(admin, { p_secret: secret, p_message: message, p_attachments: meta })
}

// reads the new mail of one mailbox and says how it went
async function syncOne(admin: Admin, secret: string, job: ImapJob, deadline: number) {
  const box = { mailbox: job.id, kind: job.kind }
  const at = { p_secret: secret, p_kind: job.kind, p_mailbox: job.id }
  let saved = 0,
    replies = 0
  const save = async (batch: OutMessage[], cursor: ImapJob['cursor'], final = false) => {
    const { data, error } = await emailSyncSave(admin, {
      ...at,
      p_messages: batch.map(({ _files, ...m }) => m),
      p_cursor: cursor,
      p_error: null,
      p_final: final,
    })
    if (error) throw new Error(error.message)
    replies += (data?.agent_replies || []).length
    const fresh = ((data?.saved || []) as Saved[]).filter(s => s.new)
    for (const s of fresh) {
      saved++
      const files = batch.find(m => m.key === s.key)?._files
      await storeFiles(admin, secret, `${job.organization_id}/${s.thread}`, s.message, files)
    }
  }
  try {
    const ready = await withToken(job)
    const cursor = await syncImap(ready, deadline, (b, c) => save(b, c))
    await save([], cursor, true)
    return { ...box, saved, agent_replies: replies, ok: true }
  } catch (e) {
    const error = friendlyError(e, 'IMAP')
    await emailSyncSave(admin, { ...at, p_messages: [], p_cursor: null, p_error: error, p_final: true })
    return { ...box, saved, ok: false, error }
  }
}

/**
 * Mailbox sync worker. The database (pg_cron, every 5 minutes, or "Sync now") calls this with the
 * email sync secret. Each run takes the mailboxes that are due, reads new mail over IMAP and saves it.
 */
export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-email-secret') || ''
  if (!secret) return refuse('Not allowed', 401)
  const { only } = await readBody(req, { only: text })
  const admin = createAdminClient()
  const started = Date.now()
  const deadline = started + 48_000

  const { data: jobs, error } = await emailSyncJobs(admin, {
    p_secret: secret,
    p_limit: 10,
    p_only: only || null,
  })
  if (error) return refuse(error.message, 403)

  const report: Record<string, unknown>[] = []
  for (const job of (jobs || []) as ImapJob[]) {
    if (Date.now() > deadline) break
    report.push(await syncOne(admin, secret, job, deadline))
  }
  return NextResponse.json({ ok: true, ms: Date.now() - started, mailboxes: report })
}
