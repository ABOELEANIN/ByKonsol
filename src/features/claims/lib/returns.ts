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
  regime?: string
  /** the case of refused goods */
  case_no?: string | null
  departed_on?: string | null
  departure_ref?: string | null
  released?: boolean
  /** customs released the export in time, and refused goods are proven to have left */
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
  regime?: string
  last_day: string
  /** goods of this lot that were refused for good */
  cases?: { id: string; case_no: string }[]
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
  rejection_id: string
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
  rejection_id: '',
  checked_on: '',
  check_ref: '',
  released_on: '',
  note: '',
}

/** A lot is known by its goods and its number together */
export const lotKey = (l: Pick<PaidLot, 'item_code' | 'lot_no'>) => JSON.stringify([l.item_code, l.lot_no])
export const lotOf = (h: ReturnsHome, key: string) => h.lots.find(l => lotKey(l) === key)

/** Home use goods get their duty back only when they were refused for their quality */
export const isHomeUse = (l?: Pick<PaidLot, 'regime'>) => l?.regime === 'HOME_USE'
export const reasonsFor = (l?: PaidLot) =>
  isHomeUse(l) ? RETURN_REASONS.filter(r => r.value === 'REJECTED') : RETURN_REASONS

/** Another lot: its whole rest is filled in, and an export line of other goods is let go */
export function withLot(f: ReturnForm, h: ReturnsHome, key: string): ReturnForm {
  const lot = lotOf(h, key)
  const fits = exportsFor(h, key).some(e => e.line_id === f.declaration_line_id)
  const only = lot?.cases?.length === 1 && isHomeUse(lot) ? lot.cases[0]!.id : ''
  return {
    ...f,
    ...{ lot: key, qty: lot ? String(lot.left) : '', declaration_line_id: fits ? f.declaration_line_id : '' },
    ...{ rejection_id: only, reason: isHomeUse(lot) ? 'REJECTED' : f.reason },
  }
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

/** Refused goods of a home use import need the proof that they left the country */
export const needsProof = (r: ReturnedGoods) => !r.undone && isHomeUse(r) && !r.departed_on

/** What the badge of a row says */
export const stateOf = (r: ReturnedGoods) => {
  if (r.undone) return 'Taken back'
  if (r.proven) return 'Duty can be claimed'
  return r.released && needsProof(r) ? 'Waits for the proof that they left' : 'Waits for the release by customs'
}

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
        CASE: r.case_no ?? null,
        'LEFT THE COUNTRY ON': r.departed_on ?? null,
        'PROOF OF DEPARTURE': r.departure_ref ?? null,
        NOTE: r.note,
      },
    }))
