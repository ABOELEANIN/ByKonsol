'use client'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Json } from '@/infra/supabase/database.types'
import { createClient } from '@/infra/supabase/client'
import { nodeEvents } from '../data/reads'
import { flowAiDecide, flowPin, flowRuns, flowTestAnswer, flowTestClear, flowTestStart } from '../data/flow'
import { Badge, Btn, C, Drawer, Field, TextArea, errMsg, mono, useToast } from '@/shared/ui/kit'
import { FField, KIND, WNode, ago, branchLabel } from './flowShared'
import { whyNot, rowsOf, unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Sign } from '@/shared/ui/Sign'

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

/** Which way the test goes at a box that asks a question */
function AnswerRow({
  n,
  name,
  answer,
  set,
}: {
  n: WNode
  name: string
  answer: string
  set: (answer: string) => void
}) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: C.sec }}>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {name}
      </span>
      {(['YES', 'NO'] as const).map(b => {
        const on = answer === b
        return (
          <button
            key={b}
            type="button"
            aria-pressed={on}
            onClick={() => set(b)}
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
        <div style={{ display: 'grid', gap: 6, paddingInlineStart: 24 }}>
          {choices.map(n => (
            <AnswerRow
              key={n.id}
              n={n}
              name={title(n)}
              answer={answers[n.id] || 'YES'}
              set={b => setAnswers(a => ({ ...a, [n.id]: b }))}
            />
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

function RunLine({ r, on, pick }: { r: RunRow; on: boolean; pick: () => void }) {
  return (
    <button
      type="button"
      onClick={pick}
      style={{
        display: 'flex',
        width: '100%',
        gap: 8,
        alignItems: 'center',
        textAlign: 'start',
        cursor: 'pointer',
        padding: '7px 8px',
        borderRadius: 6,
        border: 'none',
        background: on ? `${C.blue}18` : 'transparent',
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
        insetInlineEnd: 10,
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
          style={{ cursor: 'pointer', border: 'none', background: 'none', color: C.muted, marginInlineStart: 8 }}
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
        runs.map(r => <RunLine key={r.id} r={r} on={r.id === current} pick={() => onPick(r)} />)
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
const StateBadge = ({ status }: { status?: string }) => (
  <Badge color={status ? RUN_COLOR[status] || C.sec : C.muted}>
    {status ? RUN_WORD[status] || status : 'NOT REACHED'}
  </Badge>
)

/** The state of the box, how it was answered and how long it took. */
function StateLine({ node, row }: { node: WNode; row?: FlowRow }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      <StateBadge status={row?.status} />
      {row?.outcome && (
        <Badge color={row.outcome === 'YES' ? C.green : C.red}>{branchLabel(node, row.outcome as 'YES' | 'NO')}</Badge>
      )}
      {row?.entered_at && (
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
          STARTED {new Date(row.entered_at).toLocaleTimeString()} · TOOK {dur(row.entered_at, row.done_at)}
          {row.attempts > 1 ? ` · ${row.attempts} TRIES` : ''}
        </span>
      )}
      {node.config?.pin && (
        <Badge color={C.amber}>
          <Sign name="pin" /> PINNED
        </Badge>
      )}
    </div>
  )
}

const ASK_TEST = { color: C.blue, border: `1px solid ${C.blue}55`, background: `${C.blue}0c`, gap: 10 }
const ASK_AI = { color: C.amber, border: `1px solid ${C.amber}66`, background: `${C.amber}10`, gap: 8 }
/** A box in a colour with a question to the person who looks at the run. */
function Ask({ look, title, children }: { look: typeof ASK_TEST; title: string; children: ReactNode }) {
  return (
    <div
      style={{
        border: look.border,
        background: look.background,
        borderRadius: 8,
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: look.gap,
      }}
    >
      <div style={{ fontFamily: mono, fontSize: 12, color: look.color, letterSpacing: '0.03em' }}>{title}</div>
      {children}
    </div>
  )
}

/** A test that waits for a person: whoever tests answers here. */
function TestAnswer({
  node,
  fields,
  busy,
  onAnswer,
}: {
  node: WNode
  fields: FField[]
  busy: boolean
  onAnswer: (outcome: string | null, form: string | null) => void
}) {
  const task = node.kind === 'TASK'
  const formKeys = fields.filter(
    f => f.step_id === node.step_id && !['TABLE', 'ATTACHMENT', 'OLE_OBJECT', 'FILE_UPLOAD'].includes(f.field_type),
  )
  const [formJson, setFormJson] = useState(
    JSON.stringify(Object.fromEntries(formKeys.map(f => [f.field_key, ''])), null, 2),
  )
  const asksForm = task && formKeys.length > 0
  return (
    <Ask look={ASK_TEST} title="THIS TEST IS WAITING FOR YOUR ANSWER">
      {asksForm && (
        <Field label="FORM DATA (JSON)">
          <TextArea rows={5} value={formJson} onChange={e => setFormJson(e.target.value)} style={area} />
        </Field>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        {task ? (
          <Btn color={C.green} disabled={busy} onClick={() => onAnswer(null, asksForm ? formJson : null)}>
            MARK DONE
          </Btn>
        ) : (
          (['YES', 'NO'] as const).map(b => (
            <Btn key={b} color={b === 'YES' ? C.green : C.red} disabled={busy} onClick={() => onAnswer(b, null)}>
              {branchLabel(node, b)}
            </Btn>
          ))
        )}
      </div>
    </Ask>
  )
}

function Permission({
  pending,
  busy,
  onDecide,
}: {
  pending: NonNullable<FlowRowData['pending']>
  busy: boolean
  onDecide: (approve: boolean) => void
}) {
  return (
    <Ask look={ASK_AI} title="THE AI ASKS PERMISSION BEFORE ACTING">
      <div style={{ fontSize: 14, color: C.text }}>{pending.summary}</div>
      <JsonView v={pending.input} />
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn color={C.green} disabled={busy} onClick={() => onDecide(true)}>
          ALLOW
        </Btn>
        <Btn variant="ghost" color={C.red} disabled={busy} onClick={() => onDecide(false)}>
          REFUSE
        </Btn>
      </div>
    </Ask>
  )
}

const AiStepLine = ({ st }: { st: AiStep }) => (
  <li style={{ fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
    {st.thought && <div style={{ color: C.text }}>{st.thought}</div>}
    {st.tool && (
      <div style={{ fontFamily: mono, fontSize: 12, color: C.purple }}>
        → {st.tool} {st.input ? JSON.stringify(st.input).slice(0, 200) : ''}
      </div>
    )}
    {st.result !== undefined && (
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>← {JSON.stringify(st.result).slice(0, 240)}</div>
    )}
    {st.note && <div style={{ fontSize: 13, color: C.amber }}>{st.note}</div>}
  </li>
)

function AiWork({ ai }: { ai: NonNullable<FlowRowData['ai']> }) {
  const steps = ai.steps || []
  const model = ai.model ? ` · ${String(ai.model).toUpperCase()}` : ''
  const cost = ai.cost_usd != null ? ` · ABOUT $${Number(ai.cost_usd).toFixed(4)}` : ''
  return (
    <Field label={`HOW THE AI WORKED${model}${cost}`}>
      <ol style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 8 }}>
        {steps.map((st, i) => (
          <AiStepLine key={i} st={st} />
        ))}
        {!steps.length && <li style={{ fontSize: 13, color: C.faint }}>No steps recorded</li>}
      </ol>
    </Field>
  )
}

/** What went into the box and came out of it, and what a test uses instead. */
function BoxData({ node, data }: { node: WNode; data?: FlowRowData | null }) {
  const pinned = node.config?.pin
  return (
    <>
      {data?.ai && <AiWork ai={data.ai} />}
      {pinned && (
        <Field label="PINNED OUTPUT (USED BY TEST RUNS INSTEAD OF RUNNING THE BOX)">
          <JsonView v={{ outcome: pinned.outcome, data: pinned.data }} />
        </Field>
      )}
      <Field label="DATA GOING IN">
        <JsonView v={data?.input} />
      </Field>
      <Field label="DATA COMING OUT">
        <JsonView v={data?.output} />
      </Field>
      {data?.last_response && (
        <Field label="LAST ANSWER FROM THE OUTSIDE TOOL">
          <JsonView v={data.last_response} />
        </Field>
      )}
    </>
  )
}

const KEEPS_OUTPUT = ['WEBHOOK', 'AI_AGENT', 'AI_ROUTER', 'AI_EXTRACT', 'AI_WRITE', 'AI_GUARD', 'SUBFLOW']
/** What a test run reuses instead of running the box: its form, or what an outside tool or the AI gave. */
function outputToPin(node: WNode, row?: FlowRow) {
  const out = row?.data?.output || {}
  const given = Object.fromEntries(Object.entries(out).filter(([x]) => x !== 'dry_run' && x !== 'pinned'))
  return {
    p_data: out.form || (KEEPS_OUTPUT.includes(node.kind) ? given : null),
    p_outcome: out.outcome || row?.outcome || null,
  }
}

function PinButton({
  node,
  done,
  busy,
  onPin,
}: {
  node: WNode
  done: boolean
  busy: boolean
  onPin: (off: boolean) => void
}) {
  const pinned = !!node.config?.pin
  if (!pinned && (!done || ['START', 'END', 'CONDITION', 'NOTIFY', 'EMAIL'].includes(node.kind))) return null
  return (
    <Btn variant="ghost" color={C.amber} disabled={busy} onClick={() => onPin(pinned)}>
      {!pinned && <Sign name="pin" />} {pinned ? 'UNPIN' : 'PIN THIS OUTPUT'}
    </Btn>
  )
}

type InspectProps = {
  run: RunRow
  node: WNode
  row?: FlowRow
  runNodeId?: string
  fields: FField[]
  title: string
  canPin: boolean
  onClose: () => void
  onChanged: () => void
}
type Inspected = Pick<InspectProps, 'run' | 'node' | 'row' | 'runNodeId' | 'onChanged'>

/** Answering for a person, deciding for the AI and pinning, each saved at once */
function useInspect({ run, node, row, runNodeId, onChanged }: Inspected) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [busy, setBusy] = useState(false)
  const at = { p_ship: run.id, p_node: runNodeId ?? null }
  /** Saves something, says what came of it and reads the run again. */
  async function save(question: PromiseLike<{ error: { message: string } | null }>, saved: string) {
    setBusy(true)
    const { error } = await question
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(saved)
    onChanged()
  }
  function answer(outcome: string | null, form: string | null) {
    let data: Json = null
    try {
      if (form !== null) data = JSON.parse(form)
    } catch {
      return flash('Form data must be valid JSON', false)
    }
    save(flowTestAnswer(supabase, { ...at, p_outcome: outcome, p_data: data }), 'Answered · the run carries on')
  }
  const decide = (approve: boolean) =>
    save(
      flowAiDecide(supabase, { ...at, p_approve: approve }),
      approve ? 'Allowed · the AI carries on' : 'Refused · the AI was told',
    )
  const pin = (off: boolean) =>
    save(
      flowPin(supabase, { p_node: node.id, ...(off ? { p_data: null, p_outcome: null } : outputToPin(node, row)) }),
      off ? 'Unpinned' : 'Pinned · test runs reuse this output from now on',
    )
  return { toast, busy, answer, decide, pin }
}

const PERSON = ['TASK', 'DECISION', 'APPROVAL']
/** What is known when the run is not simply done with the box */
function BoxNote({ run, row }: Pick<InspectProps, 'run' | 'row'>) {
  return (
    <>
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
    </>
  )
}

const waitsForTester = ({ run, node, row }: InspectProps) =>
  run.is_test && row?.status === 'ACTIVE' && PERSON.includes(node.kind)

export function InspectDrawer(p: InspectProps) {
  const { run, node, row, runNodeId, fields, title, canPin, onClose } = p
  const { toast, busy, answer, decide, pin } = useInspect(p)
  const status = row?.status
  const pending = status === 'WAITING' ? row?.data?.pending : undefined
  return (
    <Drawer
      open
      onClose={onClose}
      kicker={`${KIND[node.kind].label} · ${run.reference}`}
      title={title.toUpperCase()}
      width={560}
      footer={
        <>
          {canPin && <PinButton node={node} done={status === 'DONE'} busy={busy} onPin={pin} />}
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CLOSE
          </Btn>
        </>
      }
    >
      {toast}
      <StateLine node={node} row={row} />
      <BoxNote run={run} row={row} />
      {waitsForTester(p) && <TestAnswer node={node} fields={fields} busy={busy} onAnswer={answer} />}
      {pending && <Permission pending={pending} busy={busy} onDecide={decide} />}
      <BoxData node={node} data={row?.data} />
      <WhatHappened runId={run.id} nodeId={runNodeId} status={status} />
    </Drawer>
  )
}
