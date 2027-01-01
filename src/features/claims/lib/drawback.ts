// The entitlement to drawback (docs/adr/0092): paid lines of imports under DRW, what exports prove, and what was claimed and received.
export type Right = {
  line_id: string
  declaration_no: string | null
  line_no: number
  item_code: string | null
  description: string | null
  currency: string
  paid: number
  /** The part of the goods that left again in time, between 0 and 1 */
  proven: number
  entitled: number | null
  claimed: number
  received: number
  rest: number
  last_day: string | null
  opened_at: string | null
  opened_by: string | null
  note: string | null
  closed_at: string | null
  closed_why: string | null
}
/** The whole drawback in one currency, from the duty that was paid to the money that is still to come */
export type Statement = {
  currency: string
  eligible: number
  calculated: number
  submitted: number
  approved: number
  received: number
  to_receive: number
  not_approved: number
  undecided: number
}
export type RightsHome = { may: boolean; lines: Right[]; statement?: Statement[] }

export const rightState = (r: Pick<Right, 'opened_at' | 'closed_at'>) =>
  r.closed_at ? 'Closed' : r.opened_at ? 'Open' : 'Not opened yet'
