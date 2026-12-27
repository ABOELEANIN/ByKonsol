// The usual routes of a vendor or customer (docs/adr/0037): set beforehand, they fill THE MOVEMENT of a new shipment.
import { modesOf } from '@/shared/lib/loadTypes'

export type RouteSite = { id: string; name: string | null; kind: string | null; place: string | null }
export type UsualRoute = {
  id: string
  module: string
  mot: string
  origin: string | null
  pol: string | null
  /** Empty when the goods go straight to the port of discharge */
  pot: string | null
  pod: string | null
  pof: string | null
  destination: string | null
}
/** public.fn_party_routes */
export type UsualRoutes = {
  may: boolean
  /** Foreign or local, never both; empty when a country is not known */
  foreign?: boolean | null
  /** The kinds of shipment with this organization: FIN or LIN from a vendor, FOU or LOU to a customer */
  kinds: string[]
  own: RouteSite[]
  /** The facilities of the vendor or customer; each says for which kinds of shipment it can be chosen (docs/adr/0048) */
  party: (RouteSite & { kinds: string[] })[]
  routes: UsualRoute[]
}
export type RouteForm = Record<Exclude<keyof UsualRoute, 'id'>, string> & { id?: string }

export const KIND_NAME: Record<string, string> = {
  FIN: 'Foreign Inbound',
  LIN: 'Local Inbound',
  FOU: 'Foreign Outbound',
  LOU: 'Local Outbound',
}
export const isInbound = (kind: string) => kind === 'FIN' || kind === 'LIN'
/** Only shipments to and from abroad have ports */
export const hasPorts = (kind: string) => kind === 'FIN' || kind === 'FOU'

export const newRoute = (kind: string): RouteForm => ({
  ...{ module: kind, mot: '', origin: '', pol: '', pot: '', pod: '', pof: '', destination: '' },
})
export const formOf = (r: UsualRoute): RouteForm => ({
  ...{ id: r.id, module: r.module, mot: r.mot, origin: r.origin ?? '' },
  ...{ pol: r.pol ?? '', pot: r.pot ?? '', pod: r.pod ?? '', pof: r.pof ?? '', destination: r.destination ?? '' },
})

/** Another kind of shipment has other modes, other sides and maybe no ports: what no longer fits is emptied */
export const withKind = (f: RouteForm, kind: string): RouteForm => ({
  ...f,
  module: kind,
  mot: modesOf(kind).some(m => m.code === f.mot) ? f.mot : '',
  ...(hasPorts(kind) ? {} : { pol: '', pot: '', pod: '', pof: '' }),
  ...(isInbound(kind) === isInbound(f.module) ? {} : { origin: '', destination: '' }),
  // the facilities of the vendor or customer differ: at home and abroad they are in other countries
  ...(kind === f.module ? {} : { [isInbound(kind) ? 'origin' : 'destination']: '' }),
})

const sides = (kind: string, own: RouteSite[], party: RouteSite[]): [RouteSite[], RouteSite[]] =>
  isInbound(kind) ? [party, own] : [own, party]
/** Where the goods can leave, and where they can arrive */
export const sidesOf = (all: UsualRoutes, kind: string) =>
  sides(
    kind,
    all.own,
    all.party.filter(s => s.kinds.includes(kind)),
  )

export const siteText = (s: RouteSite) => [s.name || '—', s.place].filter(Boolean).join(' · ')
const nameOf = (sites: RouteSite[], id: string | null) => sites.find(s => s.id === id)?.name || '—'

/** The way of the goods in one line: facility, ports, facility */
export function wayOf(all: UsualRoutes, r: UsualRoute): string {
  const [from, to] = sides(r.module, all.own, all.party)
  const ports = hasPorts(r.module) ? [r.pol || '—', ...(r.pot ? [r.pot] : []), r.pod || '—'] : []
  return [nameOf(from, r.origin), ...ports, nameOf(to, r.destination)].join(' → ')
}
