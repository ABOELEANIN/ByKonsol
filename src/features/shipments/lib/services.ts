// THE SERVICE, the second part of THE PLAN (docs/adr/0038): the services of Goods & Services that each move of a shipment needs.

/** A move of the shipment: origin, port of loading, main transport, port of discharge, destination, or the whole shipment */
type Move = 'POR' | 'POL' | 'MAIN' | 'POD' | 'PDL' | 'ALL'
export type Service = {
  /** I: and its code in Goods & Services, or S: and its code in Master Data while the organization does not have it yet */
  key: string
  item: string | null
  name: string
  names: Record<string, string> | null
  move: string
  /** Who arranges it by the Incoterm; empty when that is agreed in the contract */
  who: 'OWN' | 'OTHER' | null
}
/** public.fn_shipment_services */
export type ShipmentServices = {
  may: boolean
  planned: boolean
  module: string
  inbound: boolean
  mot: string | null
  incoterm: string | null
  at: string | null
  by: string | null
  list: Service[]
  chosen: Service[]
}
/** The chosen services by their key; empty: not chosen */
export type ServiceForm = Record<string, string>

const MOVES: [Move, string][] = [
  ['POR', 'ORIGIN'],
  ['POL', 'PORT OF LOADING (POL)'],
  ['MAIN', 'MAIN TRANSPORT'],
  ['POD', 'PORT OF DISCHARGE (POD)'],
  ['PDL', 'DESTINATION'],
  ['ALL', 'THE WHOLE SHIPMENT'],
]

/** The services under their move, in the order of the journey; a move without one is left out */
export function byMove(services: Service[]): { move: string; label: string; services: Service[] }[] {
  const known = new Set<string>(MOVES.map(([m]) => m))
  const moveOf = (s: Service) => (known.has(s.move) ? s.move : 'ALL')
  return MOVES.map(([move, label]) => ({ move, label, services: services.filter(s => moveOf(s) === move) })).filter(
    m => m.services.length > 0,
  )
}

/** What can be ticked: the services that fit, and those chosen before that no longer do, after another mode of transport */
export function offered(s: ShipmentServices): Service[] {
  const fits = new Set(s.list.map(x => x.key))
  return [...s.list, ...s.chosen.filter(x => !fits.has(x.key))]
}

/** What is ticked at first: what was chosen, else what the organization arranges by the Incoterm */
export function serviceForm(s: ShipmentServices): ServiceForm {
  const start = s.at ? s.chosen : s.list.filter(x => x.who === 'OWN')
  return Object.fromEntries(start.map(x => [x.key, 'Y']))
}
export const servicesSaved = (f: ServiceForm): string[] => Object.keys(f).filter(k => f[k])

/** Who arranges a service, in words */
export function arranger(who: Service['who'], inbound: boolean): string {
  if (who === 'OWN') return 'Your organization arranges this'
  if (who === 'OTHER') return inbound ? 'The vendor arranges this' : 'The customer arranges this'
  return 'Agreed in the contract'
}
