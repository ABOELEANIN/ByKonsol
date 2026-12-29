// The invoice and the packing list of a new shipping request (docs/adr/0063): what the AI read in them, compared with the goods
// that were entered, and the weight and volume for the Logistics team. The files themselves are kept nowhere.
import type { Picked, QueueLine } from './goods'

type Num = number | null
const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
/** A number above 0; what a document does not say, or says as 0, is not known */
const above0 = (x: unknown): Num => {
  const n = typeof x === 'string' && x.trim() ? Number(x) : x
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null
}
const words = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
const rowsIn = (found: unknown) => (isObject(found) && Array.isArray(found.rows) ? found.rows.filter(isObject) : [])
/** Without the small errors of adding decimals */
const round = (n: number, digits = 3) => Math.round(n * 10 ** digits) / 10 ** digits

// ---- the invoice
export type InvoiceRow = {
  /** The order line it belongs to; empty when none was found */
  line: QueueLine | null
  name: string
  qty: number
  uom: string
  /** Counted in the unit of the order line */
  sameUnit: boolean
}
/** The rows of an invoice; `lines` are the order lines in the order in which the AI was given them */
export const invoiceRows = (found: unknown, lines: QueueLine[]): InvoiceRow[] =>
  rowsIn(found).flatMap(r => {
    const qty = above0(r.qty)
    if (!qty) return []
    const line = lines[Number(r.line) - 1] ?? null
    return [{ line, name: words(r.name), qty, uom: words(r.uom), sameUnit: r.same_unit === true }]
  })

export type Result =
  'IS_SAME' | 'HAS_MORE' | 'HAS_LESS' | 'NOT_FREE' | 'UNIT' | 'NOT_INVOICED' | 'NOT_ENTERED' | 'NO_ORDER'
export type Compared = {
  key: string
  line: QueueLine | null
  /** As the invoice writes it, where no order line was found */
  name: string
  /** What the invoice says: one quantity, or several when a part is in another unit */
  invoiced: { qty: number; uom: string }[]
  entered: Num
  result: Result
}

function resultOf(line: QueueLine, invoice: InvoiceRow[], entered: Num): Result {
  if (!invoice.length) return 'NOT_INVOICED'
  if (invoice.some(r => !r.sameUnit)) return 'UNIT'
  const qty = round(sumOfQty(invoice), 6)
  if (qty > line.available) return 'NOT_FREE'
  if (entered === null) return 'NOT_ENTERED'
  if (qty === round(entered, 6)) return 'IS_SAME'
  return qty > entered ? 'HAS_MORE' : 'HAS_LESS'
}
const sumOfQty = (rows: InvoiceRow[]) => rows.reduce((sum, r) => sum + r.qty, 0)
/** Rows in the unit of the order are added up; the others stay as the invoice has them */
const invoicedOf = (line: QueueLine, rows: InvoiceRow[]) => {
  const same = rows.filter(r => r.sameUnit)
  const others = rows.filter(r => !r.sameUnit).map(r => ({ qty: r.qty, uom: r.uom }))
  return [...(same.length ? [{ qty: round(sumOfQty(same), 6), uom: line.uom }] : []), ...others]
}

/** The invoice beside the entered goods and their order: the entered goods first, then what only the invoice has */
export function compare(invoice: InvoiceRow[], goods: Picked[]): Compared[] {
  const taken = new Set(goods.map(g => g.line.id))
  const only = new Map(invoice.flatMap(r => (r.line && !taken.has(r.line.id) ? [[r.line.id, r.line] as const] : [])))
  const known = (line: QueueLine, entered: Num): Compared => {
    const rows = invoice.filter(r => r.line?.id === line.id)
    return {
      ...{ key: line.id, line, name: '', entered },
      ...{ invoiced: invoicedOf(line, rows), result: resultOf(line, rows, entered) },
    }
  }
  const unknown = invoice.flatMap((r, i): Compared[] =>
    r.line
      ? []
      : [
          {
            ...{ key: `row ${i}`, line: null, name: r.name, entered: null },
            ...{ invoiced: [{ qty: r.qty, uom: r.uom }], result: 'NO_ORDER' as const },
          },
        ],
  )
  return [
    ...goods.map(g => known(g.line, Number(g.qty) || 0)),
    ...[...only.values()].map(line => known(line, null)),
    ...unknown,
  ]
}

