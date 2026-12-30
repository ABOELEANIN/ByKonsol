// The goods of a customs file as the database gives them (docs/adr/0077), and the forms that change them.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Opt } from '@/features/industrial/parts'
import { todayIso } from '@/shared/lib/format'
import { ROUTES } from './words'

export type Move = {
  id: number
  kind: string
  quantity: number | null
  last_day: string | null
  on: string
  reference: string | null
  note: string | null
  by: string | null
  back: boolean
  why: string | null
  taker: string | null
  to: string | null
}
export type Lot = {
  id: number
  file_id: string
  shipment: string
  part_no: number
  account: string
  owed: boolean
  place: string
  description: string
  item_code: string | null
  hs_code: string | null
  marks: string | null
  quantity: number
  uom: string
  open: number
  on_the_way: number
  earlier_ref: string | null
  earlier_line: number | null
  taken_over: boolean
  released: boolean
  closed: boolean
  ends: string[]
  last_day: string | null
  moves: Move[]
}
export type Taken = { id: number; lot: Lot; quantity: number; on: string; reference: string | null; back: boolean }
type OnShipment = {
  id: string
  item_code: string | null
  description: string | null
  hs_code: string | null
  quantity: number
  uom: string | null
}
export type Goods = {
  opens: boolean
  must_take: boolean
  released: boolean
  closed: boolean
  lots: Lot[]
  taken: Taken[]
  can_take: Lot[]
  brings: string[]
  units: string[]
  shipment: OnShipment[]
}

const MOVES: Record<string, string> = {
  TAKEN: 'Taken over by another customs file',
  ARRIVED: 'Arrival confirmed',
  SOLD: 'Sold in the duty-free shop',
  DUTY_PAID: 'Duty and taxes paid',
  CUSTOMS_END: 'Customs ended its control',
  LAST_DAY: 'Last day given by customs',
}
export const moveName = (kind: string) => MOVES[kind] ?? kind
/** Goods are written down and taken over until customs releases the file */
export const isOpen = (goods: Goods) => !goods.released && !goods.closed
/** Goods another file took over are given back by that file */
export const canTakeBack = (x: Move) => !x.back && !x.taker
export const isPast = (lot: Lot, today: string) => !!lot.last_day && lot.last_day < today && lot.open > 0
/** Released goods that wait in Egypt under customs control: the same shipment can get a file for their next step */
export const canGoOn = (lot: Lot) => lot.released && lot.open > 0 && lot.place !== 'OVERSEAS'
/** The shipment a lot stands on, or the number of the earlier declaration */
export const origin = (lot: Lot) =>
  lot.earlier_ref
    ? `${lot.earlier_ref} / ${lot.earlier_line}`
    : `${lot.shipment}${lot.part_no > 1 ? ` / ${lot.part_no}` : ''}`

const options = (values: string[], words: (v: string) => string): Opt[] =>
  values.map(value => ({ value, label: words(value) }))

const ONE = { description: '', item_code: '', hs_code: '', marks: '', quantity: '', uom: '' }
/** An empty line; goods of the shipment that are not written down yet fill it in */
export const newLot = (from?: OnShipment): Values => ({
  ...ONE,
  ...(from && {
    ...{ shipment_line_id: from.id, item_code: from.item_code ?? '', description: from.description ?? '' },
    ...{ hs_code: from.hs_code ?? '', quantity: String(from.quantity), uom: from.uom ?? '' },
  }),
})
export const newEarlier = (goods: Goods, ref: string | null): Values => ({
  ...ONE,
  ...{ earlier_ref: ref ?? '', earlier_line: '1', account: goods.brings.length === 1 ? (goods.brings[0] ?? '') : '' },
})
export const lotOf = (l: Lot): Values => ({
  ...{ id: String(l.id), description: l.description, item_code: l.item_code ?? '', hs_code: l.hs_code ?? '' },
  ...{ marks: l.marks ?? '', quantity: String(l.quantity), uom: l.uom },
  ...(l.earlier_ref && { account: l.account, earlier_ref: l.earlier_ref, earlier_line: String(l.earlier_line) }),
})
export const lotFields = (goods: Goods, v: Values): FieldSpec[] => [
  ...(v.earlier_ref === undefined
    ? []
    : ([
        {
          ...{ key: 'account', label: 'ROUTE OF THE EARLIER DECLARATION', kind: 'choice', required: true },
          options: options(goods.brings, r => ROUTES[r] ?? r),
        },
        { key: 'earlier_ref', label: 'NUMBER OF THE EARLIER DECLARATION', required: true, max: 200 },
        { key: 'earlier_line', label: 'LINE OF THE EARLIER DECLARATION', kind: 'number', required: true },
      ] satisfies FieldSpec[])),
  { key: 'description', label: 'DESCRIPTION', required: true, max: 300 },
  { key: 'item_code', label: 'GOODS & SERVICES CODE', max: 100 },
  { key: 'hs_code', label: 'HS CODE', max: 20 },
  { key: 'quantity', label: 'QUANTITY', kind: 'number', required: true },
  { key: 'uom', label: 'UNIT', kind: 'choice', required: true, options: options(goods.units, u => u) },
  { key: 'marks', label: 'SERIAL NUMBERS OR MARKS', max: 1000 },
]

/** What a person can write down for goods under control: an end the route allows while something is open, or a last day */
export const moveKinds = (lot: Lot): string[] =>
  !lot.released || lot.closed ? [] : [...(lot.open > 0 ? lot.ends : []), ...(lot.owed ? ['LAST_DAY'] : [])]
export const newMove = (lot: Lot, kind = ''): Values => ({
  ...{ lot: String(lot.id), kind, quantity: String(lot.open), last_day: '' },
  ...{ happened_on: todayIso(), reference: '', note: '' },
})
export const moveFields = (lot: Lot, v: Values): FieldSpec[] => [
  ...(v.kind === 'TAKEN'
    ? []
    : ([
        {
          ...{ key: 'kind', label: 'WHAT HAPPENED', kind: 'choice', required: true },
          options: options(moveKinds(lot), moveName),
        },
      ] satisfies FieldSpec[])),
  { key: 'quantity', label: 'QUANTITY', kind: 'number', required: true, when: x => x.kind !== 'LAST_DAY' },
  { key: 'last_day', label: 'LAST DAY', kind: 'day', required: true, when: x => x.kind === 'LAST_DAY' },
  { key: 'happened_on', label: 'DAY', kind: 'day', required: true },
  { key: 'reference', label: 'NUMBER OR PAPER THAT PROVES IT', required: true, max: 200 },
  { key: 'note', label: 'NOTE', max: 1000 },
]
/** Only what belongs to the chosen kind is sent */
export const sentMove = (v: Values): Values => (v.kind === 'LAST_DAY' ? { ...v, quantity: '' } : { ...v, last_day: '' })
