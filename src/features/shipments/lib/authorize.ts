/**
 * Customs authorizes an import once before its transport is booked (public.fn_shipment_authorization, docs/adr/0097). It ends when
 * something it was given for changes.
 */
type Check = { code: string; ok: 'YES' | 'NO' | 'LOOK'; what: string | null }
type Who = 'CUSTOMS_TEAM' | 'LOGISTICS_TEAM'
type Given = {
  id: string
  as: Who
  by: string | null
  at: string
  reason: string | null
  ended: string | null
  ended_why: string | null
  changed: string[] | null
}
export type Authorization = {
  state: 'WAITS' | 'GIVEN' | 'CHANGED'
  changed: string[] | null
  /** The goods are still here, so it can be given or taken back */
  open: boolean
  /** As whom this person authorizes; empty: only Customs and the managers of Logistics may */
  as: Who | null
  checks: Check[]
  history: Given[]
}
export const AUTHORIZED = {
  WAITS: 'Waits for the authorization by Customs. The booking can be requested after it.',
  GIVEN: 'Authorized. The booking can be requested.',
  CHANGED: 'The authorization ended, because something changed. The booking waits for a new one.',
}
const CHANGED: Record<string, string> = {
  ...{ party: 'Vendor', site: 'Factory or warehouse', hs: 'HS code', quantity: 'Quantity', value: 'Value' },
  ...{ acid: 'ACID', permits: 'Permits' },
}
export const changedOf = (keys: string[] | null) => (keys ?? []).map(k => CHANGED[k] ?? k)
/** What each line of the list says when it is complete, and when it is not */
const CHECKS: Record<string, [yes: string, no: string]> = {
  ACID_NUMBER: ['The ACID number is there, or none is required', 'The ACID number is missing'],
  PLACE: [
    'The factory or warehouse is chosen',
    'The factory or warehouse is missing. Choose it in the plan of the shipment.',
  ],
  GOODS_LIST: ['The goods and their quantities are on the shipment', 'No goods are on the shipment'],
  HS_CODE: ['Every line of goods has an HS code', 'Goods without an HS code'],
  GOODS_VALUE: ['Every line of goods has a value', 'Goods without a value'],
  APPROVAL_LIST: [
    'No authority is still to answer',
    'Authorities that refused, have not answered or whose answer expired',
  ],
  REGISTER_LIST: ['The registrations of the company are valid', 'Registrations that are missing or expired'],
  AUTHORITY_PAPERS: [
    'GOEIC and NTRA miss no paper for these goods',
    'The type approval or the import permit is missing. Enter it on the page OPEN STEPS, tab PERMITS.',
  ],
  RULE_LIST: ['No approved customs rule prohibits it', 'An approved customs rule prohibits this route'],
}
export const checkWords = (c: Check) => CHECKS[c.code]?.[c.ok === 'YES' ? 0 : 1] ?? c.code
export const CHECK_STATES = { YES: 'Complete', NO: 'Missing', LOOK: 'Please check' }
export const WHO: Record<Who, string> = { CUSTOMS_TEAM: 'Customs', LOGISTICS_TEAM: 'Logistics, instead of Customs' }
export const mayGive = (a: Authorization) =>
  a.open && !!a.as && a.state !== 'GIVEN' && !a.checks.some(c => c.ok === 'NO')
