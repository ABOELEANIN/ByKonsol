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
const AT_HOME = [
  { code: 'TMN', label: 'Tomnya, very small truck (TMN)' },
  { code: 'DBB', label: 'Dababa, pickup (DBB)' },
  { code: 'JMB', label: 'Jumbo truck (JMB)' },
  { code: 'T45', label: 'Trailer 45 ft (T45)' },
]
/** The name of a truck at home (TMN, DBB, JMB, T45); empty for another code */
export const truckLabel = (code: string | null | undefined) => AT_HOME.find(t => t.code === code)?.label ?? ''
/** The trucks that occur, the smallest first */
export const trucksAmong = (codes: (string | null | undefined)[]) => AT_HOME.filter(t => codes.includes(t.code))
export const modesOf = (flow: string) => (flow === 'LIN' || flow === 'LOU' ? AT_HOME : ABROAD)

const find = (code: string | null | undefined) => LOAD_TYPES.find(t => t.code === code)

export const loadLabel = (code: string | null | undefined) => find(code)?.label ?? ''
export const loadRule = (code: string | null | undefined) => find(code)?.rule ?? ''
/** The name of its picture in the icon set */
export const loadIcon = (code: string | null | undefined) => find(code)?.icon
/** The load types for sea or land; none by air */
export const loadsOf = (mode: string) => LOAD_TYPES.filter(t => t.mode === mode)
/** The load types that occur, in the fixed order */
export const loadsAmong = (codes: (string | null | undefined)[]) => LOAD_TYPES.filter(t => codes.includes(t.code))
