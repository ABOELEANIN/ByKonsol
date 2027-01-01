// The vehicles of a shipment by their variant codes: My MAP draws each of them, and never another one.
import { isVehicle, kindOf } from '@/shared/lib/vehicles'
import type { Ship } from './mapLib'

/** More of them than this are not drawn */
const MOST = 8

/** One code for each vehicle: from the equipment behind the number of the shipment, (1/RTEGJM-DY42, 2/TRGCDV-AX03), else its truck */
export function vehiclesOf({ equipment, truck }: Pick<Ship, 'equipment' | 'truck'>): string[] {
  const all = [...(equipment || '').matchAll(/(\d+)\/([A-Z0-9-]+)/g)].flatMap(([, n, code]) =>
    isVehicle(code) && kindOf(code) === 'VEHICLE' ? Array<string>(Math.min(+n, MOST)).fill(code) : [],
  )
  return all.length ? all.slice(0, MOST) : truck ? [truck] : []
}

/** Shipments in the same truck: the one that names the most vehicles says what drives */
export const vehiclesAmong = (ships: Ship[]) =>
  ships.map(vehiclesOf).reduce<string[]>((most, v) => (v.length > most.length ? v : most), [])
