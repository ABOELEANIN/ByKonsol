// Goods that were refused for their quality, as the database gives them, and the windows that record them.
import { lotKey } from './returns'

type Opt = { value: string; label: string }
export type Settlement = {
  id: number
  kind: string
  amount: number
  currency: string
  happened_on: string
  reference: string
  note: string | null
  reverses_id: number | null
  reversed: boolean
}
const KEYS = [
  ...['case_no', 'rejected_qty', 'reason', 'inspected_on', 'inspection_ref', 'ncr_ref', 'quarantine_ref'],
  ...[
    'rejected_on',
    'rejection_ref',
    'final_on',
    'final_ref',
    'supplier_told_on',
    'supplier_ref',
    'return_ref',
    'note',
  ],
] as const
type Papers = {
  reason: string
  inspected_on: string
  inspection_ref: string
  ncr_ref: string | null
  quarantine_ref: string | null
  rejected_on: string | null
  rejection_ref: string | null
  final_on: string | null
  final_ref: string | null
  supplier_told_on: string | null
  supplier_ref: string | null
  return_ref: string | null
  note: string | null
}
export type Case = Papers & {
  id: string
  case_no: string
  item_code: string
  lot_no: string
  uom: string
  rejected_qty: number
  import_no: string | null
  import_line: number
  imported_on: string | null
  regime: string
  currency: string
  duty_paid: number | null
  vat_paid: number | null
  last_day: string | null
  returned: number
  proven: number
  by: string | null
  settlements: Settlement[]
}
export type RefusableLot = {
  item_code: string
  lot_no: string
  left: number
  uom: string
  import_no: string | null
  regime: string
}
export type RejectionsHome = { cases: Case[]; lots: RefusableLot[] }

export type CaseForm = Record<(typeof KEYS)[number], string> & { id: string; lot: string }
export const newCase = {
  id: '',
  lot: '',
  ...Object.fromEntries(KEYS.map(k => [k, ''])),
} as CaseForm
export const caseForm = (c: Case): CaseForm =>
  ({
    id: c.id,
    lot: lotKey(c),
    ...Object.fromEntries(KEYS.map(k => [k, String(c[k as keyof Case] ?? '')])),
  }) as CaseForm

export function caseToSave(f: CaseForm, h: RejectionsHome) {
  const { lot, ...rest } = f
  const of = h.lots.find(l => lotKey(l) === lot)
  return { ...rest, item_code: of?.item_code ?? '', lot_no: of?.lot_no ?? '' }
}

export const SETTLEMENTS: Opt[] = [
  { value: 'SUPPLIER_CREDIT', label: 'Credit note of the supplier' },
  { value: 'REPLACEMENT', label: 'Replacement goods' },
  { value: 'RETURN_FREIGHT', label: 'Freight of the return' },
  { value: 'STOCK_REVERSAL', label: 'Value taken out of stock' },
  { value: 'VAT_ADJUSTMENT', label: 'VAT corrected' },
]
export type SettlementForm = {
  rejection_id: string
  kind: string
  amount: string
  currency: string
  happened_on: string
  reference: string
  note: string
}
export const newSettlement = (c: Case): SettlementForm => ({
  ...{ rejection_id: c.id, kind: '', amount: '', currency: c.currency, happened_on: '', reference: '', note: '' },
})

/** What has to happen next, in the order of the procedure */
export function nextStep(c: Case) {
  if (!c.rejected_on) return 'Formal rejection is missing'
  if (!c.final_on) return 'Final refusal is missing'
  if (!c.return_ref) return 'Permission to return is missing'
  if (c.returned < c.rejected_qty) return 'Goods still have to leave'
  return c.proven < c.returned ? 'Waits for customs or for the proof that they left' : 'Duty can be claimed'
}

export const casesFile = (list: Case[]) =>
  list.map(c => ({
    ...{ CASE: c.case_no, CODE: c.item_code, LOT: c.lot_no, REFUSED: c.rejected_qty, UNIT: c.uom, WHY: c.reason },
    ...{ IMPORT: c.import_no, LINE: c.import_line, 'IMPORTED ON': c.imported_on, 'PAID DUTY': c.duty_paid },
    ...{ 'PAID VAT': c.vat_paid, CURRENCY: c.currency, 'INSPECTED ON': c.inspected_on, INSPECTION: c.inspection_ref },
    ...{ 'NON-CONFORMANCE REPORT': c.ncr_ref, 'REJECTED ON': c.rejected_on, REJECTION: c.rejection_ref },
    ...{ 'REFUSED FOR GOOD ON': c.final_on, 'FINAL REFUSAL': c.final_ref, QUARANTINE: c.quarantine_ref },
    ...{ 'SUPPLIER TOLD ON': c.supplier_told_on, 'PERMISSION TO RETURN': c.return_ref, 'EXPORTED AGAIN': c.returned },
    ...{ 'PROVEN TO HAVE LEFT': c.proven, 'LAST DAY': c.last_day },
  }))
