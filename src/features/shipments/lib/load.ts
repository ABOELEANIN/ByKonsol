// STEP 3 (docs/adr/0051): open shipping requests are loaded on one shipment with its equipment, and get its number.
import { modesOf } from '@/shared/lib/loadTypes'

/** What a request still needs before it can be loaded */
export type Missing = 'LOADED' | 'CLOSED' | 'WAITS' | 'MOVEMENT' | 'SERVICE' | 'TENDER' | null
/** A shipping request in short */
export type RequestFacts = {
  id: string
  ref: string
  module: string
  mot: string | null
  /** The country the goods leave from */
  country: string | null
  consignee?: string | null
  party: string | null
  at: string
  pol: string | null
  pod: string | null
  from: string | null
  to: string | null
  kg: number | null
  m3: number | null
  lines: number
  orders: string[]
}
export type OpenRequest = RequestFacts & { missing: Missing; providers: { key: string; name: string }[] }
export type Status = 'SENT' | 'ASSIGNED' | 'REFUSED' | 'CANCELLED' | 'DONE'
export type Used = { code: string; qty: number }
/** public.fn_load_choices */
export type LoadChoices = {
  may: boolean
  requests: OpenRequest[]
  /** What can be chosen for each mode; whole: pieces, else a volume or a weight */
  equipment: Record<string, { code: string; whole: boolean }[]>
  loads: { id: string; status: Status; at: string; provider: string | null; requests: string[] }[]
}
type Rate = {
  code: string
  basis: string
  rate: number | null
  currency: string
  /** What is used of it; empty: not used */
  qty: number | null
  cost: number | null
}
/** What a service provider offered, for every type of equipment, beside what is used */
export type LoadOffer = {
  name: string
  carrier: string | null
  days: number | null
  sources: { way: string; no: string | null }[]
  rates?: Rate[]
  /** The other services of its quote or contract, and all together, in EGP */
  others?: number | null
  total?: number | null
}
type Made = { id: string; ref: string; equipment: string | null }
/** public.fn_load */
export type Load = {
  id: string
  status: Status
  sent: string
  by: string | null
  mailed: string | null
  note: string | null
  decided: string | null
  decider: string | null
  reason: string | null
  provider: string | null
  provider_name: string | null
  requests: RequestFacts[]
  equipment: Used[]
  offers: (LoadOffer & { key: string; requests: string[]; hidden: boolean; better: boolean })[]
  may: boolean
  decide: boolean
  why: 'OWN' | 'FOR_PREPARER' | 'OTHER_AREA' | 'DIRECTOR' | null
  shipment: Made | null
}
/** public.fn_shipment_load, of a shipment or of a request */
export type ShipmentLoad =
  | {
      request: false
      provider: string | null
      at: string | null
      by: string | null
      equipment: Used[]
      /** The prices of a contract are for managers only */
      hidden: boolean
      offer: LoadOffer | null
      requests: RequestFacts[]
    }
  | {
      request: true
      missing: Missing
      may: boolean
      load: { id: string; status: Status } | null
      shipment: Made | null
    }

/** What a request needs, in words */
export const NEEDS: Record<NonNullable<Missing>, string> = {
  LOADED: 'Loaded on a shipment',
  CLOSED: 'Closed',
  WAITS: 'Waits to be loaded',
  MOVEMENT: 'Needs THE MOVEMENT',
  SERVICE: 'Needs THE SERVICE',
  TENDER: 'Needs a contract, a tariff or an approved quote',
}
export const FLOWS = ['FIN', 'FOU', 'LIN', 'LOU']

/** The three filters of the window, one after the other */
export type Filter = { flow: string; mode: string; country: string }
export const filterOf = (r?: RequestFacts): Filter => ({
  ...{ flow: r?.module ?? '', mode: r?.mot ?? '', country: r?.country ?? '' },
})
export const passes = (r: RequestFacts, f: Filter) =>
  (!f.flow || r.module === f.flow) && (!f.mode || r.mot === f.mode) && (!f.country || r.country === f.country)
/** The modes of the flow, and the countries of the requests that the first two filters leave */
export const modeChoices = (f: Filter) => modesOf(f.flow).map(m => ({ value: m.code, label: m.label }))
export const countryChoices = (all: RequestFacts[], f: Filter): string[] =>
  [...new Set(all.filter(r => passes(r, { ...f, country: '' })).flatMap(r => r.country ?? []))].sort()

/** Requests on one shipment travel the same way from port to port */
const way = (r: RequestFacts) => [r.module, r.mot, r.country, r.pol, r.pod].join(' ')
export const fits = (r: RequestFacts, chosen: RequestFacts[]) => chosen.every(x => way(x) === way(r))
export const route = (r: RequestFacts) => [r.pol ?? r.from, r.pod ?? r.to].map(x => x ?? '—').join(' → ')
export const size = (r: RequestFacts) =>
  [r.kg && `${r.kg.toLocaleString('en-US')} KGM`, r.m3 && `${r.m3.toLocaleString('en-US')} CBM`]
    .filter(Boolean)
    .join(' · ')

/** What the chosen requests need as ACID in STEP 4 (docs/adr/0136); empty: one shipper, or no goods into Egypt */
export function acidsOf(chosen: RequestFacts[]): 'ONE' | 'EACH' | null {
  const different = (of: (r: RequestFacts) => string | null | undefined) => new Set(chosen.map(of)).size
  const [first] = chosen
  if (first?.module !== 'FIN' || !first.pod?.startsWith('EG') || different(r => r.party) < 2) return null
  const same = different(r => r.consignee) === 1 && different(r => r.country) === 1
  return first.mot === 'OCNS' && same && first.country ? 'ONE' : 'EACH'
}

/** The service providers of the chosen requests together, each once */
export const providersOf = (chosen: OpenRequest[]): string[] => [
  ...new Map(chosen.flatMap(r => r.providers.map(p => [p.key, p.name] as const))).values(),
]
/** The volume or weight of the chosen requests, to start from; empty when one of them does not say it */
export function sumOf(chosen: RequestFacts[], code: string): string {
  const sizes = chosen.map(r => (code === 'CBM' ? r.m3 : r.kg))
  if (!sizes.length || sizes.some(x => !x)) return ''
  return String(Math.round(sizes.reduce<number>((sum, x) => sum + (x ?? 0), 0) * 1000) / 1000)
}
/** The quantity of each equipment by its code; empty: none of it */
export type Quantities = Record<string, string>
export const usedOf = (q: Quantities, list: { code: string }[]) =>
  list.flatMap(e => (Number(q[e.code]) > 0 ? [{ code: e.code, qty: q[e.code] }] : []))
/** (2/CNDYGP-20ST, 1/CNDYGP-40HC): the equipment as it stands behind the number of a shipment */
export const written = (used: { code: string; qty: string | number }[]) =>
  used.length
    ? `(${used.map(u => `${u.code === 'CBM' || u.code === 'KGM' ? Number(u.qty).toFixed(2) : Number(u.qty)}/${u.code}`).join(', ')})`
    : ''
