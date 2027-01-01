// The load types: how much of a container or truck a shipment fills, and for how many shippers and consignees.
// The same codes stand in Master Data (md.mot) and on the first leg of a shipment (ops.leg.load_type).
// A mode, a load type and a truck are shown as CODE-NAME in capitals (owner, 27 December 2026).
import { vehicleName, type VehicleName } from './vehiclePictures'

type LoadIcon = `load-${'fcl' | 'lcl' | 'cns' | 'ftl' | 'ltl' | 'grp'}`
type LoadType = { code: string; mode: 'SEA' | 'LAND'; label: string; rule: string; icon: LoadIcon }

export const LOAD_TYPES: LoadType[] = [
  {
    code: 'FCL',
    mode: 'SEA',
    icon: 'load-fcl',
    label: 'FCL-FULL CONTAINER LOAD',
    rule: 'A full container for one shipper and one consignee.',
  },
  {
    code: 'LCL',
    mode: 'SEA',
    icon: 'load-lcl',
    label: 'LCL-LESS THAN CONTAINER LOAD',
    rule: 'A part of a full container that several shippers and several consignees share, import and export.',
  },
  {
    code: 'CNS',
    mode: 'SEA',
    icon: 'load-cns',
    label: 'CNS-CONSOLIDATION IN A FULL CONTAINER',
    rule: 'A full container. Import: several shippers and one consignee. Export: one shipper and several consignees.',
  },
  {
    code: 'FTL',
    mode: 'LAND',
    icon: 'load-ftl',
    label: 'FTL-FULL TRUCK LOAD',
    rule: 'A full truck for one shipper and one consignee.',
  },
  {
    code: 'LTL',
    mode: 'LAND',
    icon: 'load-ltl',
    label: 'LTL-LESS THAN TRUCK LOAD',
    rule: 'A part of a full truck that several shippers and several consignees share, import and export.',
  },
  {
    code: 'GRP',
    mode: 'LAND',
    icon: 'load-grp',
    label: 'GRP-CONSOLIDATION IN A FULL TRUCK',
    rule: 'A full truck. Import: several shippers and one consignee. Export: one shipper and several consignees.',
  },
]

/** The modes of transport that the reference of a shipment names; the same as ops.fn_flow_modes in the database */
const ABROAD = [
  { code: 'AFR', label: 'AFR-AIRFREIGHT' },
  { code: 'FEX', label: 'FEX-FOREIGN EXPRESS' },
  ...LOAD_TYPES.map(({ code, label }) => ({ code, label })),
]
type ModeIcon = `mode-${'afr' | 'fex' | 'dex'}`
/** The modes without a load type or a truck of their own */
export const OTHER_MODES: { code: string; label: string; icon: ModeIcon }[] = [
  { code: 'AFR', label: 'AFR-AIRFREIGHT', icon: 'mode-afr' },
  { code: 'FEX', label: 'FEX-FOREIGN EXPRESS', icon: 'mode-fex' },
  { code: 'DEX', label: 'DEX-DOMESTIC EXPRESS', icon: 'mode-dex' },
]
/** What My MAP draws on the road for a parcel at home */
const COURIER = { code: 'DEX', label: 'DEX-COURIER VAN' }
/** The equipment a freight quote is asked for (ops.freight_type), where its code is no vehicle (vehicles.ts).
 *  Steps of weight and volume have none. */
export const EQUIPMENT = {
  '20GP': 'container-20gp',
  '40GP': 'container-40gp',
  '40HC': 'container-40hc',
  '20OT': 'container-20ot',
  '40OT': 'container-40ot',
  '20RF': 'container-20rf',
  '40RF': 'container-40rf',
  '20FR': 'container-20fr',
  '40FR': 'container-40fr',
  '20TK': 'container-20tk',
} as const
/** How a shipment at home can travel; the same as ops.fn_flow_modes in the database. The vehicles are the equipment
 *  of DOM (docs/adr/0045, 0121). */
const HOME = [
  { code: 'DOM', label: 'DOM-MAINLAND TRUCK' },
  { code: 'DEX', label: 'DEX-DOMESTIC EXPRESS' },
]
/** The name of the van of a parcel at home; empty for another code. Vehicles have their names in Master Data. */
export const truckLabel = (code: string | null | undefined) => (code === COURIER.code ? COURIER.label : '')
const CLASSES = ['DEX', 'VN', 'PU', 'RT', 'TR']
const rank = (code: string) => CLASSES.findIndex(c => code.startsWith(c))
/** The vehicles that occur, each once, the smallest class first */
export const trucksAmong = (codes: (string | null | undefined)[]) =>
  [...new Set(codes)].filter((c): c is string => !!c && rank(c) >= 0).sort((a, b) => rank(a) - rank(b))
export const isHome = (flow: string) => flow === 'LIN' || flow === 'LOU'
export const modesOf = (flow: string) => (isHome(flow) ? HOME : ABROAD)

const find = (code: string | null | undefined) => LOAD_TYPES.find(t => t.code === code)

export const loadLabel = (code: string | null | undefined) => find(code)?.label ?? ''
export const loadRule = (code: string | null | undefined) => find(code)?.rule ?? ''
const PICTURES = new Map<string, LoadIcon | VehicleName | ModeIcon | (typeof EQUIPMENT)[keyof typeof EQUIPMENT]>([
  ...Object.entries(EQUIPMENT),
  ['DOM', 'truck-rtegjm'],
  ...[...LOAD_TYPES, ...OTHER_MODES].map(t => [t.code, t.icon] as const),
])
/** The picture of a mode of transport, a load type, a type of equipment or a vehicle (RTGCBX-DY42) in the icon set */
export const loadIcon = (code: string | null | undefined) => PICTURES.get(code ?? '') ?? vehicleName(code)
/** The codes in the equipment of a shipment: (2/20GP, 1/TRGCDV-AX03) */
export const equipmentCodes = (said: string | null | undefined) =>
  [...(said ?? '').matchAll(/\/([A-Z0-9-]+)/g)].map(m => m[1])

/** The load types that occur, in the fixed order */
export const loadsAmong = (codes: (string | null | undefined)[]) => LOAD_TYPES.filter(t => codes.includes(t.code))
