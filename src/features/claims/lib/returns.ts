// Imported goods that were exported again unchanged, as the database gives them, and the window that records them.
type Opt = { value: string; label: string }

export type ReturnedGoods = {
  id: number
  item_code: string
  lot_no: string
  qty: number
  uom: string
  released_on: string
  reason: string
  checked_on: string
  check_ref: string
  note: string | null
  import_no: string | null
  export_no: string | null
  export_line: number
  last_day: string | null
  /** customs released the export in time */
  proven: boolean
  by: string | null
  undone: boolean
}
export type PaidLot = {
  item_code: string
  lot_no: string
  left: number
  uom: string
  import_no: string | null
  last_day: string
}
export type ExportOf = {
  line_id: string
  declaration_no: string | null
  line_no: number
  item_code: string
  quantity: number | null
  uom: string | null
}
export type ReturnsHome = { returns: ReturnedGoods[]; lots: PaidLot[]; exports: ExportOf[] }

export const RETURN_REASONS: Opt[] = [
  { value: 'NO_LOCAL_EQUIVALENT', label: 'No local equivalent' },
  { value: 'REJECTED', label: 'Rejected for good' },
]

export type ReturnForm = {
  lot: string
  declaration_line_id: string
  qty: string
  reason: string
  checked_on: string
  check_ref: string
  released_on: string
  note: string
}
export const newReturn: ReturnForm = {
  lot: '',
  declaration_line_id: '',
  qty: '',
  reason: '',
  checked_on: '',
  check_ref: '',
  released_on: '',
  note: '',
}

/** A lot is known by its goods and its number together */
export const lotKey = (l: Pick<PaidLot, 'item_code' | 'lot_no'>) => JSON.stringify([l.item_code, l.lot_no])
export const lotOf = (h: ReturnsHome, key: string) => h.lots.find(l => lotKey(l) === key)

/** Another lot: its whole rest is filled in, and an export line of other goods is let go */
export function withLot(f: ReturnForm, h: ReturnsHome, key: string): ReturnForm {
  const lot = lotOf(h, key)
  const fits = exportsFor(h, key).some(e => e.line_id === f.declaration_line_id)
  return { ...f, lot: key, qty: lot ? String(lot.left) : '', declaration_line_id: fits ? f.declaration_line_id : '' }
}
export const exportsFor = (h: ReturnsHome, key: string) => {
  const goods = lotOf(h, key)?.item_code
  return h.exports.filter(e => e.item_code === goods)
}

/** What the database takes */
export function returnToSave(f: ReturnForm, h: ReturnsHome) {
  const { lot, ...rest } = f
  const of = lotOf(h, lot)
  return { ...rest, item_code: of?.item_code ?? '', lot_no: of?.lot_no ?? '' }
}

/** What the badge of a row says */
export const stateOf = (r: Pick<ReturnedGoods, 'undone' | 'proven'>) =>
  r.undone ? 'Taken back' : r.proven ? 'Duty can be claimed' : 'Waits for the release by customs'

export const returnsFile = (list: ReturnedGoods[]) =>
  list
    .filter(r => !r.undone)
    .map(r => ({
      ...{ CODE: r.item_code, LOT: r.lot_no, QUANTITY: r.qty, UNIT: r.uom, IMPORT: r.import_no, EXPORT: r.export_no },
      ...{ LINE: r.export_line, DAY: r.released_on, REASON: RETURN_REASONS.find(x => x.value === r.reason)?.label },
      ...{
        'CHECKED ON': r.checked_on,
        'REPORT OF THE CUSTOMS COMMITTEE': r.check_ref,
        'LAST DAY': r.last_day,
        NOTE: r.note,
      },
    }))
