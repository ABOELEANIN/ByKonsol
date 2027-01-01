// The vehicles of a shipment by their variant codes: My MAP draws each of them, and never another one.
import { isVehicle, kindOf } from '@/shared/lib/vehicles'
import type { Ship, Truck } from './mapLib'

/** More of them than this are not drawn */
const MOST = 8

/** One code for each vehicle: from the equipment behind the number of the shipment, (1/RTEGJM-DY42, 2/TRGCDV-AX03), else its truck */
export function vehiclesOf({ equipment, truck }: Pick<Ship, 'equipment' | 'truck'>): string[] {
  const all = [...(equipment || '').matchAll(/(\d+)\/([A-Z0-9-]+)/g)].flatMap(([, n, code]) =>
    isVehicle(code) && kindOf(code) === 'VEHICLE' ? Array<string>(Math.min(+n, MOST)).fill(code) : [],
  )
  return all.length ? all.slice(0, MOST) : truck ? [truck] : []
}

/** What the booking says about each of them, in the same order; only the code where it says nothing. Without a known type: the trucks of the booking. */
export function trucksOf(ship: Pick<Ship, 'equipment' | 'truck' | 'trucks'>): Truck[] {
  const [codes, left] = [vehiclesOf(ship), [...(ship.trucks ?? [])]]
  if (!codes.length) return left.slice(0, MOST)
  return codes.map(code => {
    const own = left.findIndex(t => t.code === code)
    const at = own < 0 ? left.findIndex(t => !t.code) : own
    return at < 0 ? { no: null, code } : { ...left.splice(at, 1)[0], code }
  })
}

/** Shipments in the same truck: the one that names the most vehicles says what drives */
export const vehiclesAmong = (ships: Ship[]): { ref: string; trucks: Truck[] } =>
  ships
    .map(s => ({ ref: s.reference, trucks: trucksOf(s) }))
    .reduce((most, v) => (v.trucks.length > most.trucks.length ? v : most), { ref: '', trucks: [] })
