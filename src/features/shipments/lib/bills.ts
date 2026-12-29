// The bills a booking asks for (ops.booking_bill, docs/adr/0062), and the steps until the goods are on board.
import type { Bill, Papers } from './journey'

export type BillForm = { party: string | null; level: string; type: string; originals: string; copies: string }
type Kind = 'BL' | 'AWB'

/** The name of a master or a house bill, as the trade writes it */
export const LEVELS: Record<Kind, Record<string, string>> = {
  BL: { MASTER: 'MBL', HOUSE: 'HBL' },
  AWB: { MASTER: 'MAWB', HOUSE: 'HAWB' },
}
export const BILL_TYPES: Record<Kind, [string, string][]> = {
  BL: [
    ['ORIGINAL', 'Original'],
    ['SEAWAY', 'Seaway bill'],
    ['EXPRESS', 'Express release'],
    ['TELEX', 'Telex release'],
  ],
  AWB: [
    ['PAPER', 'Paper air waybill'],
    ['EAWB', 'Electronic air waybill (e-AWB)'],
  ],
}
export const typeName = (type: string) =>
  [...BILL_TYPES.BL, ...BILL_TYPES.AWB].find(([code]) => code === type)?.[1] ?? type

const emptyBill = (party: string | null): BillForm => ({ party, level: '', type: '', originals: '', copies: '' })
const formOfBill = (b: Bill): BillForm => ({
  ...{ party: b.party, level: b.level, type: b.type },
  ...{ originals: String(b.originals), copies: String(b.copies) },
})
/** What was asked for before; else one empty bill, with what the shipment knew of its bill of lading */
export function firstBills({ bills, bill_before: was }: Pick<Papers, 'bills' | 'bill_before'>): BillForm[] {
  if (bills.length) return bills.map(formOfBill)
  return [{ ...emptyBill(null), type: was?.type ?? '', originals: was?.originals?.toString() ?? '' }]
}
/** One bill for the whole shipment, or one for each shipper or consignee; what is filled in goes along */
export const billsFor = (each: boolean, parties: { id: string }[], now: BillForm[]): BillForm[] =>
  each ? parties.map(p => ({ ...now[0], party: p.id })) : [{ ...now[0], party: null }]

export const lackingBills = (bills: BillForm[]) =>
  bills.flatMap(b => [b.level, b.type, b.originals, b.copies]).filter(v => !v.trim()).length

const STEPS: Record<string, string> = {
  EMPTY_PICKED_UP: 'Empty containers picked up',
  SHIPPER_LOADED: 'Goods loaded at the shipper',
  WAREHOUSE_IN: 'Goods received in the warehouse of the service provider',
  PORT_IN: 'Containers entered the port',
  EXPORT_CLEARED: 'Customs cleared the goods for export',
}
export const stepName = (code: string, mode: string) =>
  STEPS[code] ?? (mode === 'SEA' ? 'Loaded on the vessel' : 'Loaded on the aircraft')
