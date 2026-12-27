// The rules of the WORKFLOW RUN card of a shipment. No screen code, no database calls.
export interface Run {
  flow_status: string | null
  flow_error: string | null
  flow_version: number | null
  trigger_type: string | null
  started_at: string | null
  completed_at: string | null
  template_id: string
  created_at: string
}
export interface RunNode {
  id: string
  kind: string
  label: string | null
  step_id: string | null
}
export interface RunBox {
  node_id: string
  status: string
  outcome: string | null
  entered_at: string
  done_at: string | null
  wait_until: string | null
  attempts: number
  last_error: string | null
  seq: number
  data?: { pending?: { summary?: string; input?: unknown } } | null
}
export interface RunEvent {
  id: number
  node_id: string | null
  kind: string
  actor: string | null
  detail: { error?: string; reason?: string } | null
  at: string
}

/** Everything the card shows of one run. */
export type RunView = {
  run: Run
  nodes: RunNode[]
  names: Record<string, string>
  flow: RunBox[]
  events: RunEvent[]
  people: Record<string, string>
}

/** What happened, in the words of the history log. */
export const EVENT: Record<string, string> = {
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
  AI_EMAIL_SENT: 'AI sent an email',
  AI_EMAIL_IN_APP: 'AI email delivered in-app',
  AI_EMAIL_REFUSED: 'AI email not allowed',
  AI_MESSAGE_SENT: 'AI messaged a team',
  AI_CALL_SENT: 'AI called another app',
  AI_CALL_DONE: 'The other app answered the AI',
  AI_REPEAT_STOPPED: 'Not sent a second time',
  GUARD_BLOCKED: 'Blocked by the safety check',
  SUBFLOW_STARTED: 'Sub-workflow started',
  SUBFLOW_DONE: 'Sub-workflow finished',
  CANCELLED: 'Cancelled',
  REWOUND: 'Rewound to here',
  RUN_COMPLETED: 'Run finished',
  DUPLICATE_BLOCKED: 'Duplicate start signal blocked',
}
/** How long something took, or has taken so far: "<1m", "5m", "3h 10m", "4d 2h". */
export function dur(a?: string | null, b?: string | null) {
  if (!a) return '—'
  const ms = (b ? new Date(b).getTime() : Date.now()) - new Date(a).getTime()
  const m = Math.round(ms / 60000)
  if (m < 1) return '<1m'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`
}

/** The name of a box: its step, its own label, or what kind of box it is. */
export function boxName(v: Pick<RunView, 'nodes' | 'names'>, id: string | null): string {
  const n = v.nodes.find(x => x.id === id)
  if (!n) return ''
  if (n.step_id) return v.names[n.step_id] || 'Step'
  if (n.label) return n.label
  return n.kind === 'START' ? 'THE TRIGGER' : n.kind === 'END' ? 'End' : n.kind
}

const taken = (f: RunBox) => (f.done_at ? new Date(f.done_at).getTime() - new Date(f.entered_at).getTime() : 0)

/** The box that took longest, when there is something to compare it with. */
export function slowestTime(flow: RunBox[]): number {
  const times = flow.filter(f => f.done_at && f.status === 'DONE').map(taken)
  return times.length > 1 ? Math.max(0, ...times) : 0
}

export const isSlowest = (f: RunBox, slowest: number): boolean =>
  f.status === 'DONE' && slowest > 0 && taken(f) === slowest

/** The boxes where the AI waits for a person to allow what it wants to do. */
export const aiAsks = (flow: RunBox[]): RunBox[] => flow.filter(f => f.status === 'WAITING' && f.data?.pending)

export const canPause = (status: string) => status === 'RUNNING'
export const canResume = (status: string) => status === 'PAUSED' || status === 'FAILED'
export const canCancel = (status: string) => status !== 'CANCELLED' && status !== 'COMPLETED'
export const canSkip = (f: RunBox) => ['FAILED', 'WAITING', 'RETRY'].includes(f.status)
export const canRewind = (f: RunBox, kind: string | undefined, status: string) =>
  f.status !== 'SKIPPED' && kind !== 'START' && status !== 'CANCELLED'