/** The goods with the quantities of the invoice, never more than is free on the order. Goods the invoice does not have stay as they are. */
export function withInvoice(compared: Compared[], goods: Picked[]): Picked[] {
  const said = new Map(
    compared.flatMap(c =>
      c.line && c.invoiced.length && c.result !== 'UNIT'
        ? [[c.line.id, { line: c.line, qty: String(Math.min(c.invoiced[0].qty, c.line.available)) }] as const]
        : [],
    ),
  )
  const before = goods.map(g => said.get(g.line.id) ?? g)
  const had = new Set(goods.map(g => g.line.id))
  return [...before, ...[...said.values()].filter(p => !had.has(p.line.id))]
}
/** Whether taking the quantities of the invoice would change anything */
export const changes = (next: Picked[], goods: Picked[]) =>
  next.length !== goods.length || next.some((p, i) => Number(p.qty) !== Number(goods[i].qty))

// ---- the packing list
const SIZES = ['packages', 'gross_kg', 'net_kg', 'volume_m3'] as const
export type Size = (typeof SIZES)[number]
type Sizes = Record<Size, Num>
/** Weight and volume as typed or read; empty: not known */
export type Cargo = Record<Size, string>
type Packing = {
  cargo: Cargo
  /** The total of the document is not the sum of its rows */
  differs: Size[]
}

const KG = new Map(Object.entries({ KG: 1, G: 0.001, TON: 1000, LB: 0.45359237 }))
const M3 = new Map(Object.entries({ M3: 1, L: 0.001, CFT: 0.028316846592 }))
const METRE = new Map(Object.entries({ M: 1, CM: 0.01, MM: 0.001, IN: 0.0254 }))
const times = (n: Num, by: number) => (n === null ? null : n * by)

type Units = { kg: number; m3: number; metre: number }
const unitsOf = (found: Record<string, unknown>): Units => ({
  ...{ kg: KG.get(words(found.weight_unit)) ?? 1, m3: M3.get(words(found.volume_unit)) ?? 1 },
  metre: METRE.get(words(found.size_unit)) ?? 0.01,
})
const sizesOf = (r: Record<string, unknown>, u: Units): Sizes => ({
  packages: above0(r.packages),
  gross_kg: times(above0(r.gross_weight), u.kg),
  net_kg: times(above0(r.net_weight), u.kg),
  volume_m3: times(above0(r.volume), u.m3),
})
/** A row for all its packages; a volume that is not written is length × width × height */
function rowSizes(r: Record<string, unknown>, u: Units): Sizes {
  const said = sizesOf(r, u)
  const [l, w, h] = [r.length, r.width, r.height].map(x => times(above0(x), u.metre))
  const box = l && w && h ? l * w * h : null
  const each = (on: boolean, n: Num) => (on ? times(n, said.packages ?? 1) : n)
  return {
    ...{ packages: said.packages, gross_kg: each(r.weight_each === true, said.gross_kg) },
    net_kg: each(r.weight_each === true, said.net_kg),
    volume_m3: said.volume_m3 === null ? each(true, box) : each(r.volume_each === true, said.volume_m3),
  }
}
/** The sum of the rows; unknown when one of them does not say it */
const sumOfRows = (rows: Sizes[], size: Size): Num =>
  rows.length ? rows.reduce<Num>((sum, r) => (sum === null || r[size] === null ? null : sum + r[size]), 0) : null
/** More than 1% apart: not only rounding */
const apart = (a: Num, b: Num) => a !== null && b !== null && Math.abs(a - b) > 0.01 * Math.max(a, b)

/** Weight, volume and packages of a packing list that was read in one or more parts; nothing when it says none of them */
export function packingOf(parts: unknown[]): Packing | null {
  const read = parts.filter(isObject).map(found => {
    const units = unitsOf(found)
    const total = isObject(found.total) ? sizesOf(found.total, units) : null
    return { total, rows: rowsIn(found).map(r => rowSizes(r, units)) }
  })
  const rows = read.flatMap(r => r.rows)
  const sizes = SIZES.map(size => {
    // the total stands at the end of a list, so the last part that has one counts
    const total = read.reduce<Num>((last, r) => r.total?.[size] ?? last, null)
    const sum = sumOfRows(rows, size)
    return { size, value: total ?? sum, differs: apart(total, sum) }
  })
  if (sizes.every(s => s.value === null)) return null
  const shown = ({ size, value }: { size: Size; value: Num }) =>
    value === null ? '' : String(size === 'packages' ? Math.round(value) : round(value))
  const cargo = Object.fromEntries(sizes.map(s => [s.size, shown(s)])) as Cargo
  return { cargo, differs: sizes.filter(s => s.differs).map(s => s.size) }
}

/** What is saved with the shipping request; nothing when no box is filled in */
export function cargoToSave(cargo: Cargo | null): Partial<Record<Size, number>> | null {
  const filled = SIZES.flatMap(size => (cargo?.[size].trim() ? [[size, Number(cargo[size])] as const] : []))
  return filled.length ? Object.fromEntries(filled) : null
}
