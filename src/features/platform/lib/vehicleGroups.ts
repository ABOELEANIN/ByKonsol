// The vehicles in ICON LIBRARY and APP GRAPHICS SETTINGS: class, family and vehicle, each by its code and description, as they
// stand in Master Data (docs/adr/0125).
import { drawnVehicles, vehicleName, type VehicleName } from '@/shared/lib/vehiclePictures'
import type { Vehicles } from '@/shared/lib/vehicles'
import type { Group } from './groups'

/** `description` is an interface text, `find` holds the variant codes and the names in every language */
export type LibraryVehicle = {
  code: string
  description: string
  name: VehicleName
  drawn: boolean
  find: string
}

const DRAWN = new Set<string>(drawnVehicles())

/** The vehicles of Master Data; when there are none, the ones with a picture, by their code */
export function libraryVehicles(all: Vehicles | null): LibraryVehicle[] {
  if (!all?.vehicles.length) {
    const codes = drawnVehicles().map(name => ({ name, code: name.slice(6).toUpperCase() }))
    return codes.map(v => ({ ...v, description: '', drawn: true, find: '' }))
  }
  return all.vehicles.map(v => {
    const name = vehicleName(v.code)!
    const variants = v.variants.map(x => `${v.code}-${x.end}`).join(' ')
    return { code: v.code, description: v.name, name, drawn: DRAWN.has(name), find: `${variants} ${v.find}` }
  })
}

/** RTGCBX-DRY BOX TRUCK, in the language of `t` */
export const vehicleTitle = (v: LibraryVehicle, t = (s: string) => s) =>
  [v.code, v.description && t(v.description).toLocaleUpperCase()].filter(Boolean).join('-')

/** Class, then family, then vehicle; `item` makes what the page shows of a vehicle */
export function vehicleGroups<T>(all: Vehicles | null, list: T[], of: (item: T) => LibraryVehicle): Group<T>[] {
  const within = (letters: number) => [...new Set(list.map(i => of(i).code.slice(0, letters)))]
  const inOrder = (letters: number, named: { code: string; name: string }[] = []) => {
    const there = within(letters)
    const known = named.filter(n => there.includes(n.code))
    return [...known, ...there.filter(c => !known.some(n => n.code === c)).map(code => ({ code, name: '' }))]
  }
  const families = inOrder(4, all?.families)
  return inOrder(2, all?.classes).map(c => ({
    ...{ code: c.code, title: c.name },
    inner: families
      .filter(f => f.code.startsWith(c.code))
      .map(f => ({ code: f.code, title: f.name, items: list.filter(i => of(i).code.startsWith(f.code)) })),
  }))
}
