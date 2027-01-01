// The equipment of a shipment: its names, and what fits a flow and a load type. Apart from loadTypes.ts, which nearly every
// page loads.
import { EQUIPMENT, isHome, LOAD_TYPES } from './loadTypes'

const CONTAINERS = Object.keys(EQUIPMENT)
/** The containers, then the units of what fills no container or truck: CBM (LCL, LTL), KGM (by air and express). The vehicles
 *  are not here: there are more than 2,000 of them (vehicles.ts). */
export const EQUIPMENT_CODES = [...CONTAINERS, 'CBM', 'KGM']
/** What each load type travels in between two countries; the same as ops.freight_type in the database */
const ABROAD_EQUIPMENT: Record<string, string[]> = {
  ...{ FCL: CONTAINERS, CNS: CONTAINERS, LCL: ['CBM'] },
  LTL: ['CBM'],
}
/** The load types of a flow: at home only those of trucks. Without a flow all of them. */
export const loadsOf = (flow: string) => LOAD_TYPES.filter(t => !isHome(flow) || t.mode === 'LAND').map(t => t.code)
/** The equipment that fits a flow and a load type, without the vehicles; KGM only without a load type, because air and express have none */
export function equipmentOf(flow: string, load: string) {
  const abroad = isHome(flow) ? [] : load ? (ABROAD_EQUIPMENT[load] ?? []) : Object.values(ABROAD_EQUIPMENT).flat()
  return [...abroad, ...(load ? [] : ['KGM'])]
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
  CBM: 'Cubic metre',
  KGM: 'Kilogram',
}
/** What a code such as 40HC means, as an interface text; empty for a step of weight or volume, which says it itself */
export const equipmentName = (code: string) => EQUIPMENT_NAMES[code] ?? ''
