// The equipment of a shipment: its names, and what fits a flow and a load type. Apart from loadTypes.ts, which nearly every
// page loads.
import { isHome, LOAD_TYPES } from './loadTypes'

/** The containers that are used most (docs/adr/0126); the other ones stand in Master Data */
const CONTAINERS = [
  ...['CNDYGP-20ST', 'CNDYGP-40ST', 'CNDYGP-40HC', 'CNOPOT-20ST', 'CNOPOT-40ST'],
  ...['CNCLRF-20ST', 'CNCLRF-40HC', 'CNFLFR-20ST', 'CNFLFR-40HC', 'CNTKLQ-2024'],
]
/** The containers, then the units of what fills no container or truck: CBM (OLCL, ILTL), KGM (by air and express). The
 *  vehicles and the unit load devices are not here: there are more than 2,000 of them (vehicles.ts). */
export const EQUIPMENT_CODES = [...CONTAINERS, 'CBM', 'KGM']
/** What each load type travels in between two countries; the same as ops.freight_type in the database */
const ABROAD_EQUIPMENT: Record<string, string[]> = {
  ...{ OFCL: CONTAINERS, OCNS: CONTAINERS, OLCL: ['CBM'] },
  ILTL: ['CBM'],
}
/** The load types of a flow: at home only those of trucks. Without a flow all of them. */
export const loadsOf = (flow: string) => LOAD_TYPES.filter(t => !isHome(flow) || t.mode === 'LAND').map(t => t.code)
/** The equipment that fits a flow and a load type, without the vehicles; KGM only without a load type, because air and express have none */
export function equipmentOf(flow: string, load: string) {
  const abroad = isHome(flow) ? [] : load ? (ABROAD_EQUIPMENT[load] ?? []) : Object.values(ABROAD_EQUIPMENT).flat()
  return [...abroad, ...(load ? [] : ['KGM'])]
}
const EQUIPMENT_NAMES: Record<string, string> = {
  CBM: 'Cubic metre',
  KGM: 'Kilogram',
}
/** What CBM and KGM mean, as an interface text; empty for a container, unit load device or vehicle, whose name is in Master Data */
export const equipmentName = (code: string) => EQUIPMENT_NAMES[code] ?? ''
