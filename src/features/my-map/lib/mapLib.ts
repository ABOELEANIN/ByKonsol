// My MAP shared types, labels and helpers (used by the page, the shipment card, the replay and the KPI panel).

import { MOT_LABEL, type Category } from '@/shared/lib/transport'
import { dayText, isDay, momentText } from '@/shared/lib/when'
import type { Port } from './portDays'
import { isUsed, type KeptStatus } from './statuses'

type Cx = {
  steps: string[]
  step: number
  docs: { code: string; state: 'OK' | 'MISSING' | 'PENDING' }[]
  hold: boolean
  duty_rate: number
  duty: number
  vat: number
  total: number
  currency: string
  paid: boolean
  sample?: boolean
}
/** A truck, container or ULD of a shipment: its number, variant code (empty text while nobody knows it), the weight of the cargo on it, and the driver of a truck */
export type Truck = {
  no: string | null
  code: string
  driver?: string | null
  phone?: string | null
  kg?: number | null
}

export type Ship = {
  id: string
  organization_id: string
  company: string | null
  acid: string | null
  /** The number of an export from Egypt, like ACID for an import */
  ucr?: string | null
  reference: string
  /** Its equipment as it stands under the number: (2/CNDYGP-20ST, 1/CNDYGP-40HC) */
  equipment?: string | null
  /** Each of its trucks as the booking has it */
  trucks?: Truck[] | null
  /** Each of its containers and ULDs, the same way */
  boxes?: Truck[] | null
  shipment_id?: string | null
  direction: 'IMPORT' | 'EXPORT' | 'LOCAL'
  module: string | null
  mode: 'SEA' | 'AIR' | 'LAND'
  /** its master category of transport: OFRT, AFRT, IRFT, DRFT or another code of md.mtc */
  category?: string | null
  /** every mode of transport of its journey: SEA, AIR, ROAD, RAIL, EXPRESS */
  mots?: string[] | null
  /** OFCL, OLCL or OCNS by sea, IFTL, ILTL or IGRP by land */
  load?: string | null
  /** the vehicle of a transport by road, by its variant code (TRGCDV-AX03), or DEXP, the courier van */
  truck?: string | null
  status: string
  /** an own status of the Portal Super Admin: it shows above the status of the app, which decides the place on the map */
  own?: { name: string; color?: string } | null
  status_at: string | null
  carrier_key: string | null
  carrier_kind: 'VESSEL' | 'FLIGHT' | 'TRUCK' | null
  carrier_name: string | null
  carrier_ident: string | null
  voyage: string | null
  bl_awb: string | null
  containers: string[] | null
  origin_code: string | null
  origin: string | null
  origin_country: string | null
  dest_code: string | null
  dest: string | null
  dest_country: string | null
  customs: string | null
  customs_code?: string | null
  place_code: string | null
  place: string | null
  place_kind: string | null
  /** at a cross-border site: the country, name and code of the other side */
  border?: { cc: string; name: string | null; code: string | null } | null
  lat: number | null
  lon: number | null
  shipper: string | null
  consignee: string | null
  goods: string | null
  hs_code: string | null
  packages: number | null
  gross_kg: number | null
  cbm: number | null
  incoterm: string | null
  value: number | null
  currency: string | null
  etd: string | null
  eta: string | null
  is_sample: boolean
  lsp?: string | null
  /** a real shipment: latitude and longitude of its two ports, null when a port is missing */
  ends?: (number | null)[] | null
  cx?: Cx | null
  /** an import: its days at the port of arrival; an OFCL export: at the port of loading */
  port?: Port | null
}
export type Carrier = {
  key: string
  kind: 'VESSEL' | 'FLIGHT' | 'TRUCK'
  name: string
  ident: string | null
  operator: string | null
  /** the type of a ship, or the variant code of a truck, or DEXP */
  vessel_type?: string | null
  lat: number
  lon: number
  heading: number | null
  speed_kmh: number | null
  altitude_m: number | null
  nav: string | null
  state: string | null
  leg: string | null
  progress: number | null
  from_code: string | null
  from: string | null
  to_code: string | null
  to: string | null
  eta: string | null
  position_at: string | null
  route: [number, number, number][] | null
  trail: [number, number][] | null
  is_sample: boolean
  /** the place comes from the ports and the dates, not from a position report */
  estimated?: boolean
}
export type MapData = {
  is_admin: boolean
  is_director?: boolean
  now: string
  shipments: Ship[]
  carriers: Carrier[]
  companies: { id: string; name: string }[] | null
  /** the master categories of transport, for the buttons; a map kept in the browser may not have them yet */
  categories?: Category[]
  /** the statuses as the Portal Super Admin set them */
  statuses?: KeptStatus[]
}

