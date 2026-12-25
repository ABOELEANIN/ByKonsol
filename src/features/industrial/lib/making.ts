// What the factory really did: production orders, their material, the comparison of the four layers and the mass balance.
import { qty, type Opt } from './ica'

export type Move = {
  id: number
  kind: string
  item_code: string
  lot_no: string | null
  stage: string | null
  loss_code: string | null
  output_code: string | null
  qty: number
  uom: string | null
  moved_on: string
  reference: string | null
  reason: string | null
  reverses_id: number | null
  undone: boolean
  by: string | null
}
export type Order = {
  id: string
  order_no: string
  batch_no: string | null
  item_code: string
  description: string | null
  site_code: string | null
  uom: string
  planned: number
  started_on: string
  status: 'OPEN' | 'FINISHED' | 'CANCELLED'
  produced: number | null
  finished_on: string | null
  note: string | null
  reason: string | null
  finished_by: string | null
  moves: Move[]
}
export const MOVES: Opt[] = [
  { value: 'ISSUE', label: 'Material into work' },
  { value: 'RETURN', label: 'Material back to the store' },
  { value: 'SCRAP', label: 'Recoverable scrap' },
  { value: 'WASTE', label: 'Non-recoverable waste' },
  { value: 'LOSS', label: 'Loss in the process' },
  { value: 'BY_PRODUCT', label: 'By-product' },
  { value: 'REWORK', label: 'Rework (stays in work)' },
  { value: 'OPENING', label: 'In work from an earlier order' },
  { value: 'CLOSING', label: 'Stays in work after this order' },
  { value: 'ADDITION', label: 'Other material allowed in' },
  { value: 'OTHER_OUT', label: 'Other material allowed out' },
]
/** Kinds of movement that name the kind of loss */
export const NAMES_LOSS = ['SCRAP', 'WASTE', 'LOSS', 'REWORK']
export const isVoid = (m: Pick<Move, 'reverses_id' | 'undone'>) => m.undone || !!m.reverses_id
const IN = ['OPENING', 'ISSUE', 'ADDITION']
/** What is still in work of each material and lot of an order */
export function inWork(o: Order) {
  const left = new Map<string, { item_code: string; lot_no: string | null; uom: string | null; qty: number }>()
  for (const m of o.moves) {
    if (m.kind === 'REWORK') continue
    const key = `${m.item_code}|${m.lot_no ?? ''}`
    const row = left.get(key) ?? { item_code: m.item_code, lot_no: m.lot_no, uom: m.uom, qty: 0 }
    row.qty += (IN.includes(m.kind) ? 1 : -1) * (m.reverses_id ? -1 : 1) * m.qty
    left.set(key, row)
  }
  return [...left.values()]
}

export type OrderForm = {
  id: string
  order_no: string
  batch_no: string
  item_code: string
  site_code: string
  planned: string
  started_on: string
  note: string
}
export const newOrder = (today: string): OrderForm => ({
  ...{ id: '', order_no: '', batch_no: '', item_code: '', site_code: '', planned: '', started_on: today, note: '' },
})
export const editOrder = (o: Order): OrderForm => ({
  ...{ id: o.id, order_no: o.order_no, batch_no: o.batch_no || '', item_code: o.item_code },
  ...{ site_code: o.site_code || '', planned: String(o.planned), started_on: o.started_on, note: o.note || '' },
})
type MoveForm = {
  kind: string
  item_code: string
  lot_no: string
  stage: string
  loss_code: string
  output_code: string
  qty: string
  moved_on: string
  reference: string
}
export const moveForm = (today: string): MoveForm => ({
  ...{ kind: 'ISSUE', item_code: '', lot_no: '', stage: '', loss_code: '', output_code: '', qty: '', moved_on: today },
  reference: '',
})
export type ScrapForm = { item_code: string; qty: string; moved_on: string; reference: string }

