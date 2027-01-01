// THE COMPARISON of the quotes of a tender (docs/adr/0042): every offer side by side, the one that is sent for approval, and what was decided.
type OfferType = {
  code: string
  basis: 'CONTAINER' | 'TRUCK' | 'ULD' | 'M3' | 'KG'
  /** In EGP; nothing without an exchange rate */
  amount: number | null
  /** Of the steps of volume or weight only the one the cargo falls into counts */
  counts: boolean
  lowest: boolean
}
/** One service provider with one carrier */
export type ComparedOffer = {
  provider: string
  provider_name: string
  carrier: string
  carrier_name: string
  ref: string
  late: boolean
  currency: string
  days: number
  free: number | null
  departs: string
  until: string
  expired: boolean
  types: OfferType[]
  total: number
  /** The total in EGP, in which the offers are compared; nothing without an exchange rate */
  compared: number | null
  /** The better rate, the better transit time */
  rate: boolean
  time: boolean
}
export type Sent = {
  id: string
  status: 'SENT' | 'APPROVED' | 'REFUSED' | 'CANCELLED'
  provider: string
  provider_name: string
  carrier: string
  carrier_name: string
  note: string | null
  sent: string
  /** The e-mail to the Logistics Manager and Director */
  mailed: string | null
  by: string | null
  decided: string | null
  decider: string | null
  reason: string | null
}
/** public.fn_tender_comparison */
export type Comparison = {
  id: string
  no: string
  open: boolean
  due: string
  shipment: {
    id: string
    ref: string | null
    module: string
    mot: string
    incoterm: string | null
    m3: number | null
    kg: number | null
  }
  services: { item: string; name: string; names: Record<string, string> | null }[]
  /** Service providers without a quote */
  missing: string[]
  rates_on: string | null
  offers: ComparedOffer[]
  /** Whether this person may select an offer now, or decide */
  may: boolean
  decide: boolean
  why: 'OWN' | 'FOR_PREPARER' | 'OTHER_AREA' | 'DIRECTOR' | null
  history: Sent[]
}

export const offerKey = (o: { provider: string; carrier: string }) => `${o.provider} ${o.carrier}`
/** What was sent or approved, else the offer with the better rate */
export function selectedAtFirst(c: Comparison): string {
  const last = c.history[0]
  if (last && (last.status === 'SENT' || last.status === 'APPROVED')) return offerKey(last)
  const best = c.offers.find(o => o.rate)
  return best ? offerKey(best) : ''
}
/** The form after the e-mail went out */
export const withMail = (c: Comparison): Comparison => ({
  ...c,
  history: c.history.map((x, i) => (i ? x : { ...x, mailed: new Date().toISOString() })),
})
/** Quotes may still arrive: every service provider answers, or the time to respond is over */
export const waits = (c: Comparison, now: Date) => c.missing.length > 0 && new Date(c.due) > now

/** The offers are compared in the currency of the exchange rates in Master Data */
export const COMPARED_IN = 'EGP'
export const money = (amount: number) =>
  amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** What the prices of the steps of volume or weight were counted for; nothing for containers and trucks */
export function countedFor(c: Comparison): string {
  const basis = c.offers.flatMap(o => o.types).find(t => t.basis === 'M3' || t.basis === 'KG')?.basis
  if (!basis) return ''
  const size = basis === 'M3' ? c.shipment.m3 : c.shipment.kg
  if (!size) return basis === 'M3' ? 'For one cubic metre' : 'For one kilogram'
  return `${size.toLocaleString('en-US')} ${basis === 'M3' ? 'CBM' : 'KGM'}`
}
