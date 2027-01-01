// The receipt of an unloaded LIN, and of a FIN without Customs (docs/adr/0085, 0117): the GRN number, the site, and the lot numbers of each line.
import { sumOf, type Warehouse, type WarehouseLine } from './next'

export type LotRow = { lot: string; qty: string; damaged: string }
type ReceiptForm = { paper: string; site: string; lines: Record<string, LotRow[]> }

/** The lines that come into stock: goods with a code of which something was unloaded */
export const receives = (w: Warehouse) => w.lines.filter(l => l.stocked && l.done)

/** Goods that come back go into the lots they left from; what they do not hold, and what is damaged, a person divides */
const firstRows = (l: WarehouseLine): LotRow[] => {
  let left = l.done ?? 0
  const rows = (l.back ?? []).flatMap(b => {
    const qty = Math.min(b.qty, left)
    left = sumOf([String(left), String(-qty)])
    return qty > 0 ? [{ lot: b.lot, qty: String(qty), damaged: '0' }] : []
  })
  if (left > 0 || !rows.length) rows.push({ lot: '', qty: String(left), damaged: '0' })
  rows[0].damaged = String(Math.min(l.damaged ?? 0, Number(rows[0].qty)))
  return rows
}

export const receiptForm = (w: Warehouse): ReceiptForm => ({
  paper: w.paper ?? '',
  site: w.receipt?.site ?? '',
  lines: Object.fromEntries(receives(w).map(l => [l.id, firstRows(l)])),
})

/** What is not in a lot yet; it fills the next row */
export const restOf = (l: WarehouseLine, rows: LotRow[]): LotRow => ({
  lot: '',
  qty: String(Math.max(0, sumOf([String(l.done ?? 0), `-${sumOf(rows.map(r => r.qty))}`]))),
  damaged: String(Math.max(0, sumOf([String(l.damaged ?? 0), `-${sumOf(rows.map(r => r.damaged))}`]))),
})

export const fits = (l: WarehouseLine, rows: LotRow[]) =>
  sumOf(rows.map(r => r.qty)) === (l.done ?? 0) && sumOf(rows.map(r => r.damaged)) === (l.damaged ?? 0)

export const complete = (w: Warehouse, f: ReceiptForm) =>
  !!f.paper.trim() &&
  (!!f.site || !w.receipt?.sites.length) &&
  receives(w).every(l => fits(l, f.lines[l.id]) && f.lines[l.id].every(r => r.lot.trim() && Number(r.qty) > 0))
