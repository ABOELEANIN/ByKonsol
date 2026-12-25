// The fields of the windows of the page YEARLY RECONCILIATION, and what a new one starts with.
import type { FieldSpec, Values } from '@/features/customs/fields'
import { todayIso } from '@/shared/lib/format'
import { WRITTEN } from './workflow'
import { PERIODS, type Home, type Period, type Year } from './yearly'

export const newYear = (years: Year[], today = todayIso()): Values => {
  // the year after the newest one, else the calendar year of today
  const last = years[0]?.ends_on
  const from = last ? new Date(Date.parse(last) + 86_400_000).toISOString().slice(0, 10) : `${today.slice(0, 4)}-01-01`
  const end = new Date(Date.parse(`${Number(from.slice(0, 4)) + 1}${from.slice(4)}`) - 86_400_000)
  return { code: from.slice(0, 4), starts_on: from, ends_on: end.toISOString().slice(0, 10) }
}
export const editYear = (y: Year): Values => ({
  ...{ id: y.id, code: y.code, starts_on: y.starts_on, ends_on: y.ends_on, close_by: y.close_by ?? '' },
  ...{ responsible: y.responsible ?? '', note: y.note ?? '' },
})
export const yearFields = (people: Home['people']): FieldSpec[] => [
  { key: 'code', label: 'NAME OF THE YEAR', required: true, max: 40 },
  { key: 'starts_on', label: 'FIRST DAY', kind: 'day', required: true },
  { key: 'ends_on', label: 'LAST DAY', kind: 'day', required: true },
  { key: 'close_by', label: 'BOOKS CLOSE BY', kind: 'day' },
  {
    ...{ key: 'responsible', label: 'RESPONSIBLE PERSON', kind: 'choice', none: 'Nobody yet' },
    options: people.map(p => ({ value: p.id, label: p.name ?? '—' })),
  },
  { key: 'note', label: 'NOTE', max: 2000 },
]

export const newPeriod = (y: Year): Values => ({
  year_id: y.id,
  kind: 'CUSTOMS',
  starts_on: y.starts_on,
  ends_on: y.ends_on,
})
export const editPeriod = (y: Year, p: Period): Values => ({
  ...{ id: String(p.id), year_id: y.id, close_by: p.close_by ?? '' },
})
export const periodFields = (old: boolean): FieldSpec[] => [
  {
    ...{ key: 'kind', label: 'KIND OF PERIOD', kind: 'choice', required: true, when: () => !old },
    options: PERIODS.filter(p => p.value !== 'MONTH'),
  },
  { key: 'starts_on', label: 'FIRST DAY', kind: 'day', required: true, when: () => !old },
  { key: 'ends_on', label: 'LAST DAY', kind: 'day', required: true, when: () => !old },
  { key: 'close_by', label: 'CLOSE BY', kind: 'day' },
  { key: 'note', label: 'REASON', required: true, max: 2000, when: v => v.kind === 'ADJUSTMENT' },
]

export const newStep = (report_id: string, step: string): Values => ({ report_id, step, done_on: todayIso() })
export const stepFields = (step: string): FieldSpec[] => [
  { key: 'done_on', label: 'DAY', kind: 'day', required: true },
  { key: 'reference', label: 'NUMBER OF THE PAPER', required: WRITTEN.find(w => w.value === step)?.paper, max: 200 },
  { key: 'note', label: 'NOTE', max: 2000 },
]
export const makeFields: FieldSpec[] = [
  { key: 'note', label: 'WHY A NEW VERSION IS NEEDED', required: true, max: 2000 },
]
