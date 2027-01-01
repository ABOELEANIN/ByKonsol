// The vehicles, containers and ULDs in ICON LIBRARY and APP GRAPHICS SETTINGS: class, family and vehicle, each by its code and
// description, as they stand in Master Data (docs/adr/0125).
import { drawnUnits, feetOf, pictureFile, unitName, type UnitName } from '@/shared/lib/unitPictures'
import { drawnVehicles, vehicleName, type VehicleName } from '@/shared/lib/vehiclePictures'
import type { Vehicle, Vehicles } from '@/shared/lib/vehicles'
import type { Group } from './groups'

/** `description` is an interface text, `find` holds the variant codes and the names in every language */
export type LibraryVehicle = {
  code: string
  description: string
  name: VehicleName | UnitName
  drawn: boolean
  find: string
}

const isUnit = (code: string) => /^(CN|UL)/.test(code)
export const isContainerOrUld = (v: LibraryVehicle) => isUnit(v.code)

/** A container is shown once for each length that has its own picture: CNDYGP-45FT; the two of 40 ft go by their variant */
function unitCode(base: string, end: string, name: string) {
  if (!feetOf(`${base}-${end}`)) return base
  return `${base}-${name === 'container-40hc' ? end : end.slice(0, 2).concat('ft').toUpperCase()}`
}
/** The pictures of a vehicle, container or ULD: the code it is shown by and the name of each */
function picturesOf(v: Vehicle): { code: string; name: LibraryVehicle['name'] }[] {
  if (!isUnit(v.code)) return [{ code: v.code, name: vehicleName(v.code)! }]
  return v.variants.flatMap(({ end }) => {
    const name = unitName(`${v.code}-${end}`)
    return name ? [{ code: unitCode(v.code, end, name), name }] : []
  })
}

/** The code in the name of a picture: container-cndygp-45 is CNDYGP-45FT */
const codeIn = (name: string) =>
  name
    .slice(name.indexOf('-') + 1)
    .replace(/-\d+$/, feet => feet.concat('ft'))
    .toUpperCase()
/** The vehicles, containers and ULDs of Master Data; when there are none, the ones with a picture, by their code */
export function libraryVehicles(all: Vehicles | null): LibraryVehicle[] {
  if (!all?.vehicles.length) {
    const names = [...drawnVehicles(), ...drawnUnits()]
    return names.map(name => ({ name, code: codeIn(name), description: '', drawn: true, find: '' }))
  }
  const list = new Map<string, LibraryVehicle>()
  for (const v of all.vehicles) {
    const said = `${v.variants.map(x => `${v.code}-${x.end}`).join(' ')} ${v.find}`
    for (const { code, name } of picturesOf(v)) {
      const same = list.get(name)
      const find = same ? `${same.find} ${said}` : said
      list.set(name, { ...(same ?? { code, description: v.name, name, drawn: pictureFile(name) === name }), find })
    }
  }
  return [...list.values()]
}

/** RTGCBX-DRY BOX TRUCK, in the language of `t` */
export const vehicleTitle = (v: LibraryVehicle, t = (s: string) => s) =>
  [v.code, v.description && t(v.description).toLocaleUpperCase()].filter(Boolean).join('-')

/** Class, then family, then vehicle; `item` makes what the page shows of a vehicle */
export function vehicleGroups<T>(all: Vehicles | null, list: T[], of: (item: T) => LibraryVehicle): Group<T>[] {
  const inOrder = (letters: number, named: { code: string; name: string }[] = []) => {
    const there = [...new Set(list.map(i => of(i).code.slice(0, letters)))]
    const known = named.filter(n => there.some(c => c.startsWith(n.code))) // a family of ULDs has three letters
    return [...known, ...there.filter(c => !known.some(n => c.startsWith(n.code))).map(code => ({ code, name: '' }))]
  }
  const families = inOrder(4, all?.families)
  return inOrder(2, all?.classes).map(c => ({
    ...{ code: c.code, title: c.name },
    inner: families
      .filter(f => f.code.startsWith(c.code))
      .map(f => ({ code: f.code, title: f.name, items: list.filter(i => of(i).code.startsWith(f.code)) })),
  }))
}
