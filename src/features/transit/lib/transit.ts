// Transits as the database gives them (docs/adr/0102), and the forms that change them.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Opt } from '@/features/industrial/parts'

type State = 'PREPARED' | 'ON_THE_WAY' | 'ARRIVED'
export type Step = {
  id: number
  kind: string
  happened_on: string
  reference: string | null
  note: string
  undone_why: string | null
  by: string | null
}
type Unit = { container_no: string | null; seal_no: string | null; size: string | null; driver: string | null }
export type Transit = {
  file_id: string
  ref: string
  route: string
  state: State
  left_on: string | null
  arrived_on: string | null
  departs_on: string | null
  expected_on: string | null
  /** Days after the expected arrival; 0 when they are in time */
  late: number
  origin_office: string | null
  origin_name: string | null
  destination_office: string | null
  destination_name: string | null
  road: string | null
  closed: boolean
  /** The day customs gave, and nobody else */
  last_day: string | null
  declarations: string[]
  goods: { id: number; description: string; item_code: string | null; uom: string; quantity: number; open: number }[]
  units: Unit[]
  vehicles: string[]
  guarantees: string[]
  steps: Step[]
}
export type Home = { on: boolean; may: boolean; today: string; transits: Transit[] }

export const STATES: Record<State, string> = {
  PREPARED: 'Being prepared',
  ON_THE_WAY: 'On the way',
  ARRIVED: 'Arrived',
}
export const STEP_KINDS: Opt[] = [
  { value: 'ASKED_CARRIER', label: 'Asked the carrier' },
  { value: 'ASKED_OFFICE', label: 'Asked the customs office of arrival' },
  { value: 'TOLD_CUSTOMS', label: 'Told the customs office of departure' },
  { value: 'FOUND', label: 'Goods found' },
  { value: 'NOTE', label: 'Note' },
]

/** A late transit that has not arrived needs somebody who asks where the goods are */
export const isMissing = (t: Transit) => t.state === 'ON_THE_WAY' && t.late > 0
export const shown = (rows: Transit[], state: string) => (state ? rows.filter(t => t.state === state) : rows)
export const counted = (rows: Transit[]) => ({
  way: shown(rows, 'ON_THE_WAY').length,
  late: rows.filter(isMissing).length,
})
export const officeOf = (code: string | null, name: string | null) =>
  code ? [name, code].filter(Boolean).join(' · ') : '—'

export const planForm = (t: Transit): Values => ({
  ...{ file: t.file_id, origin_office: t.origin_office ?? '', destination_office: t.destination_office ?? '' },
  ...{ road: t.road ?? '', departs_on: t.departs_on ?? '', expected_on: t.expected_on ?? '' },
})
export const PLAN_FIELDS: FieldSpec[] = [
  { key: 'departs_on', label: 'GOODS LEAVE ON', kind: 'day' },
  { key: 'expected_on', label: 'GOODS ARRIVE BY', kind: 'day' },
  { key: 'road', label: 'ROAD THAT CUSTOMS APPROVED', max: 1000 },
]
export const stepForm = (t: Transit, today: string): Values => ({
  ...{ file: t.file_id, kind: '', happened_on: today, reference: '', note: '' },
})
export const STEP_FIELDS: FieldSpec[] = [
  { key: 'kind', label: 'WHAT WAS DONE', kind: 'choice', required: true, options: STEP_KINDS },
  { key: 'happened_on', label: 'DAY', kind: 'day', required: true },
  { key: 'reference', label: 'NUMBER OF THE PAPER' },
  { key: 'note', label: 'WHAT THE ANSWER WAS', required: true, max: 2000 },
]
