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
  /** Empty when the goods go straight to the port of discharge */
  pot: string | null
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

const KEYS = ['mot', 'origin', 'pol', 'pot', 'pod', 'pof', 'destination'] as const
export type PlanForm = Record<(typeof KEYS)[number] | 'keep' | 'route', string>

/** The saved route for this mode of transport: the one with the Incoterm of the shipment, else one for any Incoterm; -1 when there is none */
function routeAt(p: ShipmentPlan, mot: string): number {
  const at = (code: string | null) => p.routes.findIndex(r => r.mot === mot && r.incoterm === code)
  const exact = at(p.incoterm?.code ?? null)
  return exact < 0 ? at(null) : exact
}

/** The mode of transport is known, or every route that fits has the same one; else the person chooses it first */
function firstMode(p: ShipmentPlan): string {
  if (p.mot) return p.mot
  const fits = p.routes.filter(r => r.incoterm === null || r.incoterm === p.incoterm?.code)
  const modes = new Set(fits.map(r => r.mot))
  return modes.size === 1 ? (fits[0].mot ?? '') : ''
}

/** What the boxes show at first: the plan, else the saved route of the vendor or customer that fits, else what is known already */
export function planForm(p: ShipmentPlan): PlanForm {
  const at = p.planned_at ? -1 : routeAt(p, firstMode(p))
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

/** The boxes that a saved route fills; a facility that it leaves open stays as it is */
export const routeInto = (r: Route) =>
  KEYS.map(k => [k, r[k] || ''] as const).filter(([k, v]) => v || (k !== 'origin' && k !== 'destination'))

/** Another mode of transport takes its own saved route; without one, the ports of the route before it are emptied */
export function modeInto(p: ShipmentPlan, form: PlanForm, mot: string): (readonly [keyof PlanForm, string])[] {
  const at = routeAt(p, mot)
  if (at >= 0) return [...routeInto(p.routes[at]), ['route', String(at)]]
  const ports = ['pol', 'pot', 'pod', 'pof', 'route'] as const
  return [['mot', mot], ...(form.route ? ports.map(k => [k, ''] as const) : [])]
}

/** What is saved: a mainland shipment has no ports */
export const planSaved = ({ route: _, keep, ...f }: PlanForm, abroad: boolean) => ({
  ...f,
  ...(abroad ? {} : { pol: '', pot: '', pod: '', pof: '' }),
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
