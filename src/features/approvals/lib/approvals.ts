// What waits for a second person, as the database gives it.
export type Kind =
  | ('CLAIM' | 'SETTLEMENT' | 'CHARGE_RULE' | 'OBLIGATION' | 'DIFFERENCE' | 'REGIME' | 'COST' | 'BILL' | 'ORDER')
  | ('NORM' | 'YEAR' | 'SHARE' | 'LICENCE' | 'NEED' | 'CONTENT' | 'CERTIFICATE' | 'PROOF' | 'EXCEPTION' | 'FX_RATE')
  | ('GUARANTEE' | 'FX_RULE' | 'FX_ENTRY' | 'TENDER' | 'LOAD')
export type Waiting = {
  kind: Kind
  item: string
  label: string
  amount: number | null
  currency: string | null
  since: string
  days: number
  /** Where the whole record is */
  page: string
  can_refuse: boolean
  /** Why this person cannot approve it: prepared by the person itself, or by the manager who is stood in for */
  why: 'OWN' | 'FOR_PREPARER' | 'OTHER_AREA' | 'DIRECTOR' | null
  by: string | null
}
export type HandoverState = 'NOW' | 'COMING' | 'OVER' | 'ENDED' | 'OFF'
export type Handover = {
  id: string
  from: string
  to: string
  first_day: string
  last_day: string
  note: string | null
  state: HandoverState
}
export type Decision = {
  id: number
  kind: Kind
  label: string
  decision: 'APPROVED' | 'REFUSED'
  note: string | null
  day: string
  by: string | null
  for: string | null
}
export type Person = { id: string; name: string; manager: boolean }
export type Home = {
  manager: boolean
  me: string
  /** Whether approvals are shown to this person at all: a manager, a stand-in, or a work role that prepares */
  decides?: boolean
  stands_in: { name: string; last_day: string }[]
  setting: { remind: number; late: number }
  waiting: Waiting[]
  people: Person[]
  handovers: Handover[]
  decisions: Decision[]
}

export const KIND: Record<Kind, string> = {
  CLAIM: 'Refund claim',
  SETTLEMENT: 'Settlement',
  CHARGE_RULE: 'Rule of the monthly charge',
  OBLIGATION: 'Change of what is owed',
  DIFFERENCE: 'Answer to a difference',
  REGIME: 'Release for the local market',
  COST: 'Landed cost adjustment',
  BILL: 'Bill that differs from the contract',
  ORDER: 'Approval of an order in the ERP',
  NORM: 'Consumption figures',
  YEAR: 'Yearly report',
  SHARE: 'Share of imports in an order',
  LICENCE: 'Industrial document',
  NEED: 'Production requirement',
  CONTENT: 'Local content',
  CERTIFICATE: 'Certificate of foreign components',
  PROOF: 'Proof of origin',
  EXCEPTION: 'Exception for an unconfirmed rule',
  FX_RATE: 'Exchange rate',
  FX_RULE: 'Rule for exchange differences',
  FX_ENTRY: 'Exchange difference in the books',
  GUARANTEE: 'Change of a guarantee',
  TENDER: 'Comparison of quotes',
  LOAD: 'One service provider for a shipment',
}
export const WHY: Record<NonNullable<Waiting['why']>, string> = {
  OWN: 'You prepared this: another person has to approve it',
  OTHER_AREA: 'You prepared this: a person with the right to approve decides',
  FOR_PREPARER: 'You stand in for the person who prepared this: another manager has to decide',
  DIRECTOR: 'The Logistics Director approves this',
}
export const STATE: Record<HandoverState, { label: string; tone: 'good' | 'open' | 'gone' }> = {
  NOW: { label: 'Counts now', tone: 'good' },
  COMING: { label: 'Begins later', tone: 'open' },
  OVER: { label: 'Over', tone: 'gone' },
  ENDED: { label: 'Ended early', tone: 'gone' },
  OFF: { label: 'Does not count: one of the two has another role now', tone: 'open' },
}

export type HandoverForm = Record<'from_user' | 'to_user' | 'first_day' | 'last_day' | 'note', string>
/** Of the person who looks, if this is a manager of the organization */
export const handoverForm = (home: Pick<Home, 'me' | 'people'>, today: string): HandoverForm => ({
  from_user: home.people.some(p => p.id === home.me && p.manager) ? home.me : '',
  ...{ to_user: '', first_day: today, last_day: '', note: '' },
})
/** How late: nothing yet, told to the managers, or told to the Logistics Director */
export const lateness = (w: Pick<Waiting, 'days'>, s: Home['setting']) =>
  w.days >= s.late ? 'late' : w.days >= s.remind ? 'remind' : 'new'
export type Decide = { kind: Kind; item: string; label: string; approve: boolean; note: string }
