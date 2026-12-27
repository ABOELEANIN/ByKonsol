// THE PLAN, step 2 of every process (docs/adr/0037): who arranges what by the Incoterm, and the route of the goods.

/** A facility of the vendor, the customer or the organization itself */
export type PlanSite = { id: string; name: string | null; kind: string | null; place: string | null }
/** The seller (S) or the buyer (B) arranges it; both codes stand where it is shared */
type Who = string | null
export type PlanTerms = {
  code: string
  name: string | null
  pre: Who
  main: Who
  on: Who
  export: Who
  import: Who
}
export type Route = {
  mot: string | null
  origin: string | null
  pol: string | null
  pod: string | null
  pof: string | null
  destination: string | null
}
/** public.fn_shipment_plan */
export type ShipmentPlan = Route & {
  module: string
  /** FIN and FOU have ports, LIN and LOU have none */
  abroad: boolean
  inbound: boolean
  may: boolean
  planned_at: string | null
  planned_by: string | null
  incoterm: PlanTerms | null
  from: string | null
  to: string | null
  origins: PlanSite[]
  destinations: PlanSite[]
  /** Routes saved for this vendor or customer, the best fit first */
  routes: (Route & { incoterm: string | null })[]
}

const KEYS = ['mot', 'origin', 'pol', 'pod', 'pof', 'destination'] as const
export type PlanForm = Record<(typeof KEYS)[number] | 'keep' | 'route', string>

/** What the boxes show at first: the plan, else the saved route of the vendor or customer that fits, else what is known already */
export function planForm(p: ShipmentPlan): PlanForm {
  const at = p.planned_at ? -1 : p.routes.findIndex(r => r.incoterm === (p.incoterm?.code ?? null))
  const from: Partial<Route> = p.routes[at] ?? {}
  const only = (sites: PlanSite[]) => (sites.length === 1 ? sites[0].id : '')
  const start = Object.fromEntries(KEYS.map(k => [k, p[k] || from[k] || ''])) as PlanForm
  return {
    ...start,
    origin: start.origin || only(p.origins),
    destination: start.destination || only(p.destinations),
    keep: '',
    route: at < 0 ? '' : String(at),
  }
}

/** The boxes that a saved route fills */
export const routeInto = (r: Route) => KEYS.map(k => [k, r[k] || ''] as const)

/** What is saved: a mainland shipment has no ports */
export const planSaved = ({ route: _, keep, ...f }: PlanForm, abroad: boolean) => ({
  ...f,
  ...(abroad ? {} : { pol: '', pod: '', pof: '' }),
  keep: !!keep,
})

const WHO: Record<string, string> = { S: 'SELLER', B: 'BUYER' }
export const whoOf = (who: Who) => WHO[who ?? ''] ?? ''
/** The organization buys what comes in, and sells what goes out */
export const isOwn = (who: Who, inbound: boolean) => who === (inbound ? 'B' : 'S')

/** The parts of the way, in the order the goods take them; customs only abroad */
export const partsOf = (t: PlanTerms, abroad: boolean): [string, Who][] => [
  ['TO THE MAIN CARRIER', t.pre],
  ...(abroad ? [['EXPORT CUSTOMS', t.export] as [string, Who]] : []),
  ['MAIN TRANSPORT', t.main],
  ...(abroad ? [['IMPORT CUSTOMS', t.import] as [string, Who]] : []),
  ['TO THE DESTINATION', t.on],
]

export const siteLabel = (s: PlanSite) => [s.name || '—', s.place].filter(Boolean).join(' · ')
export const siteName = (sites: PlanSite[], id: string | null) => {
  const found = sites.find(s => s.id === id)
  return found ? siteLabel(found) : ''
}
