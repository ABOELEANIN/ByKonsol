// The page BACKGROUND WORK: what waits, failed or stands still (public.fn_jobs_home).
import { momentText } from '@/shared/lib/when'
type S = string | null
export type YearJob = {
  id: string
  year: string
  status: 'WAITING' | 'RUNNING' | 'DONE' | 'FAILED' | 'STOPPED'
  step: 'READ' | 'WRITE'
  orders: number
  lines: number | null
  tries: number
  restarts: number
  error: S
  by: S
  asked_at: string
  started_at: S
  beat_at: string
  ended_at: S
  next_try_at: S
  stale: boolean
}
type CostJob = {
  id: string
  settlement_no: S
  status: string
  tries: number
  error: S
  created_at: string
  updated_at: string
  stale: boolean
}
type Notice = { id: string; adjustment_no: S; kind: string; tries: number; error: S; sent_at: S }
type Message = {
  id: string
  source: string
  message_id: S
  kind: S
  order_no: S
  revision: S
  reason: S
  error: S
  tries: number
  received_at: string
}
export type Home = {
  may: { year: boolean }
  reports: YearJob[]
  costs: CostJob[]
  notices: Notice[]
  messages: Message[]
}

export const STATES: Record<YearJob['status'], string> = {
  WAITING: 'Waits for its turn',
  RUNNING: 'In work',
  DONE: 'Done',
  FAILED: 'Failed',
  STOPPED: 'Stopped',
}
export const isOpen = (j: YearJob) => j.status === 'WAITING' || j.status === 'RUNNING'

/** How far a report is, in one sentence */
export function progress(j: YearJob): string {
  if (j.status === 'WAITING') return 'It begins within a minute'
  if (j.status !== 'RUNNING') return ''
  if (j.next_try_at) return 'It is tried again by itself'
  return j.step === 'READ' ? 'Step 1 of 2: the production orders are read' : 'Step 2 of 2: the report is written'
}
/** A time as the person reads it, up to the minute */
export const at = (time: S) => (time ? momentText(time, 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—')

/** One row for everything that is not finished beside the reports: what it is, what it says, and where it is put right */
type Waiting = {
  key: string
  what: string
  name: string
  said: S
  tries: number
  since: S
  stale: boolean
  page: string
}
export const waiting = (h: Home): Waiting[] => [
  ...h.costs.map(c => ({
    ...{ key: `c${c.id}`, what: 'Landed cost after a settlement', name: c.settlement_no ?? '—', said: c.error },
    ...{ tries: c.tries, since: c.created_at, stale: c.stale, page: '/customs/cost-adjustments' },
  })),
  ...h.notices.map(n => ({
    ...{ key: `n${n.id}`, what: 'Message to Finance', name: n.adjustment_no ?? '—', said: n.error },
    ...{ tries: n.tries, since: n.sent_at, stale: false, page: '/customs/cost-adjustments' },
  })),
  ...h.messages.map(m => ({
    ...{
      key: `m${m.id}`,
      what: 'Order message that was refused',
      name: `${m.source} · ${m.order_no ?? m.message_id ?? '—'}`,
    },
    ...{
      said: m.error ?? m.reason,
      tries: m.tries,
      since: m.received_at,
      stale: false,
      page: '/orders/purchase?tab=connections',
    },
  })),
]
