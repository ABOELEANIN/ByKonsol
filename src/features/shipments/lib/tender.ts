// THE TENDER, the third part of THE PLAN (docs/adr/0039): the rate of a contract or tariff for each service of a shipment, or a spot quote.

type Named = { item: string; name: string; names: Record<string, string> | null }
type Price = { price: number; currency: string; basis: string; feet: number | null }
type Rate = {
  way: 'CONTRACT' | 'TARIFF'
  contract: string
  /** Of the organization itself; else a tariff that is published for everybody */
  own: boolean
  party: string
  no: string | null
  until: string | null
  /** For managers only */
  prices: Price[] | null
}
export type RatedService = Named & {
  /** Empty while nobody has decided */
  way: 'CONTRACT' | 'TARIFF' | 'SPOT' | null
  contract: string | null
  used: { party: string; no: string | null; until: string | null } | null
  /** The number of the open tender it is in */
  tender: string | null
  rates: Rate[]
}
export type Tender = {
  id: string
  no: string
  open: boolean
  at: string
  by: string | null
  services: Named[]
  providers: string[]
}
/** set: its modes of transport are known, and fit */
export type Provider = { id: string; name: string; roles: string[]; set: boolean }
/** public.fn_shipment_tender */
export type ShipmentTender = {
  may: boolean
  ready: boolean
  mot: string | null
  services: RatedService[]
  tenders: Tender[]
  providers: Provider[]
}
export const MOST = 5
export const SPOT = 'SPOT'

/** The cards start again when the plan or the services change, not when a rate or a tender does */
export const tenderKey = (t: ShipmentTender) => [t.mot, ...t.services.map(s => s.item)].join(' ')

/** What a service can use: SPOT, or a contract or tariff by its id */
export type RateForm = Record<string, string>
const usedRate = (s: RatedService): Rate[] =>
  s.contract && s.used && s.way !== SPOT && !s.rates.some(r => r.contract === s.contract)
    ? [{ way: s.way ?? 'CONTRACT', contract: s.contract, own: true, prices: null, ...s.used }]
    : []
/** The rates that cover a service, and the one it uses already, also when that has run out since */
export const ratesOf = (s: RatedService): Rate[] => [...s.rates, ...usedRate(s)]

/** What was decided; else the organization's own rate, or the only one. Of several published tariffs a person chooses. */
function start(s: RatedService): string {
  if (s.way) return s.way === SPOT ? SPOT : (s.contract ?? '')
  if (!s.rates.length) return SPOT
  const best = s.rates.find(r => r.own) ?? (s.rates.length === 1 ? s.rates[0] : undefined)
  return best?.contract ?? ''
}
export const rateForm = (t: ShipmentTender): RateForm => Object.fromEntries(t.services.map(s => [s.item, start(s)]))

/** The services that need a spot quote and are in no open tender yet */
export const toTender = (t: ShipmentTender) => t.services.filter(s => s.way === SPOT && !s.tender)

/** Where the shipment stands, in words */
export function standing(t: ShipmentTender): string {
  if (!t.services.length) return 'This shipment needs no service.'
  if (t.services.some(s => !s.way)) return 'Choose a contract, a tariff or a spot quote for each service.'
  if (t.services.every(s => s.way !== SPOT)) return 'All services are contracted: this shipment goes to STEP 3.'
  return toTender(t).length ? 'Tender the services that need a spot quote.' : 'All spot quotes are in a tender.'
}

/** The boxes of a new tender: s: and a service, p: and a service provider */
export type TenderForm = Record<string, string>
export const tenderForm = (t: ShipmentTender): TenderForm =>
  Object.fromEntries(toTender(t).map(s => ['s:' + s.item, 'Y']))
const ticked = (f: TenderForm, kind: string) =>
  Object.keys(f)
    .filter(k => f[k] && k.startsWith(kind))
    .map(k => k.slice(kind.length))
export const itemsOf = (f: TenderForm) => ticked(f, 's:')
export const providersOf = (f: TenderForm) => ticked(f, 'p:')

const BASIS: Record<string, string> = {
  CONSIGNMENT: 'Consignment',
  CONTAINER: 'Container',
  TEU: 'TEU',
  KG: 'Kg gross',
  M3: 'Cubic metre',
  VALUE_PCT: 'Percent of the value',
  CONTAINER_DAY: 'Container and day in the port',
}
export const basisName = (basis: string) => BASIS[basis] ?? basis
const ROLE: Record<string, string> = {
  LSP: 'Logistics Service Provider',
  CRR: 'Carrier',
  BRK: 'Customs Broker',
}
export const roleName = (role: string) => ROLE[role] ?? role