export const DIR_LABEL: Record<string, string> = { IMPORT: 'Import', EXPORT: 'Export', LOCAL: 'Local' }
/** On its way with a ship, plane or truck. A truck in transit that stands at a cross-border customs site is there, not on the road. */
export const isUnderway = (s: Ship) => s.status === 'IN_TRANSIT' && !(s.mode === 'LAND' && s.place_code)

/** How a shipment travels; a sample has no legs, so it says only by sea, air or land */
const motsOf = (s: Ship): string[] => (s.mots?.length ? s.mots : [s.mode === 'LAND' ? 'ROAD' : s.mode])
export const motText = (s: Ship) => motsOf(s).map(m => MOT_LABEL[m])
export const KIND_LABEL: Record<string, string> = { VESSEL: 'Vessel', FLIGHT: 'Flight', TRUCK: 'Truck' }
export const KIND_COLOR: Record<string, string> = { VESSEL: '#129AF1', FLIGHT: '#8844F5', TRUCK: '#F59E0B' }

/** One clear colour per state of a shipment: on time, delayed, at customs, delivered. */
type Cat = 'ONTIME' | 'DELAYED' | 'CUSTOMS' | 'DELIVERED'
export const CAT: Record<Cat, { label: string; color: string }> = {
  ONTIME: { label: 'On time', color: '#22C55E' },
  DELAYED: { label: 'Delayed', color: '#EF4444' },
  CUSTOMS: { label: 'At customs', color: '#F59E0B' },
  DELIVERED: { label: 'Delivered', color: '#818CF8' },
}
export const CAT_ORDER: Cat[] = ['DELAYED', 'CUSTOMS', 'ONTIME', 'DELIVERED']
const H = 3600e3
const BEFORE_ARRIVAL = ['BOOKED', 'LOADING', 'IN_TRANSIT', 'EXPORT_CUSTOMS']
const older = (time: string | null | undefined, hours: number, now: number) =>
  !!time && Date.parse(time) < now - hours * H

export function catOf(s: Ship, now: number): Cat {
  if (s.status === 'DELIVERED') return 'DELIVERED'
  if (s.cx?.hold) return 'DELAYED'
  if (BEFORE_ARRIVAL.includes(s.status) && older(s.eta, 1, now)) return 'DELAYED'
  if (s.status === 'AT_CUSTOMS') return older(s.status_at, 72, now) ? 'DELAYED' : 'CUSTOMS'
  return s.status === 'EXPORT_CUSTOMS' ? 'CUSTOMS' : 'ONTIME'
}
/** The most urgent state among several shipments (delayed beats customs beats on time beats delivered). */
export function worstCat(list: Ship[], now: number): Cat {
  let best = 3
  list.forEach(s => {
    const i = CAT_ORDER.indexOf(catOf(s, now))
    if (i < best) best = i
  })
  return list.length ? CAT_ORDER[best] : 'ONTIME'
}

