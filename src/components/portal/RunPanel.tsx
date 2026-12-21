'use client'
import type { RpcName } from '@/lib/supabase/database.types'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Badge, Btn, C, Empty, Panel, errMsg, exo, mono, useToast } from '@/components/ui/kit'

interface Run {
  flow_status: string | null
  flow_error: string | null
  flow_version: number | null
  trigger_type: string | null
  started_at: string | null
  completed_at: string | null
  template_id: string
  created_at: string
}
interface Node {
  id: string
  kind: string
  label: string | null
  step_id: string | null
}
interface Flow {
  node_id: string
  status: string
  outcome: string | null
  entered_at: string
  done_at: string | null
  wait_until: string | null
  attempts: number
  last_error: string | null
  seq: number
  data?: any
}
interface Ev {
  id: number
  node_id: string | null
  kind: string
  actor: string | null
  detail: any
  at: string
}

const STATUS: Record<string, string> = {
  RUNNING: C.blue,
  PAUSED: C.amber,
  CANCELLED: C.muted,
  COMPLETED: C.green,
  FAILED: C.red,
}
const FLOW: Record<string, string> = {
  ACTIVE: C.blue,
  WAITING: '#14B8A6',
  RETRY: C.amber,
  DONE: C.green,
  SKIPPED: C.faint,
  FAILED: C.red,
}
const EVENT: Record<string, string> = {
  RUN_STARTED: 'Run started',
  ENTERED: 'Reached',
  COMPLETED: 'Finished',
  SKIPPED: 'Skipped (path not taken)',
  WAITING: 'Timer started',
  APPROVAL_REQUESTED: 'Approval requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  ANSWERED_YES: 'Answered YES',
  ANSWERED_NO: 'Answered NO',
  CALL_SENT: 'Outside tool called',
  CALL_OK: 'Outside tool answered OK',
  RETRY_SCHEDULED: 'Failed, will try again',
  FAILED: 'Failed after all retries',
  RETRY_MANUAL: 'Retried by a manager',
  SKIPPED_MANUAL: 'Skipped by a manager',
  EMAIL_SENT: 'Email sent',
  EMAIL_IN_APP: 'Email delivered in-app',
  PAUSED: 'Paused',
  RESUMED: 'Resumed',
  AI_STARTED: 'AI started working',
  AI_DONE: 'AI finished',
  AI_FAILED: 'AI could not finish',
  AI_NOT_CONNECTED: 'No AI key, fallback taken',
  AI_ASKS_PERMISSION: 'AI asks permission',
  AI_PERMISSION_GIVEN: 'Permission given',
  AI_PERMISSION_REFUSED: 'Permission refused',
  GUARD_BLOCKED: 'Blocked by the safety check',
  SUBFLOW_STARTED: 'Sub-workflow started',
  SUBFLOW_DONE: 'Sub-workflow finished',
  CANCELLED: 'Cancelled',
  REWOUND: 'Rewound to here',
  RUN_COMPLETED: 'Run finished',
  DUPLICATE_BLOCKED: 'Duplicate start signal blocked',
}
function dur(a?: string | null, b?: string | null) {
  if (!a) return '—'
  const ms = (b ? new Date(b).getTime() : Date.now()) - new Date(a).getTime()
  const m = Math.round(ms / 60000)
  if (m < 1) return '<1m'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`
}

export default function RunPanel({ shipmentId }: { shipmentId: string }) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [run, setRun] = useState<Run | null>(null)
  const [nodes, setNodes] = useState<Node[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [flow, setFlow] = useState<Flow[]>([])
  const [events, setEvents] = useState<Ev[]>([])
  const [people, setPeople] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [showLog, setShowLog] = useState(false)

  const load = useCallback(async () => {
    const { data: r } = await supabase
      .from('shipments')
      .select('flow_status,flow_error,flow_version,trigger_type,started_at,completed_at,template_id,created_at')
      .eq('id', shipmentId)
      .maybeSingle()
    setRun(r as Run | null)
    if (!r || !(r as any).flow_status) {
      setLoading(false)
      return
    }
    const [n, f, ev] = await Promise.all([
      supabase
        .from('workflow_nodes')
        .select('id,kind,label,step_id')
        .eq('template_id', (r as any).template_id)
        .eq('version', (r as any).flow_version),
      supabase
        .from('shipment_flow')
        .select('node_id,status,outcome,entered_at,done_at,wait_until,attempts,last_error,seq,data')
        .eq('shipment_id', shipmentId)
        .order('seq'),
      supabase
        .from('workflow_events')
        .select('id,node_id,kind,actor,detail,at')
        .eq('shipment_id', shipmentId)
        .order('id', { ascending: false })
        .limit(300),
    ])
    const ns = (n.data || []) as Node[]
    setNodes(ns)
    setFlow((f.data || []) as Flow[])
    setEvents((ev.data || []) as Ev[])
    const sids = ns.map(x => x.step_id).filter(Boolean) as string[]
    if (sids.length) {
      const { data: st } = await supabase.from('steps').select('id,name').in('id', sids)
      setNames(Object.fromEntries(((st || []) as any[]).map(s => [s.id, s.name])))
    }
    const actors = Array.from(new Set(((ev.data || []) as Ev[]).map(e => e.actor).filter(Boolean))) as string[]
    if (actors.length) {
      const { data: us } = await supabase.from('users').select('id,full_name').in('id', actors)
      setPeople(Object.fromEntries(((us || []) as any[]).map(u => [u.id, u.full_name])))
    }
    setLoading(false)
  }, [shipmentId, supabase])
  useEffect(() => {
    load()
  }, [load])
  // keep it fresh while something is running (timers, outside tools)
  useEffect(() => {
    if (run?.flow_status !== 'RUNNING') return
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [run?.flow_status, load])

  const nodeName = (id: string | null) => {
    const n = nodes.find(x => x.id === id)
    if (!n) return ''
    return n.step_id
      ? names[n.step_id] || 'Step'
      : n.label || (n.kind === 'START' ? 'Trigger' : n.kind === 'END' ? 'End' : n.kind)
  }
  async function act(fn: RpcName, args: Record<string, unknown>, ok: string, confirm?: string) {
    if (confirm && !window.confirm(confirm)) return
    setBusy(true)
    const { error } = await supabase.rpc(fn, args)
    setBusy(false)
    if (error) flash(errMsg(error), false)
    else {
      flash(ok)
      load()
    }
  }

  if (loading) return null
  if (!run?.flow_status) return null

  const durations = flow
    .filter(f => f.done_at && f.status === 'DONE')
    .map(f => new Date(f.done_at!).getTime() - new Date(f.entered_at).getTime())
  const slow = Math.max(0, ...durations)
  const st = run.flow_status

  return (
    <Panel
      title={`WORKFLOW RUN · v${run.flow_version}`}
      style={{ marginBottom: 20 }}
      right={
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Badge color={STATUS[st] || C.sec}>{st}</Badge>
          {st === 'RUNNING' && (
            <Btn
              small
              variant="ghost"
              color={C.amber}
              disabled={busy}
              onClick={() => act('fn_run_pause', { p_ship: shipmentId }, 'Paused')}
            >
              ❚❚ PAUSE
            </Btn>
          )}
          {(st === 'PAUSED' || st === 'FAILED') && (
            <Btn
              small
              variant="ghost"
              color={C.green}
              disabled={busy}
              onClick={() => act('fn_run_resume', { p_ship: shipmentId }, 'Resumed')}
            >
              ▶ RESUME
            </Btn>
          )}
          {st !== 'CANCELLED' && st !== 'COMPLETED' && (
            <Btn
              small
              variant="ghost"
              color={C.red}
              disabled={busy}
              onClick={() => {
                const r = window.prompt('Cancel this run? Open steps will be skipped. Reason (optional):', '')
                if (r !== null) act('fn_run_cancel', { p_ship: shipmentId, p_reason: r }, 'Run cancelled')
              }}
            >
              ✕ CANCEL
            </Btn>
          )}
        </div>
      }
    >
      {toast}
      <div
        style={{
          padding: '10px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 18,
          fontFamily: mono,
          fontSize: 12,
          color: C.faint,
          letterSpacing: '0.03em',
          borderBottom: `1px solid ${C.border}`,
        }}
      >
        <span>
          STARTED BY: <b style={{ color: C.sec }}>{(run.trigger_type || 'FORM').toLowerCase()}</b>
        </span>
        <span>
          STARTED: <b style={{ color: C.sec }}>{run.started_at ? new Date(run.started_at).toLocaleString() : '—'}</b>
        </span>
        <span>
          TOTAL TIME: <b style={{ color: C.text }}>{dur(run.started_at, run.completed_at)}</b>
          {!run.completed_at && st !== 'CANCELLED' ? ' (so far)' : ''}
        </span>
        {run.flow_error && <span style={{ color: C.red }}>ERROR: {run.flow_error}</span>}
      </div>

      {flow.length === 0 ? (
        <Empty>NOTHING HAS RUN YET</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          {flow
            .filter(f => f.status === 'WAITING' && f.data?.pending)
            .map(f => {
              const n = nodes.find(x => x.id === f.node_id)
              return (
                <div
                  key={'p' + f.node_id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 10,
                    alignItems: 'center',
                    margin: '0 0 10px',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: `1px solid ${C.amber}66`,
                    background: `${C.amber}10`,
                  }}
                >
                  <span aria-hidden>✦</span>
                  <span style={{ flex: 1, minWidth: 200, fontSize: 13, color: C.text }}>
                    <b>{n?.label || 'AI worker'}</b>: {f.data.pending.summary || 'asks permission to act'}
                    {f.data.pending.input && (
                      <code
                        style={{ display: 'block', marginTop: 4, fontSize: 12, color: C.muted, whiteSpace: 'pre-wrap' }}
                      >
                        {JSON.stringify(f.data.pending.input).slice(0, 400)}
                      </code>
                    )}
                  </span>
                  <Btn
                    small
                    color={C.green}
                    disabled={busy}
                    onClick={() =>
                      act(
                        'fn_flow_ai_decide',
                        { p_ship: shipmentId, p_node: f.node_id, p_approve: true },
                        'Allowed · the AI carries on',
                      )
                    }
                  >
                    ALLOW
                  </Btn>
                  <Btn
                    small
                    variant="ghost"
                    color={C.red}
                    disabled={busy}
                    onClick={() =>
                      act(
                        'fn_flow_ai_decide',
                        { p_ship: shipmentId, p_node: f.node_id, p_approve: false },
                        'Refused · the AI was told',
                      )
                    }
                  >
                    REFUSE
                  </Btn>
                </div>
              )
            })}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                {['BOX', 'STATUS', 'REACHED', 'FINISHED', 'TIME', ''].map(h => (
                  <th
                    key={h}
                    style={{
                      textAlign: 'left',
                      padding: '8px 12px',
                      fontFamily: mono,
                      fontSize: 12,
                      color: C.faint,
                      letterSpacing: '0.03em',
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {flow.map(f => {
                const n = nodes.find(x => x.id === f.node_id)
                const ms = f.done_at ? new Date(f.done_at).getTime() - new Date(f.entered_at).getTime() : 0
                const isSlow = f.status === 'DONE' && ms > 0 && ms === slow && durations.length > 1
                return (
                  <tr key={f.node_id} style={{ borderBottom: `1px solid ${C.border}` }}>
                    <td style={{ padding: '8px 12px' }}>
                      <Badge color={C.sec}>{n?.kind || '?'}</Badge>{' '}
                      <span style={{ color: C.text, fontFamily: exo }}>{nodeName(f.node_id)}</span>
                      {f.outcome && (
                        <span style={{ marginLeft: 6 }}>
                          <Badge color={f.outcome === 'YES' ? C.green : C.red}>
                            {n?.kind === 'APPROVAL' ? (f.outcome === 'YES' ? 'APPROVED' : 'REJECTED') : f.outcome}
                          </Badge>
                        </span>
                      )}
                      {f.last_error && (
                        <div style={{ fontSize: 13, color: C.red, marginTop: 3 }}>
                          {f.last_error}
                          {f.attempts ? ` · attempt ${f.attempts}` : ''}
                        </div>
                      )}
                      {f.status === 'WAITING' && f.wait_until && (
                        <div style={{ fontSize: 13, color: '#14B8A6', marginTop: 3 }}>
                          Continues {new Date(f.wait_until).toLocaleString()}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <Badge color={FLOW[f.status] || C.sec}>{f.status}</Badge>
                    </td>
                    <td style={{ padding: '8px 12px', color: C.muted, whiteSpace: 'nowrap' }}>
                      {new Date(f.entered_at).toLocaleString()}
                    </td>
                    <td style={{ padding: '8px 12px', color: C.muted, whiteSpace: 'nowrap' }}>
                      {f.done_at ? new Date(f.done_at).toLocaleString() : '—'}
                    </td>
                    <td
                      style={{
                        padding: '8px 12px',
                        color: isSlow ? C.red : C.sec,
                        fontFamily: mono,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {f.status === 'SKIPPED' ? '—' : dur(f.entered_at, f.done_at)}
                      {isSlow ? ' · SLOWEST' : ''}
                    </td>
                    <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', textAlign: 'right' }}>
                      {f.status === 'FAILED' && (
                        <Btn
                          small
                          variant="ghost"
                          color={C.green}
                          disabled={busy}
                          onClick={() => act('fn_run_retry', { p_ship: shipmentId, p_node: f.node_id }, 'Trying again')}
                        >
                          RETRY
                        </Btn>
                      )}
                      {['FAILED', 'WAITING', 'RETRY'].includes(f.status) && (
                        <Btn
                          small
                          variant="ghost"
                          color={C.amber}
                          disabled={busy}
                          onClick={() =>
                            act(
                              'fn_run_skip',
                              { p_ship: shipmentId, p_node: f.node_id },
                              'Skipped',
                              'Skip this box and carry on?',
                            )
                          }
                        >
                          SKIP
                        </Btn>
                      )}
                      {f.status !== 'SKIPPED' && n?.kind !== 'START' && st !== 'CANCELLED' && (
                        <Btn
                          small
                          variant="ghost"
                          color={C.purple}
                          disabled={busy}
                          onClick={() =>
                            act(
                              'fn_run_rewind',
                              { p_ship: shipmentId, p_node: f.node_id },
                              'Rewound',
                              `Rewind to "${nodeName(f.node_id)}"? Everything that happened after it will run again.`,
                            )
                          }
                        >
                          ⟲ REWIND HERE
                        </Btn>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ padding: '8px 16px' }}>
        <Btn small variant="ghost" color={C.sec} onClick={() => setShowLog(v => !v)}>
          {showLog ? 'HIDE HISTORY LOG' : `SHOW HISTORY LOG (${events.length})`}
        </Btn>
      </div>
      {showLog && (
        <div style={{ padding: '0 16px 12px', maxHeight: 360, overflowY: 'auto' }}>
          {events.map(e => (
            <div
              key={e.id}
              style={{
                display: 'flex',
                gap: 12,
                padding: '5px 0',
                borderBottom: `1px solid ${C.border}`,
                fontSize: 13,
              }}
            >
              <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, whiteSpace: 'nowrap' }}>
                {new Date(e.at).toLocaleString()}
              </span>
              <span style={{ color: C.text, flex: 1 }}>
                {EVENT[e.kind] || e.kind}
                {e.node_id ? <span style={{ color: C.sec }}> · {nodeName(e.node_id)}</span> : null}
                {e.detail?.error && <span style={{ color: C.red }}> · {e.detail.error}</span>}
                {e.detail?.reason && <span style={{ color: C.muted }}> · {e.detail.reason}</span>}
              </span>
              <span style={{ color: C.muted, whiteSpace: 'nowrap' }}>
                {e.actor ? people[e.actor] || 'Someone' : 'System'}
              </span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}
