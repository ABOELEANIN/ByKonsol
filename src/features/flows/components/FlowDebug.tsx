'use client'
import { useCallback, useEffect, useState } from 'react'
import type { Json } from '@/infra/supabase/database.types'
import { createClient } from '@/infra/supabase/client'
import { nodeEvents } from '../data/reads'
import { flowAiDecide, flowPin, flowRuns, flowTestAnswer, flowTestClear, flowTestStart } from '../data/flow'
import { Badge, Btn, C, Drawer, Field, TextArea, errMsg, mono, useToast } from '@/shared/ui/kit'
import { FField, KIND, WNode, ago, branchLabel } from './flowShared'
import { whyNot, rowsOf, unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'

export interface RunRow {
  id: string
  reference: string
  is_test: boolean
  flow_status: string
  flow_version: number
  created_at: string
  done: number
  total: number
}
type EventDetail = { note?: string; error?: string; outcome?: string } & Record<string, unknown>

export interface FlowRow {
  node_id: string
  status: string
  outcome: string | null
  entered_at: string | null
  done_at: string | null
  attempts: number
  last_error: string | null
  data: FlowRowData | null
}
/** One step of an AI box's work, as the run records it. */
type AiStep = { thought?: string; tool?: string; input?: unknown; result?: unknown; note?: string }
/** What a box of a run holds: what came in and out, a waiting call, the AI's work and the last web answer. */
export type FlowRowData = {
  input?: Json
  output?: { form?: Json; outcome?: string | null } & Record<string, Json | undefined>
  pending?: { summary?: string; input?: Json }
  ai?: { model?: string; cost_usd?: number | null; steps?: AiStep[] }
  last_response?: Json
}

export const RUN_COLOR: Record<string, string> = {
  DONE: C.green,
  ACTIVE: C.blue,
  WAITING: '#14B8A6',
  RETRY: C.amber,
  FAILED: C.red,
  SKIPPED: '#94A3B8',
}
export const RUN_WORD: Record<string, string> = {
  DONE: 'DONE',
  ACTIVE: 'WORKING',
  WAITING: 'WAITING',
  RETRY: 'RETRYING',
  FAILED: 'FAILED',
  SKIPPED: 'NOT TAKEN',
}
export function dur(a?: string | null, b?: string | null) {
  if (!a) return ''
  const s = Math.max(0, ((b ? new Date(b) : new Date()).getTime() - new Date(a).getTime()) / 1000)
  if (s < 1) return '<1s'
  if (s < 60) return `${Math.round(s)}s`
  if (s < 3600) return `${Math.round(s / 60)}m`
  if (s < 86400) return `${(s / 3600).toFixed(1)}h`
  return `${(s / 86400).toFixed(1)}d`
}

const area = {
  width: '100%',
  boxSizing: 'border-box' as const,
  background: 'transparent',
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: 8,
  fontFamily: mono,
  fontSize: 13,
}
function JsonView({ v }: { v: unknown }) {
  if (v == null || (typeof v === 'object' && !Object.keys(v).length))
    return <div style={{ fontSize: 13, color: C.faint }}>Nothing</div>
  return (
    <pre
      style={{
        margin: 0,
        maxHeight: 240,
        overflow: 'auto',
        padding: 10,
        borderRadius: 6,
        background: C.bg,
        border: `1px solid ${C.border}`,
        fontFamily: mono,
        fontSize: 13,
        color: C.sec,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      }}
    >
      {JSON.stringify(v, null, 2)}
    </pre>
  )
}

// ── Start a test run ─────────────────────────────────────────────────────────
export function TestDrawer({
  templateId,
  start,
  nodes,
  title,
  onClose,
  onStarted,
}: {
  templateId: string
  start?: WNode
  nodes: WNode[]
  title: (n?: WNode | null) => string
  onClose: () => void
  onStarted: (id: string) => void
}) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const sample = start?.config?.sample
  const [payload, setPayload] = useState(sample ? JSON.stringify(sample, null, 2) : '{\n  "reference": "PO-1001"\n}')
  const [auto, setAuto] = useState(true)
  const [skipWaits, setSkipWaits] = useState(true)
  const [live, setLive] = useState(false)
  const choices = nodes.filter(n => n.kind === 'DECISION' || n.kind === 'APPROVAL')
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  async function go() {
    let p: Json
    try {
      p = payload.trim() ? JSON.parse(payload) : {}
    } catch {
      flash('The sample data must be valid JSON', false)
      return
    }
    setBusy(true)
    const { data, error } = await flowTestStart(supabase, {
      p_template: templateId,
      p_payload: p,
      p_opts: { auto, skip_waits: skipWaits, live_calls: live, answers },
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    onStarted(data as string)
  }
  const box = (on: boolean, set: (v: boolean) => void, label: string, hint: string) => (
    <label
      style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, color: C.text, cursor: 'pointer' }}
    >
      <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} style={{ marginTop: 3 }} />
      <span>
        {label}
        <span style={{ display: 'block', fontSize: 13, color: C.faint, marginTop: 2 }}>{hint}</span>
      </span>
    </label>
  )
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="TRY THE DRAFT WITH SAMPLE DATA · NOTHING REAL IS SENT"
      title="TEST RUN"
      width={540}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn color={C.green} disabled={busy} onClick={go}>
            {busy ? 'STARTING…' : '▶ RUN THE TEST'}
          </Btn>
        </>
      }
    >
      {toast}
      <Field label="STARTING DATA (JSON)">
        <TextArea rows={7} value={payload} onChange={e => setPayload(e.target.value)} style={area} />
      </Field>
      <div style={{ fontSize: 13, color: C.faint, marginTop: -6 }}>
        Fields here become {'{{trigger.…}}'}, and fill form fields with the same name in automatic answers.
      </div>
      {box(
        auto,
        setAuto,
        'Answer people boxes automatically',
        'Tasks are completed with sample form data. Turn off to answer each box yourself from the canvas.',
      )}
      {auto && choices.length > 0 && (
        <div style={{ display: 'grid', gap: 6, paddingLeft: 24 }}>
          {choices.map(n => (
            <div key={n.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: C.sec }}>
              <span
                style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {title(n)}
              </span>
              {(['YES', 'NO'] as const).map(b => {
                const on = (answers[n.id] || 'YES') === b
                return (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setAnswers(a => ({ ...a, [n.id]: b }))}
                    style={{
                      cursor: 'pointer',
                      fontFamily: mono,
                      fontSize: 12,
                      padding: '3px 8px',
                      borderRadius: 4,
                      border: `1px solid ${on ? (b === 'YES' ? C.green : C.red) : C.border}`,
                      background: on ? `${b === 'YES' ? C.green : C.red}18` : 'transparent',
                      color: on ? C.text : C.muted,
                    }}
                  >
                    {branchLabel(n, b)}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
      {box(
        skipWaits,
        setSkipWaits,
        'Skip waiting times',
        'Wait boxes finish at once instead of after minutes, hours or days.',
      )}
      {box(
        live,
        setLive,
        'Really call outside tools',
        'Off: the web call is only written down. Emails and notifications are never sent in a test.',
      )}
      <div style={{ fontSize: 13, color: C.faint, lineHeight: 1.6 }}>
        The test runs the draft as it is now (no need to publish). It does not appear in shipment lists, queues or speed
        figures, and is deleted after 7 days. Boxes with a 📌 pinned output reuse it instead of running.
      </div>
    </Drawer>
  )
}

// ── Pick a run to replay ─────────────────────────────────────────────────────
export function RunPicker({
  templateId,
  current,
  onPick,
  onClose,
  canClear,
}: {
  templateId: string
  current?: string
  onPick: (r: RunRow) => void
  onClose: () => void
  canClear: boolean
}) {
  const supabase = createClient()
  const [runs, setRuns] = useState<RunRow[] | null>(null)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    const answer = await flowRuns(supabase, { p_template: templateId })
    setFailed(answer.error ? errMsg(answer.error) : '')
    setRuns(rowsOf<RunRow>(answer.data))
  }, [supabase, templateId])
  useEffect(() => {
    load()
  }, [load, templateId])
  async function clear() {
    if (!window.confirm('Delete all test runs of this workflow?')) return
    const refused = whyNot(await flowTestClear(supabase, { p_template: templateId }))
    if (refused) setFailed(refused)
    else load()
  }
  return (
    <div
      onPointerDown={e => e.stopPropagation()}
      style={{
        position: 'absolute',
        right: 10,
        top: 48,
        zIndex: 6,
        width: 360,
        maxHeight: 380,
        overflowY: 'auto',
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        boxShadow: '0 14px 34px rgba(0,0,0,0.4)',
        padding: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', padding: '4px 6px 8px' }}>
        <span style={{ flex: 1, fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
          RECENT RUNS · PICK ONE TO REPLAY
        </span>
        {canClear && runs?.some(r => r.is_test) && (
          <button
            type="button"
            onClick={clear}
            style={{
              cursor: 'pointer',
              border: 'none',
              background: 'none',
              color: C.red,
              fontFamily: mono,
              fontSize: 12,
            }}
          >
            CLEAR TESTS
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          style={{ cursor: 'pointer', border: 'none', background: 'none', color: C.muted, marginLeft: 8 }}
        >
          ✕
        </button>
      </div>
      <NoAnswer why={failed} again={load} />
      {runs === null ? (
        <div style={{ fontSize: 13, color: C.faint, padding: 8 }}>Loading…</div>
      ) : failed ? null : !runs.length ? (
        <div style={{ fontSize: 13, color: C.faint, padding: 8 }}>
          No runs yet. Start a test run to see the flow light up.
        </div>
      ) : (
        runs.map(r => (
          <button
            key={r.id}
            type="button"
            onClick={() => onPick(r)}
            style={{
              display: 'flex',
              width: '100%',
              gap: 8,
              alignItems: 'center',
              textAlign: 'left',
              cursor: 'pointer',
              padding: '7px 8px',
              borderRadius: 6,
              border: 'none',
              background: r.id === current ? `${C.blue}18` : 'transparent',
              color: C.text,
            }}
          >
            <span
              aria-hidden
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                flex: '0 0 8px',
                background:
                  r.flow_status === 'COMPLETED'
                    ? C.green
                    : r.flow_status === 'FAILED'
                      ? C.red
                      : r.flow_status === 'RUNNING'
                        ? C.blue
                        : C.muted,
              }}
            />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span
                style={{
                  display: 'block',
                  fontSize: 13,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {r.reference}
              </span>
              <span style={{ display: 'block', fontFamily: mono, fontSize: 12, color: C.faint }}>
                {(r.flow_status || '').toUpperCase()} · {r.done}/{r.total} BOXES ·{' '}
                {r.flow_version ? `v${r.flow_version}` : 'DRAFT'} · {ago(r.created_at).toUpperCase()}
              </span>
            </span>
            {r.is_test && <Badge color={C.purple}>TEST</Badge>}
          </button>
        ))
      )}
    </div>
  )
}

/** What the run wrote down about one box, read again when its state changes */
function WhatHappened({ runId, nodeId, status }: { runId: string; nodeId?: string; status?: string }) {
  const supabase = createClient()
  const [events, setEvents] = useState<{ kind: string; detail: EventDetail | null; at: string }[]>([])
  const [unreadEvents, setUnreadEvents] = useState('')
  const readEvents = useCallback(async () => {
    if (!nodeId) return
    const answer = await nodeEvents(supabase, runId, nodeId)
    setUnreadEvents(unread(answer))
    setEvents(rowsOf(answer.data))
  }, [runId, nodeId, supabase])
  useEffect(() => {
    readEvents()
  }, [readEvents, status])
  return (
    <>
      <NoAnswer why={unreadEvents} again={readEvents} />
      {events.length > 0 && (
        <Field label="WHAT HAPPENED">
          <div>
            {events.map((e, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  gap: 10,
                  padding: '4px 0',
                  borderBottom: `1px solid ${C.border}`,
                  fontSize: 13,
                  color: C.sec,
                }}
              >
                <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, minWidth: 64 }}>
                  {new Date(e.at).toLocaleTimeString()}
                </span>
                <span style={{ color: C.text }}>{e.kind.replace(/_/g, ' ').toLowerCase()}</span>
                {e.detail && Object.keys(e.detail).length > 0 && (
                  <span style={{ color: C.faint, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {e.detail.note || e.detail.error || e.detail.outcome || ''}
                  </span>
                )}
              </div>
            ))}
          </div>
        </Field>
      )}
    </>
  )
}

// ── Inspect one box of a run ─────────────────────────────────────────────────
export function InspectDrawer({
  run,
  node,
  row,
  runNodeId,
  fields,
  title,
  canPin,
  onClose,
  onChanged,
}: {
  run: RunRow
  node: WNode
  row?: FlowRow
  runNodeId?: string
  fields: FField[]
  title: string
  canPin: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const formKeys = fields.filter(
    f => f.step_id === node.step_id && !['TABLE', 'ATTACHMENT', 'OLE_OBJECT', 'FILE_UPLOAD'].includes(f.field_type),
  )
  const [formJson, setFormJson] = useState(
    JSON.stringify(Object.fromEntries(formKeys.map(f => [f.field_key, ''])), null, 2),
  )
  const [busy, setBusy] = useState(false)
  const k = KIND[node.kind]
  const waitingForPerson =
    run.is_test && row?.status === 'ACTIVE' && ['TASK', 'DECISION', 'APPROVAL'].includes(node.kind)
  const pinned = node.config?.pin
  const out = row?.data?.output || {}
  async function answer(outcome: string | null) {
    let data: Json = null
    if (node.kind === 'TASK' && formKeys.length) {
      try {
        data = JSON.parse(formJson)
      } catch {
        flash('Form data must be valid JSON', false)
        return
      }
    }
    setBusy(true)
    const { error } = await flowTestAnswer(supabase, {
      p_ship: run.id,
      p_node: runNodeId ?? null,
      p_outcome: outcome,
      p_data: data,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash('Answered · the run carries on')
    onChanged()
  }
  async function decide(approve: boolean) {
    setBusy(true)
    const { error } = await flowAiDecide(supabase, {
      p_ship: run.id,
      p_node: runNodeId ?? null,
      p_approve: approve,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(approve ? 'Allowed · the AI carries on' : 'Refused · the AI was told')
    onChanged()
  }
  async function pin(off = false) {
    setBusy(true)
    const data = off
      ? null
      : out.form ||
        (['WEBHOOK', 'AI_AGENT', 'AI_ROUTER', 'AI_EXTRACT', 'AI_WRITE', 'AI_GUARD', 'SUBFLOW'].includes(node.kind)
          ? Object.fromEntries(Object.entries(out).filter(([x]) => x !== 'dry_run' && x !== 'pinned'))
          : null)
    const outcome = off ? null : out.outcome || row?.outcome || null
    const { error } = await flowPin(supabase, { p_node: node.id, p_data: data, p_outcome: outcome })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(off ? 'Unpinned' : 'Pinned · test runs reuse this output from now on')
    onChanged()
  }
  const status = row?.status
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={`${k.label} · ${run.reference}`}
      title={title.toUpperCase()}
      width={560}
      footer={
        <>
          {canPin &&
            (pinned ? (
              <Btn variant="ghost" color={C.amber} disabled={busy} onClick={() => pin(true)}>
                UNPIN
              </Btn>
            ) : (
              row?.status === 'DONE' &&
              !['START', 'END', 'CONDITION', 'NOTIFY', 'EMAIL'].includes(node.kind) && (
                <Btn variant="ghost" color={C.amber} disabled={busy} onClick={() => pin()}>
                  📌 PIN THIS OUTPUT
                </Btn>
              )
            ))}
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CLOSE
          </Btn>
        </>
      }
    >
      {toast}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <Badge color={status ? RUN_COLOR[status] || C.sec : C.muted}>
          {status ? RUN_WORD[status] || status : 'NOT REACHED'}
        </Badge>
        {row?.outcome && (
          <Badge color={row.outcome === 'YES' ? C.green : C.red}>
            {branchLabel(node, row.outcome as 'YES' | 'NO')}
          </Badge>
        )}
        {row?.entered_at && (
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
            STARTED {new Date(row.entered_at).toLocaleTimeString()} · TOOK {dur(row.entered_at, row.done_at)}
            {row.attempts > 1 ? ` · ${row.attempts} TRIES` : ''}
          </span>
        )}
        {pinned && <Badge color={C.amber}>📌 PINNED</Badge>}
      </div>
      {row?.last_error && (
        <div style={{ fontSize: 13, color: C.red, border: `1px solid ${C.red}55`, borderRadius: 6, padding: 8 }}>
          Last error: {row.last_error}
        </div>
      )}
      {!row && (
        <div style={{ fontSize: 13, color: C.faint }}>
          The run has not reached this box{run.flow_status === 'RUNNING' ? ' yet' : ''}.
        </div>
      )}

      {waitingForPerson && (
        <div
          style={{
            border: `1px solid ${C.blue}55`,
            background: `${C.blue}0c`,
            borderRadius: 8,
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ fontFamily: mono, fontSize: 12, color: C.blue, letterSpacing: '0.03em' }}>
            THIS TEST IS WAITING FOR YOUR ANSWER
          </div>
          {node.kind === 'TASK' && formKeys.length > 0 && (
            <Field label="FORM DATA (JSON)">
              <TextArea rows={5} value={formJson} onChange={e => setFormJson(e.target.value)} style={area} />
            </Field>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            {node.kind === 'TASK' ? (
              <Btn color={C.green} disabled={busy} onClick={() => answer(null)}>
                MARK DONE
              </Btn>
            ) : (
              <>
                <Btn color={C.green} disabled={busy} onClick={() => answer('YES')}>
                  {branchLabel(node, 'YES')}
                </Btn>
                <Btn color={C.red} disabled={busy} onClick={() => answer('NO')}>
                  {branchLabel(node, 'NO')}
                </Btn>
              </>
            )}
          </div>
        </div>
      )}

      {row?.status === 'WAITING' && row.data?.pending && (
        <div
          style={{
            border: `1px solid ${C.amber}66`,
            background: `${C.amber}10`,
            borderRadius: 8,
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontFamily: mono, fontSize: 12, color: C.amber, letterSpacing: '0.03em' }}>
            THE AI ASKS PERMISSION BEFORE ACTING
          </div>
          <div style={{ fontSize: 14, color: C.text }}>{row.data.pending.summary}</div>
          <JsonView v={row.data.pending.input} />
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn color={C.green} disabled={busy} onClick={() => decide(true)}>
              ALLOW
            </Btn>
            <Btn variant="ghost" color={C.red} disabled={busy} onClick={() => decide(false)}>
              REFUSE
            </Btn>
          </div>
        </div>
      )}
      {row?.data?.ai && (
        <Field
          label={`HOW THE AI WORKED${row.data.ai.model ? ` · ${String(row.data.ai.model).toUpperCase()}` : ''}${row.data.ai.cost_usd != null ? ` · ABOUT $${Number(row.data.ai.cost_usd).toFixed(4)}` : ''}`}
        >
          <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8 }}>
            {(row.data.ai.steps || []).map((st, i) => (
              <li key={i} style={{ fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
                {st.thought && <div style={{ color: C.text }}>{st.thought}</div>}
                {st.tool && (
                  <div style={{ fontFamily: mono, fontSize: 12, color: C.purple }}>
                    → {st.tool} {st.input ? JSON.stringify(st.input).slice(0, 200) : ''}
                  </div>
                )}
                {st.result !== undefined && (
                  <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
                    ← {JSON.stringify(st.result).slice(0, 240)}
                  </div>
                )}
                {st.note && <div style={{ fontSize: 13, color: C.amber }}>{st.note}</div>}
              </li>
            ))}
            {!(row.data.ai.steps || []).length && <li style={{ fontSize: 13, color: C.faint }}>No steps recorded</li>}
          </ol>
        </Field>
      )}
      {pinned && (
        <Field label="PINNED OUTPUT (USED BY TEST RUNS INSTEAD OF RUNNING THE BOX)">
          <JsonView v={{ outcome: pinned.outcome, data: pinned.data }} />
        </Field>
      )}
      <Field label="DATA GOING IN">
        <JsonView v={row?.data?.input} />
      </Field>
      <Field label="DATA COMING OUT">
        <JsonView v={row?.data?.output} />
      </Field>
      {row?.data?.last_response && (
        <Field label="LAST ANSWER FROM THE OUTSIDE TOOL">
          <JsonView v={row.data.last_response} />
        </Field>
      )}
      <WhatHappened runId={run.id} nodeId={runNodeId} status={row?.status} />
    </Drawer>
  )
}
