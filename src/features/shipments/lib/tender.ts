// THE TENDER, the third part of THE PLAN (docs/adr/0039): the rate of a contract or tariff for each service of a shipment, or a spot quote.

import { amountOf, scopeOf } from '@/shared/lib/priceScope'
import type { Carrier, FreightType, Offer } from './quote'

type Named = { item: string; name: string; names: Record<string, string> | null }
type Price = {
  price: number
  currency: string
  basis: string
  feet: number | null
  /** The truck or step of weight, the country of origin and the product it is for */
  code?: string | null
  country?: string | null
  product?: string | null
}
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
  /** The node of the journey it belongs to, as in THE SERVICE */
  move: string
  /** Empty while nobody has decided */
  way: 'CONTRACT' | 'TARIFF' | 'SPOT' | null
  contract: string | null
  used: { party: string; no: string | null; until: string | null } | null
  /** The number of the open tender it is in */
  tender: string | null
  /** After the approval of the comparison */
  assigned: { provider: string; carrier: string } | null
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
  /** When it was sent to the service providers, and until when they answer */
  sent: string | null
  due: string | null
  hours: number | null
  choice: 'LOGISTICS' | 'PROVIDER' | null
  /** The last comparison of its quotes */
  compared: 'SENT' | 'APPROVED' | 'REFUSED' | 'CANCELLED' | null
  /** It asks for the freight, which has a price for each equipment type */
  freight: boolean
  types: FreightType[]
  preferred: string[]
  asked: Asked[]
}
/** A service provider of a tender and its quote */
type Asked = {
  id: string
  name: string
  mailed: string | null
  ref: string | null
  answered: string | null
  late: boolean
  offers: Offer[]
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
  /** The approved carriers (2PL) and the equipment types of its mode of transport */
  carriers: Carrier[]
  types: (FreightType & { usual: boolean })[]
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

/** What was decided; else the organization's own rate, or the only one. Between several contracts or tariffs a person chooses. */
function start(s: RatedService): string {
  if (s.way) return s.way === SPOT ? SPOT : (s.contract ?? '')
  if (!s.rates.length) return SPOT
  const own = s.rates.filter(r => r.own)
  const all = own.length ? own : s.rates
  return all.length === 1 ? all[0].contract : ''
}
export const rateForm = (t: ShipmentTender): RateForm => Object.fromEntries(t.services.map(s => [s.item, start(s)]))

/** The services that need a spot quote and are in no open tender yet */
export const toTender = (t: ShipmentTender) => t.services.filter(s => s.way === SPOT && !s.tender)

/** Where the shipment stands, in words */
export function standing(t: ShipmentTender): string {
  if (!t.services.length) return 'This shipment needs no service.'
  if (t.services.some(s => !s.way)) return 'Choose a contract, a tariff or a spot quote for each service.'
  if (t.services.every(s => s.way !== SPOT)) return 'All services are contracted: this shipment goes to STEP 3.'
  if (t.services.every(s => s.way !== SPOT || s.assigned))
    return 'All services have an approved service provider: this shipment is ready for STEP 3.'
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

/** One price of a rate in words, with what it is for: "PUEGTM-SC42 3,000 EGP" */
const shortPrice = (p: Price) => [scopeOf(p), amountOf(p)].filter(Boolean).join(' ')
/** The prices of a rate, for the list to choose from; a long list says how many it has */
export const pricesSaid = (r: Rate) =>
  !r.prices?.length
    ? ''
    : r.prices.length > 4
      ? `${shortPrice(r.prices[0])} … (${r.prices.length})`
      : r.prices.map(shortPrice).join(', ')
const ROLE: Record<string, string> = {
  LSP: 'Logistics Service Provider',
  CRR: 'Carrier',
  BRK: 'Customs Broker',
}
export const roleName = (role: string) => ROLE[role] ?? role

/** The boxes to send a tender: who selects the carriers, the hours to respond, c: and a carrier, e: and an equipment type */
export type SendForm = Record<string, string>
export const HOURS = [8, 24, 48]
export const MOST_CARRIERS = 3
export const sendForm = (t: ShipmentTender, x: Tender): SendForm => ({
  choice: 'LOGISTICS',
  hours: '24',
  ...(x.freight ? Object.fromEntries(t.types.filter(e => e.usual).map(e => ['e:' + e.code, 'Y'])) : {}),
})
export const carriersOf = (f: SendForm) => (f.choice === 'LOGISTICS' ? ticked(f, 'c:') : [])
export const typesOf = (f: SendForm) => ticked(f, 'e:')

/** The tenders after the e-mail of one of them went out to these service providers */
export const withMail = (all: ShipmentTender, tender: string, providers: string[]): ShipmentTender => ({
  ...all,
  tenders: all.tenders.map(t =>
    t.id === tender
      ? {
          ...t,
          asked: t.asked.map(a => (providers.includes(a.id) ? { ...a, mailed: new Date().toISOString() } : a)),
        }
      : t,
  ),
})
