// What the satellite globe shows: shipments on the move, sites and ports, and what a click on one of them returns.

type W3Kind = 'VESSEL' | 'FLIGHT' | 'TRUCK'
export type W3Carrier = {
  key: string
  kind: W3Kind
  name: string
  lat: number
  lon: number
  heading: number | null
  state: string | null
  leg: string | null
  progress: number | null
  route: [number, number, number][] | null
  count: number
  color: string
  active: boolean
  flow?: string
  flowColor?: string
  /** vessel type text (container, bulk, tanker, ro-ro), speed in km/h for smooth motion between updates */
  vtype?: string | null
  speed?: number | null
  /** status halo colour, ETA text for the tag, priority for stacking (delayed first) */
  ring?: string
  eta?: string
  pri?: number
}
/** S sea port, A airport (IATA code), D dry port, W inland waterway port, M multimodal terminal (UN/LOCODE) */
export type W3Port = {
  kind: 'S' | 'A' | 'D' | 'W' | 'M' | 'B'
  code: string
  name: string
  lat: number
  lon: number
  rank?: number
  nb?: { code?: string; cc: string; name?: string }
}
export type W3Place = {
  key: string
  kind: string
  name: string
  lat: number
  lon: number
  count: number
  color: string
  active: boolean
  ring?: string
  pri?: number
}
/** A port of the chosen shipment and what it is for it: loading (POL), discharge (POD), filing (POF) */
export type W3ShipPort = {
  code: string
  name: string
  lat: number
  lon: number
  roles: ('POL' | 'POD' | 'POF')[]
}
export type W3Pick = { type: 'carrier' | 'place'; key: string }
