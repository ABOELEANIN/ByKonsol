// THE MOVEMENT, the first part of THE PLAN (docs/adr/0037, 0043): the route of the goods.

/** A facility of the vendor, the customer or the organization itself */
export type PlanSite = { id: string; name: string | null; kind: string | null; place: string | null }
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
  /** The truck of a DOMT shipment, as far as it is known */
  truck: string | null
  module: string
  /** FIN and FOU have ports, LIN and LOU have none */
  abroad: boolean
  inbound: boolean
  may: boolean
  planned_at: string | null
  planned_by: string | null
  from: string | null
  to: string | null
  origins: PlanSite[]
  destinations: PlanSite[]
  /** Routes saved for this vendor or customer, one for each mode of transport */
  routes: Route[]
}

const KEYS = ['mot', 'origin', 'pol', 'pot', 'pod', 'pof', 'destination'] as const
export type PlanForm = Record<(typeof KEYS)[number] | 'keep' | 'route', string>

/** The mode of transport is known, or there is a saved route for one mode only; else the person chooses it first */
const firstMode = (p: ShipmentPlan) => p.mot || (p.routes.length === 1 && p.routes[0].mot) || ''

/** What the boxes show at first: the plan, else the saved route of the vendor or customer that fits, else what is known already */
export function planForm(p: ShipmentPlan): PlanForm {
  const at = p.planned_at ? -1 : p.routes.findIndex(r => r.mot === firstMode(p))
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
  const at = p.routes.findIndex(r => r.mot === mot)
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

export const siteLabel = (s: PlanSite) => [s.name || '—', s.place].filter(Boolean).join(' · ')
export const siteName = (sites: PlanSite[], id: string | null) => {
  const found = sites.find(s => s.id === id)
  return found ? siteLabel(found) : ''
}
