// The equipment of a shipment: its names, and what fits a flow and a load type. Apart from loadTypes.ts, which nearly every
// page loads.
import { EQUIPMENT, isHome, LOAD_TYPES, TRUCKS } from './loadTypes'

const CONTAINERS = Object.keys(EQUIPMENT)
/** Every type of equipment, then the units of what fills no container or truck: containers, CBM (LCL, LTL), KGM (by air and
 *  express), and the trucks from small to large */
export const EQUIPMENT_CODES = [...CONTAINERS, ...['CBM', 'KGM'], ...TRUCKS.map(t => t.code)]
const FULL_TRUCK = ['JMOP', 'JMCL', 'JMRF', 'TROP', 'TRCL', 'TRRF']
/** What each load type travels in between two countries; the same as ops.freight_type in the database */
const ABROAD_EQUIPMENT: Record<string, string[]> = {
  ...{ FCL: CONTAINERS, CNS: CONTAINERS, LCL: ['CBM'] },
  ...{ FTL: FULL_TRUCK, GRP: FULL_TRUCK, LTL: ['CBM'] },
}
/** The load types of a flow: at home only those of trucks. Without a flow all of them. */
export const loadsOf = (flow: string) => LOAD_TYPES.filter(t => !isHome(flow) || t.mode === 'LAND').map(t => t.code)
/** The equipment that fits a flow and a load type; KGM and the
 *  van of the couriers (PVAN) only without a load type, because air and express have none */
export function equipmentOf(flow: string, load: string) {
  const byTruck = !load || LOAD_TYPES.some(t => t.code === load && t.mode === 'LAND')
  const home = byTruck && (!flow || isHome(flow)) ? TRUCKS.filter(t => !t.van).map(t => t.code) : []
  const abroad = isHome(flow) ? [] : load ? (ABROAD_EQUIPMENT[load] ?? []) : Object.values(ABROAD_EQUIPMENT).flat()
  return [...home, ...abroad, ...(load ? [] : ['KGM', 'PVAN'])]
}
const EQUIPMENT_NAMES: Record<string, string> = {
  '20GP': '20 ft container',
  '40GP': '40 ft container',
  '40HC': '40 ft high cube container',
  '20OT': '20 ft open top container',
  '40OT': '40 ft open top container',
  '20RF': '20 ft reefer container',
  '40RF': '40 ft reefer container',
  '20FR': '20 ft flat rack',
  '40FR': '40 ft flat rack',
  '20TK': '20 ft tank container',
  TMOP: 'Tomnya, open',
  TMCL: 'Tomnya, closed',
  TMRF: 'Tomnya, refrigerated',
  DBOP: 'Dababa, open',
  DBCL: 'Dababa, closed',
  DBRF: 'Dababa, refrigerated',
  JMOP: 'Jumbo truck, open',
  JMCL: 'Jumbo truck, closed',
  JMRF: 'Jumbo truck, refrigerated',
  TROP: 'Trailer, open',
  TRCL: 'Trailer, closed',
  TRRF: 'Trailer, refrigerated',
  TRTN: 'Trailer, tanker',
  TRCR: 'Trailer, curtain',
  TRFB: 'Trailer, flatbed',
  TRLL: 'Trailer, low loader',
  TRRG: 'Trailer, rigid',
  TFCL: 'Trailer, container',
  PVAN: 'Pickup van',
  CBM: 'Cubic metre',
  KGM: 'Kilogram',
}
/** What a code such as 40HC means, as an interface text; empty for a step of weight or volume, which says it itself */
export const equipmentName = (code: string) => EQUIPMENT_NAMES[code] ?? ''
