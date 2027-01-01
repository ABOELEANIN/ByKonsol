// The quote of a service provider for a tender (docs/adr/0040): one to three carriers, each with its departure, its days and all prices.
export type Carrier = { id: string; name: string }
export type FreightType = { code: string; basis: 'CONTAINER' | 'TRUCK' | 'M3' | 'KG' }
type Line = { type: string; item: string; amount: number; basis: FreightType['basis'] | null }
/** A row of public.quotations; type: the equipment type. A price of one cubic metre or one kilogram has no total. */
export type Offer = {
  carrier: string
  type: string | null
  total: number | null
  currency: string
  days: number
  free: number | null
  departs: string
  until: string
  lines: Line[]
}
type Service = { item: string; name: string; names: Record<string, string> | null; freight: boolean }
/** public.fn_my_tender */
export type MyTender = {
  id: string
  no: string
  from: string
  module: string
  mot: string
  incoterm: string | null
  /** Import or export: the free days count */
  abroad: boolean
  sent: string
  due: string
  hours: number
  open: boolean
  choice: 'LOGISTICS' | 'PROVIDER'
  ref: string | null
  answered: string | null
  late: boolean
  /** After the approval: whether it was this quote, and with which carrier */
  result: { approved: boolean; carrier: string | null } | null
  route: { point: string; place: string }[]
  goods: { name: string; qty: number; uom: string | null }[]
  cargo: Record<'kg' | 'm3' | 'packages' | 'containers' | 'size', string | number | null> | null
  services: Service[]
  types: FreightType[]
  carriers: Carrier[]
  offers: Offer[]
}

const TYPE: Record<string, string> = {
  '20GP': '20 ft container',
  '40GP': '40 ft container',
  '40HC': '40 ft high cube container',
  '20OT': '20 ft open top container',
  '40OT': '40 ft open top container',
  '20RF': '20 ft reefer container',
  '40RF': '40 ft reefer container',
  '20FR': '20 ft flat rack',
  '40FR': '40 ft flat rack',
  '20TK': '20 ft tank container',
  TMOP: 'Tomnya, open',
  TMCL: 'Tomnya, closed',
  TMRF: 'Tomnya, refrigerated',
  DBOP: 'Dababa, open',
  DBCL: 'Dababa, closed',
  DBRF: 'Dababa, refrigerated',
  JMOP: 'Jumbo truck, open',
  JMCL: 'Jumbo truck, closed',
  JMRF: 'Jumbo truck, refrigerated',
  TROP: 'Trailer, open',
  TRCL: 'Trailer, closed',
  TRRF: 'Trailer, refrigerated',
}
/** What a code such as 40HC means; nothing for a step of weight or volume, which says it itself */
export const typeName = (code: string) => TYPE[code] ?? ''
const PER = {
  CONTAINER: 'For one container',
  TRUCK: 'For one truck',
  M3: 'For one cubic metre',
  KG: 'For one kilogram',
} as const
export const perName = (basis: FreightType['basis']) => PER[basis]

/** What is typed: ref, currency, until, and for each of three carriers its own boxes, such as "0 days" */
export type QuoteForm = Record<string, string>
export const PLACES = [0, 1, 2]
export const key = (place: number, what: string) => `${place} ${what}`
export const priceKey = (item: string, type?: string) => ['price', item, type].filter(Boolean).join(':')

/** Every price that is asked: the freight for each equipment type, the other services once */
type Price = { service: Service; type?: FreightType }
export const pricesOf = (t: MyTender): Price[] =>
  t.services.flatMap((s): Price[] =>
    s.freight && t.types.length ? t.types.map(type => ({ service: s, type })) : [{ service: s }],
  )
const used = (f: QuoteForm) => PLACES.filter(n => f[key(n, 'carrier')])
const boxes = (t: MyTender) => [
  ...['departs', 'days', ...(t.abroad ? ['free'] : [])],
  ...pricesOf(t).map(p => priceKey(p.service.item, p.type?.code)),
]
/** The boxes that still have to be filled in: without them a quote is not sent */
export function missing(t: MyTender, f: QuoteForm): string[] {
  const offers = used(f)
  return [
    ...['ref', 'currency', 'until'],
    ...(offers.length ? offers : [0]).flatMap(n => ['carrier', ...boxes(t)].map(b => key(n, b))),
  ].filter(k => !f[k]?.trim())
}

/** What public.fn_tender_quote_submit takes */
export function quoteOf(t: MyTender, f: QuoteForm) {
  const price = (n: number, s: Service, type?: string) => f[key(n, priceKey(s.item, type))]?.trim() ?? ''
  return {
    ...{ ref: f.ref?.trim() ?? '', currency: f.currency ?? '', until: f.until ?? '' },
    offers: used(f).map(n => ({
      ...Object.fromEntries(['carrier', 'departs', 'days', 'free'].map(b => [b, f[key(n, b)]?.trim() ?? ''])),
      prices: Object.fromEntries(
        t.services.map(s => [
          s.item,
          s.freight && t.types.length
            ? Object.fromEntries(t.types.map(e => [e.code, price(n, s, e.code)]))
            : price(n, s),
        ]),
      ),
    })),
  }
}
