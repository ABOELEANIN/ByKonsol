// What the filter panel of My MAP offers: the flow narrows the load types, the load type narrows the equipment (owner, 1 January 2027).
import type { Ship } from './mapLib'
import { EQUIPMENT_CODES, equipmentOf, loadsOf } from '@/shared/lib/equipment'
import { equipmentCodes, loadsAmong } from '@/shared/lib/loadTypes'

/** One line of a list, and whether a shipment on the map has it */
export type CodeChoice = { code: string; here: boolean }

const sorted = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter(v => !!v) as string[])].sort((a, b) => a.localeCompare(b))

/** The load types that fit the flow, and any other that one of its shipments has */
function loadChoices(ships: Ship[], flow: string): CodeChoice[] {
  const here = ships.map(s => s.load)
  return loadsAmong([...loadsOf(flow), ...here]).map(({ code }) => ({ code, here: here.includes(code) }))
}

/** The equipment that fits the flow and the load type, and any other that one of these shipments has; of the vehicles only those */
function equipmentChoices(ships: Ship[], flow: string, load: string): CodeChoice[] {
  const here = new Set(ships.flatMap(s => equipmentCodes(s.equipment)))
  const fits = new Set([...equipmentOf(flow, load), ...here])
  const others = [...here].filter(code => !EQUIPMENT_CODES.includes(code)).sort()
  return [...EQUIPMENT_CODES.filter(code => fits.has(code)), ...others].map(code => ({ code, here: here.has(code) }))
}

/** The choices of the filter panel */
export function choicesOf(ships: Ship[], flow = '', load = '') {
  const ports: Record<string, string> = {}
  for (const s of ships) {
    if (s.origin_code) ports[s.origin_code] = s.origin || s.origin_code
    if (s.dest_code) ports[s.dest_code] = s.dest || s.dest_code
    if (s.customs_code) ports[s.customs_code] = s.customs || s.customs_code
  }
  const ofFlow = ships.filter(s => !flow || s.module === flow)
  const ofLoad = ofFlow.filter(s => !load || s.load === load)
  return {
    mods: sorted(ships.map(s => s.module)),
    parts: sorted(ships.flatMap(s => [s.shipper, s.consignee])),
    loads: loadChoices(ofFlow, flow),
    equipment: equipmentChoices(ofLoad, flow, load),
    lsps: sorted(ships.map(s => s.lsp)),
    ports: Object.entries(ports).sort((a, b) => a[1].localeCompare(b[1])),
  }
}

const kept = (list: CodeChoice[], code: string) => (list.some(c => c.here && c.code === code) ? code : '')

/** After another flow or load type: what was chosen below it stays only when a shipment still has it */
export function keptChoices(ships: Ship[], flow: string, load: string, equipment: string) {
  const stays = kept(choicesOf(ships, flow).loads, load)
  return { load: stays, equipment: kept(choicesOf(ships, flow, stays).equipment, equipment) }
}
