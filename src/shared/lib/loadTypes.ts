// The load types: how much of a container or truck a shipment fills, and for how many shippers and consignees.
// The same codes stand in Master Data (md.mot) and on the first leg of a shipment (ops.leg.load_type).
// A mode, a load type and a truck are shown as CODE-NAME in capitals (owner, 27 December 2026).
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
/** The types of truck by size, the trailers last; the same codes stand in ops.freight_type (docs/adr/0120). PVAN is the van of the
 *  couriers (FEX and DEX). The pictures of a truck have its code in their name: truck-tmop. */
const TYPES = [
  { code: 'PVAN', label: 'PVAN-PICKUP VAN', van: true },
  { code: 'TMOP', label: 'TMOP-TOMNYA, OPEN' },
  { code: 'TMCL', label: 'TMCL-TOMNYA, CLOSED' },
  { code: 'TMRF', label: 'TMRF-TOMNYA, REFRIGERATED' },
  { code: 'DBOP', label: 'DBOP-DABABA, OPEN' },
  { code: 'DBCL', label: 'DBCL-DABABA, CLOSED' },
  { code: 'DBRF', label: 'DBRF-DABABA, REFRIGERATED' },
  { code: 'JMOP', label: 'JMOP-JUMBO TRUCK, OPEN' },
  { code: 'JMCL', label: 'JMCL-JUMBO TRUCK, CLOSED' },
  { code: 'JMRF', label: 'JMRF-JUMBO TRUCK, REFRIGERATED' },
  { code: 'TROP', label: 'TROP-TRAILER, OPEN' },
  { code: 'TRCL', label: 'TRCL-TRAILER, CLOSED' },
  { code: 'TRRF', label: 'TRRF-TRAILER, REFRIGERATED' },
  { code: 'TRTN', label: 'TRTN-TRAILER, TANKER' },
  { code: 'TRCR', label: 'TRCR-TRAILER, CURTAIN' },
  { code: 'TRFB', label: 'TRFB-TRAILER, FLATBED' },
  { code: 'TRLL', label: 'TRLL-TRAILER, LOW LOADER' },
  { code: 'TRRG', label: 'TRRG-TRAILER, RIGID' },
  { code: 'TFCL', label: 'TFCL-TRAILER, CONTAINER' },
] as const
/** `van`: not a truck of DOM, FTL or GRP */
type Truck = { code: string; label: string; van?: boolean; icon: `truck-${Lowercase<(typeof TYPES)[number]['code']>}` }
export const TRUCKS: Truck[] = TYPES.map(t => ({ ...t, icon: `truck-${t.code.toLowerCase()}` as Truck['icon'] }))
/** What My MAP draws on the road for a shipment at home, the smallest first: the courier van of DEX and the trucks */
const VEHICLES = [{ code: 'DEX', label: 'DEX-COURIER VAN' }, ...TRUCKS]
/** The equipment a freight quote is asked for (ops.freight_type), where its code is not a truck above.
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
/** How a shipment at home can travel; the same as ops.fn_flow_modes in the database. The trucks above are the equipment
 *  of DOM (docs/adr/0045). */
const HOME = [
  { code: 'DOM', label: 'DOM-MAINLAND TRUCK' },
  { code: 'DEX', label: 'DEX-DOMESTIC EXPRESS' },
]
/** The name of a vehicle at home (DEX or a truck such as TMOP); empty for another code */
export const truckLabel = (code: string | null | undefined) => VEHICLES.find(t => t.code === code)?.label ?? ''
/** The vehicles that occur, the smallest first */
export const trucksAmong = (codes: (string | null | undefined)[]) => VEHICLES.filter(t => codes.includes(t.code))
export const isHome = (flow: string) => flow === 'LIN' || flow === 'LOU'
export const modesOf = (flow: string) => (isHome(flow) ? HOME : ABROAD)

const find = (code: string | null | undefined) => LOAD_TYPES.find(t => t.code === code)

export const loadLabel = (code: string | null | undefined) => find(code)?.label ?? ''
export const loadRule = (code: string | null | undefined) => find(code)?.rule ?? ''
const PICTURES = new Map<string, LoadIcon | Truck['icon'] | ModeIcon | (typeof EQUIPMENT)[keyof typeof EQUIPMENT]>([
  ...Object.entries(EQUIPMENT),
  ['DOM', 'truck-jmop'],
  ...[...LOAD_TYPES, ...TRUCKS, ...OTHER_MODES].map(t => [t.code, t.icon] as const),
])
/** The picture of a mode of transport, a load type, a truck or a type of equipment in the icon set */
export const loadIcon = (code: string | null | undefined) => PICTURES.get(code ?? '')
/** The codes in the equipment of a shipment: (2/20GP, 1/40HC) */
export const equipmentCodes = (said: string | null | undefined) =>
  [...(said ?? '').matchAll(/\/([A-Z0-9]+)/g)].map(m => m[1])

/** The load types that occur, in the fixed order */
export const loadsAmong = (codes: (string | null | undefined)[]) => LOAD_TYPES.filter(t => codes.includes(t.code))
