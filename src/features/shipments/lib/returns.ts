// Goods that come back, on the mainland (docs/adr/0086) or over the customs border (docs/adr/0103), from public.fn_return_choices.
export type ReturnLine = {
  id: string
  order: string
  line: number
  code: string | null
  name: string | null
  uom: string | null
  /** What the warehouse loaded or unloaded on the first shipment, what is on returns, and what is left */
  had: number
  back: number
  left: number
}
type Flow = 'LIN' | 'LOU' | 'FIN' | 'FOU'
export type FirstShipment = {
  id: string
  ref: string
  module: Flow
  /** The kind of shipment that brings the goods back: the customs border between the two sides decides */
  back: Flow
  /** Modules that this return needs and that are switched off for the organization */
  off: string[]
  /** Nobody, when the shipment had goods of several customers */
  party: string | null
  at: string
  lines: ReturnLine[] | null
}
export type ReturnChoices = { may: boolean; shipments: FirstShipment[] }

export const WAY_BACK = {
  LIN: 'A customer returns goods',
  LOU: 'Goods go back to a vendor',
  FIN: 'A customer returns goods over the customs border',
  FOU: 'Goods go back to a vendor over the customs border',
} as const

/** A customer sends goods back: what came in goes to a vendor */
export const isFromCustomer = (s: FirstShipment) => s.back === 'LIN' || s.back === 'FIN'
export const isOverBorder = (s: FirstShipment) => s.back === 'FIN' || s.back === 'FOU'

export type ReturnForm = { why: string; lines: Record<string, string> }
export const allOf = (lines: ReturnLine[]) =>
  Object.fromEntries(lines.filter(l => l.left > 0).map(l => [l.id, String(l.left)]))
const wanted = (f: ReturnForm) => Object.entries(f.lines).filter(([, qty]) => Number(qty))
export const tooMuch = (l: ReturnLine, qty: string | undefined) => Number(qty) > l.left || Number(qty) < 0
export const returnReady = (lines: ReturnLine[], f: ReturnForm) =>
  !!f.why.trim() && wanted(f).length > 0 && !lines.some(l => tooMuch(l, f.lines[l.id]))
export const returnSave = (first: string, key: string, f: ReturnForm) => ({
  ...{ first, key, why: f.why },
  lines: wanted(f).map(([line_id, qty]) => ({ line_id, qty })),
})
