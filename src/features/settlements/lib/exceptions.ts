// The tab EXCEPTIONS of the page CUSTOMS SETTLEMENTS: what may go to an authority although no official source confirms its rule.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Opt } from '@/features/industrial/parts'
import type { Paper } from '@/shared/lib/papers'

type S = string | null
export type About = 'SETTLEMENT' | 'CLAIM' | 'CERTIFICATE'
export type Exception = {
  id: string
  exception_no: string
  legal_basis: string
  reason: string
  valid_until: string
  status: 'PROPOSED' | 'APPROVED' | 'REFUSED' | 'TAKEN_BACK'
  /** Its last day is over */
  ended: boolean
  mine: boolean
  day: string
  by: S
  decider: S
  items: { about: About; label: string }[]
  papers: Paper[]
  events: { id: number; action: string; day: string; note: S; by: S }[]
}
/** A record that is not sent yet and whose rule nobody confirmed */
export type Unconfirmed = { about: About; about_id: string; rule_name: S; label: string; covered: boolean }
export type ExceptionsHome = { organization: string; exceptions: Exception[]; waiting: Unconfirmed[] }

export const ABOUT: Opt[] = [
  { value: 'SETTLEMENT', label: 'Settlement' },
  { value: 'CLAIM', label: 'Refund claim' },
  { value: 'CERTIFICATE', label: 'Certificate of foreign components' },
]
export const DONE: Opt[] = [
  { value: 'PREPARED', label: 'Prepared' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REFUSED', label: 'Refused' },
  { value: 'TAKEN_BACK', label: 'Taken back' },
  { value: 'USED', label: 'Used for a record that was sent' },
]
/** The records are ticked: each is a key of the form, so that a form stays plain text */
const TICK = 'record:'
export const tickKey = (w: Pick<Unconfirmed, 'about_id'>) => TICK + w.about_id
export const newException = (records: string[] = []): Values => ({
  ...{ exception_no: '', legal_basis: '', reason: '', valid_until: '' },
  ...Object.fromEntries(records.map(id => [TICK + id, 'true'])),
})
export const exceptionFields: FieldSpec[] = [
  { key: 'exception_no', label: 'NUMBER OF THIS EXCEPTION', required: true, max: 60 },
  { key: 'legal_basis', label: 'LEGAL BASIS', required: true, max: 2000, hint: 'Law, decree or letter that allows it' },
  { key: 'reason', label: 'REASON', required: true, max: 2000 },
  { key: 'valid_until', label: 'LAST DAY', kind: 'day', required: true },
]
/** What is sent to the database */
export function toSend(v: Values) {
  const records = Object.keys(v).filter(k => k.startsWith(TICK) && v[k] === 'true')
  return {
    ...Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith(TICK))),
    records: records.map(k => k.slice(TICK.length)),
  }
}
