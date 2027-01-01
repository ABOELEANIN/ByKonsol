// The vehicles of Master Data (md.vhc, docs/adr/0124). A vehicle is its variant code: class (2 letters), family (2) and vehicle
// (2), then the cab, size or axles, such as PUEGDB-SC42 or TRGCDV-AX03. Names and figures come from the database
// (public.fn_vehicles); only the form of the code stands here.
export type Variant = {
  /** the last four signs of the variant code */
  end: string
  name: string
  drive?: string
  /** estimated payload; missing when nobody confirmed one */
  kg?: number
  /** cargo space in cm: length, width, and the height when it has a roof or sides */
  size?: [number, number, number | null]
}
type Named = { code: string; name: string }
export type Vehicles = {
  /** modes: the modes of transport whose equipment it can be; none for a tractor unit */
  classes: (Named & { modes: string[] })[]
  families: Named[]
  /** code: six letters; find: the names in every language, in small letters */
  vehicles: (Named & { use: string | null; find: string; variants: Variant[] })[]
}
export type Vehicle = Vehicles['vehicles'][number]

const CODE = /^((?:PU|VN|RT|TR)[A-Z]{4})-([A-Z0-9]{4})$/
export const isVehicle = (code: string | null | undefined) => CODE.test(code ?? '')
/** The modes of transport whose equipment a vehicle can be; the same as ops.freight_type in the database */
export const takesVehicles = (mot: string | null | undefined) => ['DOM', 'FTL', 'GRP', 'FEX', 'DEX'].includes(mot ?? '')
/** Parcels travel in vans only */
export const fitsMode = (code: string, mot: string) =>
  isVehicle(code) && takesVehicles(mot) && (code.startsWith('VN') || !['FEX', 'DEX'].includes(mot))

/** The vehicle and its variant behind a code; nothing while the list is not there */
export function vehicleOf(all: Vehicles | null, code: string) {
  const [, base, end] = CODE.exec(code) ?? []
  const vehicle = all?.vehicles.find(v => v.code === base)
  const variant = vehicle?.variants.find(v => v.end === end)
  return vehicle && variant ? { vehicle, variant } : null
}
/** The name of a vehicle by its base code, the first six letters */
export const baseName = (all: Vehicles | null, base: string) => all?.vehicles.find(v => v.code === base)?.name
/** What the cab, size or axles of a variant are called, with its drive: Single cab, 4×2 */
export const variantName = (v: Variant) => [v.name, v.drive].filter((n): n is string => !!n && n !== 'Unspecified')

/** The classes a mode of transport takes; without a mode every class that carries cargo */
export const classesFor = (all: Vehicles, mode?: string) =>
  all.classes.filter(c => (mode ? c.modes.includes(mode) : c.modes.length > 0))
/** The families of one class, or of all that fit */
export const familiesFor = (all: Vehicles, mode: string | undefined, group: string) =>
  all.families.filter(f => classesFor(all, mode).some(c => f.code.startsWith(c.code)) && f.code.startsWith(group))
/** The vehicles that fit, with every typed word in their code or in a name, in any language. `part` is a class or a family. */
export function vehiclesFor(all: Vehicles, mode: string | undefined, part: string, typed: string): Vehicle[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean)
  const classes = classesFor(all, mode).map(c => c.code)
  return all.vehicles.filter(v => {
    const said = `${v.code.toLowerCase()} ${v.variants.map(x => `${v.code}-${x.end}`.toLowerCase()).join(' ')} ${v.find}`
    return classes.includes(v.code.slice(0, 2)) && v.code.startsWith(part) && words.every(w => said.includes(w))
  })
}
/** The variant a vehicle starts with: the one that was typed or chosen before, three axles for a trailer, else the first */
export const firstVariant = (v: Vehicle, wanted: string) =>
  (v.variants.find(x => x.end === wanted) ?? v.variants.find(x => x.end === 'AX03') ?? v.variants[0]).end

/** The cargo space in metres: 13.6 × 2.45 × 2.7 m */
export const sizeSaid = (v: Variant) =>
  v.size
    ? `${v.size
        .filter(n => n != null)
        .map(n => n / 100)
        .join(' × ')} m`
    : null
