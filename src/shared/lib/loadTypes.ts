// The load types: how much of a container or truck a shipment fills, and for how many shippers and consignees.
// The same codes stand in Master Data (md.mot) and on the first leg of a shipment (ops.leg.load_type).
type LoadIcon = `load-${'fcl' | 'lcl' | 'cns' | 'ftl' | 'ltl' | 'grp'}`
type LoadType = { code: string; mode: 'SEA' | 'LAND'; label: string; rule: string; icon: LoadIcon }

export const LOAD_TYPES: LoadType[] = [
  {
    code: 'FCL',
    mode: 'SEA',
    icon: 'load-fcl',
    label: 'Full container load (FCL)',
    rule: 'A full container for one shipper and one consignee.',
  },
  {
    code: 'LCL',
    mode: 'SEA',
    icon: 'load-lcl',
    label: 'Less than container load (LCL)',
    rule: 'A part of a full container that several shippers and several consignees share, import and export.',
  },
  {
    code: 'CNS',
    mode: 'SEA',
    icon: 'load-cns',
    label: 'Consolidation in a full container (CNS)',
    rule: 'A full container. Import: several shippers and one consignee. Export: one shipper and several consignees.',
  },
  {
    code: 'FTL',
    mode: 'LAND',
    icon: 'load-ftl',
    label: 'Full truck load (FTL)',
    rule: 'A full truck for one shipper and one consignee.',
  },
  {
    code: 'LTL',
    mode: 'LAND',
    icon: 'load-ltl',
    label: 'Less than truck load (LTL)',
    rule: 'A part of a full truck that several shippers and several consignees share, import and export.',
  },
  {
    code: 'GRP',
    mode: 'LAND',
    icon: 'load-grp',
    label: 'Consolidation in a full truck (GRP)',
    rule: 'A full truck. Import: several shippers and one consignee. Export: one shipper and several consignees.',
  },
]

/** The modes of transport that the reference of a shipment names; the same as ops.fn_flow_modes in the database */
const ABROAD = [
  { code: 'AFR', label: 'Air freight (AFR)' },
  { code: 'FEX', label: 'Express (FEX)' },
  ...LOAD_TYPES.map(({ code, label }) => ({ code, label })),
]
type ModeIcon = `mode-${'afr' | 'fex' | 'dex'}`
/** The modes without a load type or a truck of their own */
export const OTHER_MODES: { code: string; label: string; icon: ModeIcon }[] = [
  { code: 'AFR', label: 'Air freight (AFR)', icon: 'mode-afr' },
  { code: 'FEX', label: 'Express (FEX)', icon: 'mode-fex' },
  { code: 'DEX', label: 'Domestic Express (DEX)', icon: 'mode-dex' },
]
type Truck = { code: string; label: string; icon: `truck-${'tmn' | 'dbb' | 'jmb' | 't45'}` }
export const TRUCKS: Truck[] = [
  { code: 'TMN', label: 'Tomnya, very small truck (TMN)', icon: 'truck-tmn' },
  { code: 'DBB', label: 'Dababa, pickup (DBB)', icon: 'truck-dbb' },
  { code: 'JMB', label: 'Jumbo truck (JMB)', icon: 'truck-jmb' },
  { code: 'T45', label: 'Trailer 45 ft (T45)', icon: 'truck-t45' },
]
/** What My MAP draws on the road for a shipment at home, the smallest first: the courier van of DEX and the trucks */
const VEHICLES = [{ code: 'DEX', label: 'Courier van (DEX)' }, ...TRUCKS]
/** The equipment a freight quote is asked for (ops.freight_type), where its code is not a truck above. JMC and TRC, a
 *  closed Jumbo and trailer, are for FTL. Steps of weight and volume have none. */
export const EQUIPMENT = {
  '20GP': 'load-fcl',
  '40GP': 'load-fcl',
  '40HC': 'load-fcl',
  '40FR': 'container-flat-rack',
  '40RF': 'container-reefer',
  JMC: 'truck-jmc',
  TRC: 'truck-t45',
} as const
/** How a shipment at home can travel; the same as ops.fn_flow_modes in the database. The trucks above are the equipment
 *  of DOM (docs/adr/0045). */
const HOME = [
  { code: 'DOM', label: 'Mainland truck (DOM)' },
  { code: 'DEX', label: 'Domestic Express (DEX)' },
]
/** The name of a vehicle at home (DEX, TMN, DBB, JMB, T45); empty for another code */
export const truckLabel = (code: string | null | undefined) => VEHICLES.find(t => t.code === code)?.label ?? ''
/** The vehicles that occur, the smallest first */
export const trucksAmong = (codes: (string | null | undefined)[]) => VEHICLES.filter(t => codes.includes(t.code))
export const modesOf = (flow: string) => (flow === 'LIN' || flow === 'LOU' ? HOME : ABROAD)

const find = (code: string | null | undefined) => LOAD_TYPES.find(t => t.code === code)

export const loadLabel = (code: string | null | undefined) => find(code)?.label ?? ''
export const loadRule = (code: string | null | undefined) => find(code)?.rule ?? ''
const PICTURES = new Map<string, LoadIcon | Truck['icon'] | ModeIcon | (typeof EQUIPMENT)[keyof typeof EQUIPMENT]>([
  ...Object.entries(EQUIPMENT),
  ['DOM', 'truck-jmb'],
  ...[...LOAD_TYPES, ...TRUCKS, ...OTHER_MODES].map(t => [t.code, t.icon] as const),
])
/** The picture of a mode of transport, a load type, a truck or a type of equipment in the icon set */
export const loadIcon = (code: string | null | undefined) => PICTURES.get(code ?? '')
/** The load types for sea or land; none by air */
export const loadsOf = (mode: string) => LOAD_TYPES.filter(t => t.mode === mode)
/** The load types that occur, in the fixed order */
export const loadsAmong = (codes: (string | null | undefined)[]) => LOAD_TYPES.filter(t => codes.includes(t.code))
