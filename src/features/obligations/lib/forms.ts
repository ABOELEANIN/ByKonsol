// The fields of the windows of the page CUSTOMS OBLIGATIONS, and what a new one starts with.
import type { FieldSpec, Values } from '@/features/customs/fields'
import { qty, type Opt } from '@/features/industrial/parts'
import { todayIso } from '@/shared/lib/format'
import { ACCOUNTING, ANY_REGIME, CHANGES, CHARGES, RECOVERY, REGIMES } from './obligations'
import type { Change, ImportLine, Release, Releases } from './obligations'

export const newChange = (line_id: string, component = 'DUTY'): Values => ({
  ...{ line_id, component, kind: 'PAYMENT', happened_on: todayIso() },
})
export const reversalOf = (c: Change): Values => ({ reverses_id: String(c.id), happened_on: todayIso() })
export const newTreatment = (): Values => ({ component: 'DUTY', regime: 'ANY', valid_from: todayIso() })

const lineName = (l: ImportLine) => `${l.declaration_no ?? '—'} / ${l.line_no} · ${l.item_code ?? l.description ?? ''}`
export const changeFields = (lines: ImportLine[]): FieldSpec[] => [
  {
    ...{ key: 'line_id', label: 'LINE OF THE IMPORT DECLARATION', kind: 'choice', required: true },
    ...{ none: 'Choose the declaration', options: lines.map(l => ({ value: l.line_id, label: lineName(l) })) },
  },
  { key: 'component', label: 'CHARGE', kind: 'choice', required: true, options: CHARGES },
  { key: 'kind', label: 'WHAT CHANGES', kind: 'choice', required: true, options: CHANGES },
  { key: 'amount', label: 'AMOUNT', kind: 'number', required: true },
  { key: 'happened_on', label: 'DAY', kind: 'day', required: true },
  { key: 'until_day', label: 'CUSTOMS WAITS UNTIL', kind: 'day', required: true, when: v => v.kind === 'DEFERRAL' },
  { key: 'reference', label: 'RECEIPT OR DECISION', required: true, hint: 'Its number' },
  { key: 'basis', label: 'CALCULATED ON', kind: 'number', when: v => v.kind === 'INCREASE' },
  { key: 'rate_pct', label: 'RATE %', kind: 'number', when: v => v.kind === 'INCREASE' },
  { key: 'rule', label: 'LAW OR DECISION IT STANDS ON', max: 500 },
  { key: 'note', label: 'NOTE', max: 2000 },
]
export const reversalFields: FieldSpec[] = [
  { key: 'happened_on', label: 'DAY', kind: 'day', required: true },
  { key: 'note', label: 'REASON', required: true, max: 2000 },
]
export const treatmentFields: FieldSpec[] = [
  { key: 'component', label: 'CHARGE', kind: 'choice', required: true, options: CHARGES },
  { key: 'regime', label: 'REGIME', kind: 'choice', required: true, options: [ANY_REGIME, ...REGIMES] },
  { key: 'accounting', label: 'IN THE BOOKS', kind: 'choice', required: true, none: 'Choose', options: ACCOUNTING },
  { key: 'recovery', label: 'DOES IT COME BACK', kind: 'choice', required: true, none: 'Choose', options: RECOVERY },
  { key: 'account', label: 'ACCOUNT', max: 100 },
  { key: 'valid_from', label: 'FROM', kind: 'day', required: true },
  { key: 'basis', label: 'WHAT IT STANDS ON', required: true, max: 1000, hint: 'Law, letter or decision of Finance' },
]

/** The lot and the machine of a release are one choice, so that nobody picks both */
const lotKey = (item: string | null, lot: string | null) => JSON.stringify([item, lot])
export const newRelease = (): Values => ({ goods: '', new_line_id: '', credit: '', authority_on: '' })
export const editRelease = (r: Release): Values => ({
  ...{ id: r.id, move_no: r.move_no, goods: r.machine_id ?? lotKey(r.item_code, r.lot_no), qty: String(r.qty ?? '') },
  ...{ authority_no: r.authority_no ?? '', authority_on: r.authority_on ?? '', new_line_id: r.new_line_id ?? '' },
  ...{ credit: r.credit ? String(r.credit) : '', credit_basis: r.credit_basis ?? '', note: r.note ?? '' },
  status: r.status,
})
/** The form as the database wants it: a machine, or goods with their lot */
export const sentRelease = ({ goods, status: _, ...rest }: Values): Values => {
  if (!goods.startsWith('[')) return { ...rest, machine_id: goods }
  const [item_code, lot_no] = JSON.parse(goods) as string[]
  return { ...rest, item_code, lot_no }
}
const isMachine = (v: Values) => !!v.goods && !v.goods.startsWith('[')

function goodsOptions(h: Releases, r: Release | undefined): Opt[] {
  const lots = h.lots.map(l => ({
    value: lotKey(l.item_code, l.lot_no),
    label: `${l.item_code} · ${l.lot_no} · ${qty(l.free)} ${l.uom}${l.deadline ? ` · ${l.deadline}` : ''}`,
  }))
  const machines = h.machines.map(x => ({
    value: x.id,
    label: [x.name, x.serial_no, x.declaration_no].filter(Boolean).join(' · '),
  }))
  const all = [...lots, ...machines]
  if (!r) return all
  // what this release keeps itself is no longer offered, but it stays the choice of this release
  const mine = r.machine_id ?? lotKey(r.item_code, r.lot_no)
  const name = r.machine ?? `${r.item_code} · ${r.lot_no}`
  return all.some(o => o.value === mine) ? all : [{ value: mine, label: name }, ...all]
}
function lineOptions(h: Releases, r: Release | undefined): Opt[] {
  const all = h.declarations.map(l => ({
    value: l.line_id,
    label: `${l.declaration_no ?? '—'} / ${l.line_no} · ${l.item_code ?? l.description ?? ''} · ${qty(l.quantity)} ${l.uom ?? ''} · ${l.status}`,
  }))
  if (!r?.new_line_id || all.some(o => o.value === r.new_line_id)) return all
  return [{ value: r.new_line_id, label: `${r.new_no ?? '—'} / ${r.new_line}` }, ...all]
}
export function releaseFields(h: Releases, r: Release | undefined): FieldSpec[] {
  const draft = (v: Values) => v.status !== 'APPROVED'
  return [
    { key: 'move_no', label: 'NUMBER OF THIS RELEASE', required: true, max: 60, when: draft },
    {
      ...{ key: 'goods', label: 'LOT OR MACHINE', kind: 'choice', required: true, none: 'Choose', when: draft },
      options: goodsOptions(h, r),
    },
    { key: 'qty', label: 'QUANTITY', kind: 'number', required: true, when: v => draft(v) && !isMachine(v) },
    { key: 'authority_no', label: 'NUMBER OF THE APPROVAL', max: 100, when: draft },
    { key: 'authority_on', label: 'DAY OF THE APPROVAL', kind: 'day', when: draft },
    {
      ...{ key: 'new_line_id', label: 'NEW DECLARATION FOR HOME USE', kind: 'choice', none: 'Not made yet' },
      options: lineOptions(h, r),
    },
    { key: 'credit', label: 'DUTY PAID BEFORE THAT COUNTS', kind: 'number' },
    { key: 'credit_basis', label: 'WHAT THIS CREDIT STANDS ON', max: 1000, when: v => Number(v.credit) > 0 },
    { key: 'note', label: 'NOTE', max: 2000 },
  ]
}