export const DOC_LABEL: Record<string, string> = {
  CI: 'Commercial invoice',
  PL: 'Packing list',
  BL: 'Bill of lading',
  AWB: 'Air waybill',
  CO: 'Certificate of origin',
  ACID: 'ACID registration',
  INS: 'Insurance certificate',
  DEC: 'Customs declaration',
  REL: 'Release order',
  EXD: 'Export declaration',
  DN: 'Delivery note',
}
export const CX_STEP: Record<string, string> = {
  ACID: 'ACID',
  MANIFEST: 'Manifest',
  DECLARATION: 'Declaration',
  INSPECTION: 'Inspection',
  DUTIES: 'Duties paid',
  RELEASE: 'Release',
  BOOKING: 'Booking',
  EXPORT_DECLARATION: 'Export declaration',
  LOADED: 'Loaded',
  DISPATCH: 'Dispatch',
  DELIVERY: 'Delivery',
}
const NEXT_STEP: Record<string, string> = {
  BOOKED: 'Waiting for loading at origin',
  EXPORT_CUSTOMS: 'Export declaration and inspection',
  LOADING: 'Loading on the carrier',
  IN_TRANSIT: 'On the way to the destination',
  ARRIVED: 'Hand over to the consignee',
  AT_CUSTOMS: 'Customs inspection and duty payment',
  CLEARED: 'Arrange delivery to the site',
  DELIVERED: 'Close the shipment',
}
/** Where the direction changes what has to be done */
const NEXT_BY_DIRECTION: Record<string, string> = {
  'EXPORT BOOKED': 'Prepare the export documents',
  'IMPORT IN_TRANSIT': 'Prepare the customs declaration before arrival',
  'IMPORT ARRIVED': 'Submit the customs declaration',
}
/** What has to happen next for a shipment in this state. */
export function nextStep(s: Ship): string {
  if (s.cx?.hold) return 'Upload the missing documents to release the hold'
  return NEXT_BY_DIRECTION[`${s.direction} ${s.status}`] || NEXT_STEP[s.status] || ''
}
const stepsOf = (s: Ship) =>
  s.direction === 'IMPORT'
    ? ['LOADING', 'IN_TRANSIT', 'ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED']
    : s.direction === 'EXPORT'
      ? ['BOOKED', 'EXPORT_CUSTOMS', 'LOADING', 'IN_TRANSIT', 'ARRIVED', 'DELIVERED']
      : ['BOOKED', 'LOADING', 'IN_TRANSIT', 'DELIVERED']
/** The steps of its journey; a status that is switched off is none */
export const journeySteps = (s: Ship): string[] => stepsOf(s).filter(k => k === s.status || isUsed(k, s.direction))

/** Colours that tell one company from another in the director view. */
export const COMPANY_COLORS = [
  '#0EA5E9',
  '#F97316',
  '#8844F5',
  '#10B981',
  '#EC4899',
  '#EAB308',
  '#4754E8',
  '#14B8A6',
  '#EF4444',
  '#84CC16',
]

export const font = "'Poppins',sans-serif"
export const mono = "'JetBrains Mono','Roboto Mono',ui-monospace,monospace"
export const lang = () => (typeof document !== 'undefined' && document.documentElement.lang) || 'en'
export const fmtDate = (t?: string | number | null) =>
  !t
    ? '—'
    : isDay(t)
      ? dayText(t, lang(), { day: '2-digit', month: 'short' })
      : momentText(t, lang(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
/** The voyage of a ship, or the day a truck was loaded: a day of the calendar, the same everywhere */
export const tripOf = (s: Pick<Ship, 'mode' | 'voyage'>) =>
  s.mode === 'LAND' && /^\d{4}-\d\d-\d\d$/.test(s.voyage ?? '')
    ? dayText(s.voyage!, lang(), { day: '2-digit', month: 'short' })
    : s.voyage
export const fmtNum = (n?: number | null, d = 0) =>
  n == null ? '—' : Number(n).toLocaleString(lang(), { maximumFractionDigits: d })
/** "2 d 4 h", "5 h 10 min" or "12 min" */
export function fmtSpan(ms: number) {
  const m = Math.round(Math.abs(ms) / 60000),
    d = Math.floor(m / 1440),
    h = Math.floor((m % 1440) / 60),
    mm = m % 60
  return d ? `${d} d ${h} h` : h ? `${h} h ${mm} min` : `${mm} min`
}
