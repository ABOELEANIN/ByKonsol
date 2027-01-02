// The load types: how much of a container or truck a shipment fills, and for how many shippers and consignees.
// The same codes stand in Master Data (md.mot) and on the first leg of a shipment (ops.leg.load_type).
// A mode, a load type and a truck are shown as CODE-NAME in capitals (owner, 27 December 2026).
import { unitName } from './unitPictures'
import { vehicleName, type VehicleName } from './vehiclePictures'

type LoadIcon = `load-${'fcl' | 'lcl' | 'cns' | 'ftl' | 'ltl' | 'grp'}`
type LoadType = { code: string; mode: 'SEA' | 'LAND'; label: string; rule: string; icon: LoadIcon }

export const LOAD_TYPES: LoadType[] = [
  {
    code: 'OFCL',
    mode: 'SEA',
    icon: 'load-fcl',
    label: 'OFCL-FULL CONTAINER LOAD',
    rule: 'A full container for one shipper and one consignee.',
  },
  {
    code: 'OLCL',
    mode: 'SEA',
    icon: 'load-lcl',
    label: 'OLCL-LESS THAN CONTAINER LOAD',
    rule: 'A part of a full container that several shippers and several consignees share, import and export.',
  },
  {
    code: 'OCNS',
    mode: 'SEA',
    icon: 'load-cns',
    label: 'OCNS-CONSOLIDATION IN A FULL CONTAINER',
    rule: 'A full container. Import: several shippers and one consignee. Export: one shipper and several consignees.',
  },
  {
    code: 'IFTL',
    mode: 'LAND',
    icon: 'load-ftl',
    label: 'IFTL-FULL TRUCK LOAD',
    rule: 'A full truck for one shipper and one consignee.',
  },
  {
    code: 'ILTL',
    mode: 'LAND',
    icon: 'load-ltl',
    label: 'ILTL-LESS THAN TRUCK LOAD',
    rule: 'A part of a full truck that several shippers and several consignees share, import and export.',
  },
  {
    code: 'IGRP',
    mode: 'LAND',
    icon: 'load-grp',
    label: 'IGRP-CONSOLIDATION IN A FULL TRUCK',
    rule: 'A full truck. Import: several shippers and one consignee. Export: one shipper and several consignees.',
  },
]

type ModeIcon = `mode-${'apax' | 'acao' | 'fex' | 'dex'}`
type Mode = { code: string; label: string; icon: ModeIcon }
/** The modes of transport that the reference of a shipment names; the same as ops.fn_flow_modes in the database */
const AIR: Mode[] = [
  { code: 'APAX', label: 'APAX-AIRFREIGHT ON PASSENGER AIRCRAFT', icon: 'mode-apax' },
  { code: 'ACAO', label: 'ACAO-AIRFREIGHT ON CARGO AIRCRAFT ONLY', icon: 'mode-acao' },
  { code: 'FEXP', label: 'FEXP-FOREIGN EXPRESS', icon: 'mode-fex' },
]
const named = ({ code, label }: { code: string; label: string }) => ({ code, label })
const loads = (mode: LoadType['mode']) => LOAD_TYPES.filter(t => t.mode === mode).map(named)
const ABROAD = [...loads('SEA'), ...AIR.map(named), ...loads('LAND')]
/** The modes without a load type or a truck of their own */
export const OTHER_MODES: Mode[] = [...AIR, { code: 'DEXP', label: 'DEXP-DOMESTIC EXPRESS', icon: 'mode-dex' }]
/** What My MAP draws on the road for a parcel at home */
const COURIER = { code: 'DEXP', label: 'DEXP-COURIER VAN' }
/** How a shipment at home can travel; the same as ops.fn_flow_modes in the database. The vehicles are the equipment
 *  of DOMT (docs/adr/0045, 0124). */
const HOME = [
  { code: 'DOMT', label: 'DOMT-MAINLAND TRUCK' },
  { code: 'DEXP', label: 'DEXP-DOMESTIC EXPRESS' },
]
/** The name of the van of a parcel at home; empty for another code. Vehicles have their names in Master Data. */
export const truckLabel = (code: string | null | undefined) => (code === COURIER.code ? COURIER.label : '')
const CLASSES = ['DEXP', 'VN', 'PU', 'RT', 'TR']
const rank = (code: string) => CLASSES.findIndex(c => code.startsWith(c))
/** The vehicles that occur, each once, the smallest class first */
export const trucksAmong = (codes: (string | null | undefined)[]) =>
  [...new Set(codes)].filter((c): c is string => !!c && rank(c) >= 0).sort((a, b) => rank(a) - rank(b))
export const isHome = (flow: string) => flow === 'LIN' || flow === 'LOU'
export const modesOf = (flow: string) => (isHome(flow) ? HOME : ABROAD)

const find = (code: string | null | undefined) => LOAD_TYPES.find(t => t.code === code)

export const loadLabel = (code: string | null | undefined) => find(code)?.label ?? ''
export const loadRule = (code: string | null | undefined) => find(code)?.rule ?? ''
const PICTURES = new Map<string, LoadIcon | VehicleName | ModeIcon>([
  ['DOMT', 'truck-rtegjm'],
  ...[...LOAD_TYPES, ...OTHER_MODES].map(t => [t.code, t.icon] as const),
])
/** The picture of a mode of transport, a load type, a vehicle (RTGCBX-DY42), a container (CNDYGP-40HC) or a ULD in the icon set */
export const loadIcon = (code: string | null | undefined) =>
  PICTURES.get(code ?? '') ?? vehicleName(code) ?? unitName(code)
/** The codes in the equipment of a shipment: (2/CNDYGP-20ST, 1/TRGCDV-AX03) */
export const equipmentCodes = (said: string | null | undefined) =>
  [...(said ?? '').matchAll(/\/([A-Z0-9-]+)/g)].map(m => m[1])

/** The load types that occur, in the fixed order */
export const loadsAmong = (codes: (string | null | undefined)[]) => LOAD_TYPES.filter(t => codes.includes(t.code))