// The four layers beside each other --------------------------------------------------------------------------------
type N = number | null
export type Compared = {
  item_code: string
  site_code: string | null
  material: string
  uom: string | null
  produced: number
  standard: N
  submitted: N
  accepted: N
  actual: N
  actual_relevant: N
  accepted_relevant: N
  standard_yield: N
  accepted_yield: N
  actual_yield: N
  actual_loss: N
  accepted_loss: N
  submission_variance: N
  acceptance_variance: N
  disagreement: N
  operational_variance: N
  settlement_variance: N
  yield_variance: N
  loss_variance: N
  kinds: { code: string; standard: N; submitted: N; accepted: N; actual: N }[]
  flags: string[]
}
export const FLAGS: Record<string, string> = {
  NO_STANDARD: 'No standard of the organization',
  NO_ACCEPTANCE: 'No figures accepted by the authority',
  NOT_IN_ACCEPTANCE: 'Material is not in the accepted figures',
  OVER_ACCEPTED: 'More used than accepted',
  LOSS_NOT_ACCEPTED: 'Kind of loss not accepted',
}
/** Every variance with the two numbers it is made of: they are never added up */
export const varianceSteps = (c: Compared) => {
  const less = (what: string, a: N, b: N, result: N, unit = c.uom ?? '') => ({
    what,
    how: `${qty(a)} − ${qty(b)}`,
    result: `${qty(result)} ${unit}`,
  })
  return [
    less('Submitted − standard', c.submitted, c.standard, c.submission_variance),
    less('Submitted − accepted', c.submitted, c.accepted, c.acceptance_variance),
    less('Standard − accepted', c.standard, c.accepted, c.disagreement),
    less('Actual − standard', c.actual, c.standard, c.operational_variance),
    less('For customs: actual − accepted', c.actual_relevant, c.accepted_relevant, c.settlement_variance),
    less('Yield: actual − accepted', c.actual_yield, c.accepted_yield, c.yield_variance, '%'),
    less('Loss: actual − accepted', c.actual_loss, c.accepted_loss, c.loss_variance),
  ]
}
export const compareFile = (rows: Compared[]) =>
  rows.map(c => ({
    PRODUCT: c.item_code,
    FACTORY: c.site_code ?? '',
    MATERIAL: c.material,
    UNIT: c.uom ?? '',
    MADE: c.produced,
    STANDARD: c.standard,
    SUBMITTED: c.submitted,
    ACCEPTED: c.accepted,
    ACTUAL: c.actual,
    'Submitted − standard': c.submission_variance,
    'Submitted − accepted': c.acceptance_variance,
    'Standard − accepted': c.disagreement,
    'Actual − standard': c.operational_variance,
    'For customs: actual − accepted': c.settlement_variance,
    'Yield: actual − accepted': c.yield_variance,
    'Loss: actual − accepted': c.loss_variance,
  }))

export type Mass = {
  key: string | null
  item_code: string
  uom: string | null
  orders: number
  opening: number
  issued: number
  added: number
  returned: number
  content: N
  closing: number
  scrap: number
  waste: number
  loss: number
  by_product: number
  other_out: number
  unexplained: N
}
export const GROUPS: Opt[] = [
  { value: 'ORDER', label: 'Production order' },
  { value: 'BATCH', label: 'Batch' },
  { value: 'PRODUCT', label: 'Product' },
  { value: 'FACTORY', label: 'Factory' },
  { value: 'STAGE', label: 'Stage of production' },
  { value: 'MATERIAL', label: 'Material' },
  { value: 'LOT', label: 'Lot' },
  { value: 'REGIME', label: 'Customs regime' },
  { value: 'ICD', label: 'Import declaration' },
  { value: 'MONTH', label: 'Month' },
]
/** The columns of the balance: what came in first, then where it went */
export const MASS: [string, (m: Mass) => N][] = [
  ['OPENING WORK', m => m.opening],
  ['MATERIAL IN', m => m.issued],
  ['OTHER IN', m => m.added],
  ['RETURNED', m => m.returned],
  ['IN THE PRODUCT', m => m.content],
  ['CLOSING WORK', m => m.closing],
  ['SCRAP', m => m.scrap],
  ['WASTE', m => m.waste],
  ['PROCESS LOSS', m => m.loss],
  ['BY-PRODUCT', m => m.by_product],
  ['OTHER OUT', m => m.other_out],
  ['NOT EXPLAINED', m => m.unexplained],
]
export const massFile = (rows: Mass[], by: string) =>
  rows.map(m => ({
    [by]: m.key ?? '',
    MATERIAL: m.item_code,
    UNIT: m.uom ?? '',
    ...Object.fromEntries(MASS.map(([head, of]) => [head, of(m)])),
  }))
