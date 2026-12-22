import { toolUseInput } from '@/shared/lib/claude'
import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { learnEmailDone, learnEmailJobs } from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * Silent email reader for the learning engine. The database wakes it (every 5 minutes, only when there
 * are shipment-linked emails waiting and an AI key is saved). It reads each thread,
 * extracts structured facts and writes them back. Nothing is shown to users.
 */
const SCHEMA = {
  type: 'object',
  properties: {
    classification: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: [
            'booking',
            'documents',
            'customs',
            'payment',
            'eta_update',
            'delay_or_issue',
            'quotation',
            'approval',
            'general',
          ],
        },
        direction: { type: 'string', enum: ['inbound', 'outbound', 'internal', 'mixed'] },
        counterparty_role: {
          type: 'string',
          enum: ['supplier', 'client', 'forwarder', 'carrier', 'broker', 'bank', 'authority', 'internal', 'unknown'],
        },
        sentiment: { type: 'string', enum: ['positive', 'neutral', 'concerned', 'negative'] },
        urgency: { type: 'string', enum: ['low', 'normal', 'high'] },
        confidence: { type: 'number' },
      },
      required: ['category', 'direction', 'counterparty_role', 'sentiment', 'urgency', 'confidence'],
    },
    entities: {
      type: 'object',
      properties: {
        commitments: {
          type: 'array',
          items: {
            type: 'object',
            properties: { by: { type: 'string' }, what: { type: 'string' }, due: { type: 'string' } },
            required: ['what'],
          },
        },
        dates: {
          type: 'array',
          items: {
            type: 'object',
            properties: { kind: { type: 'string' }, date: { type: 'string' } },
            required: ['kind', 'date'],
          },
        },
        references: {
          type: 'array',
          items: {
            type: 'object',
            properties: { kind: { type: 'string' }, value: { type: 'string' } },
            required: ['kind', 'value'],
          },
        },
        issues: { type: 'array', items: { type: 'string' } },
      },
      required: ['commitments', 'dates', 'references', 'issues'],
    },
  },
  required: ['classification', 'entities'],
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-email-secret') || ''
  if (!secret) return NextResponse.json({ ok: false }, { status: 401 })
  const admin = createAdminClient()
  const { data, error } = await learnEmailJobs(admin, { p_secret: secret, p_limit: 5 })
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 403 })
  type Job = {
    id: string
    company: string
    mailbox: string
    subject?: string
    messages?: { from: string; to?: string[]; at: string; text: string }[]
  }
  const jobs: Job[] = data?.jobs || []
  const started = Date.now()
  let done = 0
  for (const job of jobs) {
    if (Date.now() - started > 45_000) break
    try {
      const thread = (job.messages || [])
        .map(m => `From: ${m.from}\nTo: ${(m.to || []).join(', ')}\nDate: ${m.at}\n\n${m.text}`)
        .join('\n\n-----\n\n')
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': data.api_key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: data.model,
          max_tokens: 1200,
          system: `You read logistics email threads for ${job.company} (mailbox ${job.mailbox}) and record facts. Only record what the emails say; never invent dates, references or commitments. Dates in ISO format when possible.`,
          messages: [{ role: 'user', content: `Subject: ${job.subject || ''}\n\n${thread.slice(0, 30000)}` }],
          tools: [{ name: 'record', description: 'Record what this thread is about', input_schema: SCHEMA }],
          tool_choice: { type: 'tool', name: 'record' },
        }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error?.message || `AI service answered ${r.status}`)
      const out = toolUseInput(j)
      if (!out) throw new Error('No structured answer')
      await learnEmailDone(admin, { p_secret: secret, p_id: job.id, p_result: out, p_error: null })
      done++
    } catch (e) {
      await learnEmailDone(admin, {
        p_secret: secret,
        p_id: job.id,
        p_result: null,
        p_error: String(errorText(e) || e).slice(0, 300),
      })
    }
  }
  return NextResponse.json({ ok: true, done, jobs: jobs.length })
}
