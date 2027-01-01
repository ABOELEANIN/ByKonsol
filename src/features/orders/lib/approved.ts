// Approved orders and the systems that send them, as the database gives them (docs/adr/0020).
import type { Approval, Checked, Hold } from '@/features/shipments/goods'

export type Term = {
  line_no: number
  item_code: string | null
  uom: string | null
  qty: number | null
  unit_price: number | null
  cancelled_qty: number | null
}
export type Version = {
  id: number
  origin: Approval['origin']
  status: 'APPROVED' | 'WITHDRAWN' | 'CLOSED' | 'CANCELLED'
  revision: number
  source: string | null
  on: string | null
  by: string | null
  ref: string | null
  at: string
  recorded_by: string | null
  kind: 'PO' | 'SO'
  /** Who is on the bill, when it is not the external organization itself */
  billing: string | null
  terms: { currency?: string | null; incoterm?: string | null; lines?: Term[] } | null
  checked: Checked | null
}
export type Differences = {
  from_day: string
  held: { id: string; reference: string; left: boolean; holds: Hold[] }[]
  declared: { id: string; declaration_no: string; direction: string | null; on: string | null }[]
  left_under_hold: {
    shipment: string
    reference: string
    qty: number
    on: string
    why: string
    note: string | null
    by: string | null
  }[]
}
export type Source = {
  id: string
  name: string
  kinds: string[]
  key_end: string
  since: string
  closed: string | null
  last: string | null
}
export type Message = {
  id: number
  at: string
  source: string | null
  kind: string | null
  order_no: string | null
  revision: string | null
  result: 'ACCEPTED' | 'SAME' | 'REFUSED'
  reason: string | null
  said: string | null
  tries: number
}
export type Sources = { sources: Source[]; messages: Message[] }
export type SourceForm = { name: string; po: boolean; so: boolean }

export const VERSION: Record<Version['status'], string> = {
  APPROVED: 'Approved',
  WITHDRAWN: 'Withdrawn',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
}
export const RESULT: Record<Message['result'], string> = {
  ACCEPTED: 'Taken in',
  SAME: 'Nothing new',
  REFUSED: 'Refused',
}
export const sourceOf = (f: SourceForm) => ({
  name: f.name.trim(),
  kinds: [...(f.po ? ['PO'] : []), ...(f.so ? ['SO'] : [])],
})
