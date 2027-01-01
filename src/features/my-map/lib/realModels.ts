// My MAP close-up: the real-looking models of the owner (public/models/v1, metres, front towards +z).
// Which model shows a carrier or place, and loading it once.
import { vehicleFile } from '@/shared/lib/vehiclePictures'
import { loadNames, natureOf } from './cargoModels'
import type { W3CargoItem, W3CloseUp } from './closeupScene'
import { inContainers, inTrailer } from './palletLoads'
import type { Obj3D, Three } from './three-types'

/** A loaded model: the picture itself, the places for cargo and the places for names, all in metres. */
export type RealModel = { name: string; scene: Obj3D; slots: number[][]; size: [number, number, number] }
export type ModelSource = (T: Three, names: string[]) => Promise<RealModel[] | null> | RealModel[]

const pick = (names: string[], seed: number) => names[seed % names.length]

const SHIPS: [RegExp, string[]][] = [
  [/lng|lpg|gas/, ['ship-tanker-gas']],
  [/tank|oil|chemical/, ['ship-tanker-oil']],
  [/ro-?ro|vehicle|car carrier|pctc/, ['ship-roro']],
  [/reefer|refrigerat/, ['ship-reefer']],
  [/barge|river|inland/, ['ship-river-barge']],
  [/container/, ['ship-container-feeder', 'ship-container-large']],
  [/bulk/, ['ship-bulk']],
  [/general|cargo ship|multi/, ['ship-general-cargo']],
]
const CARRIERS: Record<string, string[]> = {
  VESSEL: ['ship-container-feeder', 'ship-container-large'],
  FLIGHT: ['plane-freighter-twin', 'plane-freighter-large', 'plane-passenger-wide'],
  TRUCK: ['truck-trgccs', 'truck-trgcdv'],
}

const unitsIn = (cargo: W3CargoItem[]) => cargo.reduce((n, c) => n + Math.max(1, c.bulk ?? c.units), 0)

type Load = { only: string | null; pack?: string | null; units: number; alone: boolean }
/** The truck that fits what it carries; the first one that suits */
const TRUCKS: [string, (l: Load) => boolean][] = [
  ['truck-trcisb', l => l.alone && l.pack === 'CONTAINER'],
  ['truck-trhpld', l => l.alone && l.only === 'HEAVY'],
  ['truck-trtcrf', l => l.only === 'COLD'],
  ['truck-trlbft', l => l.only === 'LIQUID' && l.pack === 'BULK'],
  ['truck-trgcfb', l => l.only === 'METAL' && l.units <= 6],
  ['truck-vnsvcr', l => l.units === 1],
  ['truck-rtgcbx', l => l.units > 0 && l.units <= 4],
]
/** What all of them have in common */
const shared = <V>(all: V[]) => (new Set(all).size === 1 ? all[0] : null)

/** A vehicle whose type is known has its own model, or the nearest one, whatever it carries; DEXP is the van of the couriers */
const ownModel = (type: string) => vehicleFile(type === 'DEXP' ? 'vnsvcr' : type)

function truckFor({ cargo, seed = 0 }: W3CloseUp, vtype?: string | null) {
  const own = ownModel(vtype || '')
  if (own) return own
  if (cargo.some(inTrailer)) return 'truck-trgcdv' // the picture of a closed trailer everywhere in the app
  const load: Load = {
    only: shared(cargo.map(natureOf)),
    pack: shared(cargo.map(c => c.pack)),
    units: unitsIn(cargo),
    alone: cargo.length === 1,
  }
  return TRUCKS.find(([, suits]) => suits(load))?.[0] ?? pick(CARRIERS.TRUCK, seed)
}
/** The variant codes of the vehicles that drive together; most often there is one */
export const convoyOf = ({ vehicles, vtype }: W3CloseUp): string[] =>
  vehicles && vehicles.length > 1 ? vehicles : [vtype || vehicles?.[0] || '']
/** The model of each of them */
export const convoyModels = (spec: W3CloseUp) => convoyOf(spec).map(code => truckFor(spec, code))

/** Small planes only where everything fits */
function planeFor(cargo: W3CargoItem[], seed: number) {
  const units = unitsIn(cargo)
  const small = [units <= 10 && 'plane-freighter-narrow', units <= 5 && 'plane-turboprop'].filter(n => n !== false)
  return pick([...CARRIERS.FLIGHT, ...small], seed)
}
function carrierModel(spec: W3CloseUp) {
  const seed = spec.seed || 0
  if (spec.kind === 'FLIGHT') return planeFor(spec.cargo, seed)
  if (spec.kind !== 'VESSEL') return truckFor(spec, convoyOf(spec)[0])
  const type = (spec.vtype || '').toLowerCase()
  const ships = SHIPS.find(([words]) => words.test(type))?.[1] || CARRIERS.VESSEL
  // containers are best seen on the smaller ship, whatever type of ship the data says
  if (spec.cargo.some(inContainers) && !ships.includes('ship-reefer')) return CARRIERS.VESSEL[0]
  return pick(ships, seed)
}

/** Kind of the pin on the map (sea port, dry port, ...) */
const PINS: Record<string, string> = { D: 'place-dry-port', W: 'place-waterway', M: 'place-multimodal' }
/** Places known by a word in their name, within their kind */
const NAMED: [string, RegExp, string][] = [
  ['PORT', /oil|petrol|lng|gas/, 'place-oil-terminal'],
  ['PORT', /ro-?ro/, 'place-roro-terminal'],
  ['PORT', /bulk|grain|coal/, 'place-bulk-terminal'],
  ['PORT', /\bdry port/, 'place-dry-port'],
  ['AIRPORT', /cargo/, 'place-air-cargo'],
  ['CUSTOMS', /border|crossing/, 'place-border'],
  ['CUSTOMS', /inspection|x-?ray/, 'place-customs-inspection'],
  ['FACTORY', /zone/, 'place-free-zone'],
  ['FACTORY', /steel|cement|heavy|refinery|mill/, 'place-factory-heavy'],
  ['OFFICE', /head|\bhq\b|tower/, 'place-office'],
  ['WAREHOUSE', /cold|frozen|chill/, 'place-warehouse-cold'],
  ['WAREHOUSE', /bonded/, 'place-warehouse-bonded'],
  ['WAREHOUSE', /shop|store\b|market/, 'place-shop'],
  ['WAREHOUSE', /construction|building site/, 'place-construction'],
]
const PLACES: Record<string, string> = {
  PORT: 'place-sea-port',
  AIRPORT: 'place-airport',
  CUSTOMS: 'place-customs',
  FACTORY: 'place-factory',
  ZONE: 'place-free-zone',
  OFFICE: 'place-office-small',
  WAREHOUSE: 'place-warehouse',
}
/** What stands on the marked spots of a place */
const BESIDE: Record<string, string[]> = {
  'place-sea-port': ['equip-ship-to-shore-crane', 'ship-container-feeder', 'equip-yard-crane'],
  'place-airport': ['plane-freighter-twin'],
  'place-air-cargo': ['plane-freighter-twin', 'equip-aircraft-dollies'],
  'place-dry-port': ['equip-reach-stacker', 'train-locomotive', 'train-container-wagon'],
  'place-multimodal': ['equip-reach-stacker', 'train-locomotive', 'train-container-wagon'],
  'place-customs-inspection': ['truck-rtimct'],
  'place-waterway': ['ship-river-barge', 'equip-tugboat'],
  'place-oil-terminal': ['ship-tanker-oil'],
  'place-roro-terminal': ['ship-roro'],
  'place-bulk-terminal': ['ship-bulk'],
  'place-border': ['truck-rtimct', 'truck-trgccs'],
  'place-customs': ['truck-rtimct', 'truck-trgccs'],
  'place-warehouse': ['truck-trgccs', 'equip-forklift'],
  'place-warehouse-cold': ['truck-trtcrf', 'equip-forklift'],
}

function placeModel(spec: W3CloseUp) {
  const name = spec.name.toLowerCase()
  if (spec.sub?.startsWith('TWIN|')) return 'place-border'
  const named = NAMED.find(([kind, words]) => kind === spec.kind && words.test(name))
  return PINS[spec.pin || ''] || named?.[2] || PLACES[spec.kind] || PLACES.WAREHOUSE
}

/** The vehicle of a shipment that stands at a place, by its variant code; without a type it is a closed trailer */
export const standing = (code: string) => ownModel(code) || 'truck-trgcdv'

const ROUND = [
  'place-sea-port',
  'place-airport',
  'place-air-cargo',
  'place-dry-port',
  'place-multimodal',
  'place-border',
]
/** At a warehouse, factory or customs office: the vehicles of the shipments that are there, at most eight */
export const broughtBy = (main: string, cargo: W3CargoItem[]) =>
  ROUND.includes(main) ? [] : cargo.flatMap(c => c.came ?? []).slice(0, 8)
/** What stands beside a place: no other trucks where the ones of the shipments stand */
export const besideOf = (main: string, cargo: W3CargoItem[]) =>
  (BESIDE[main] || []).filter(n => !broughtBy(main, cargo).length || !n.startsWith('truck-'))

/** The model of a carrier or place first, then what stands beside it, then the cargo */
export function modelNames(spec: W3CloseUp): string[] {
  const { cargo } = spec
  if (spec.type !== 'place') {
    const main = carrierModel(spec)
    const all = spec.kind === 'TRUCK' ? convoyModels(spec) : [main]
    return [...new Set([...all, ...all.flatMap(n => loadNames(n, cargo))])]
  }
  const main = placeModel(spec)
  const crossing = cargo.flatMap(c => c.trucks ?? []).map(standing)
  const trucks = [...crossing, ...broughtBy(main, cargo).map(standing)]
  const loads = [main, ...crossing].flatMap(n => loadNames(n, cargo))
  return [...new Set([main, ...trucks, ...besideOf(main, cargo), ...loads])]
}

/** Loaded models stay for the next close-up; a model that did not come is asked again next time */
const loaded = new Map<string, RealModel>()

function ready(T: Three, name: string, scene: Obj3D): RealModel {
  scene.updateMatrixWorld(true)
  const slots: number[][] = []
  scene.traverse(o => {
    if (/^slot_\d+$/.test(o.name)) slots.push(o.getWorldPosition(new T.Vector3()).toArray())
    if (!(o instanceof T.Mesh)) return
    o.castShadow = o.receiveShadow = true
    o.userData.shared = true // the drawing of the next close-up uses it again
  })
  // the hull of a plane or a trailer is seen through, so the cargo shows; what the model carries itself makes room for it
  const carried = scene.getObjectByName('cargo')
  if (carried && slots.length) carried.visible = false
  scene.getObjectByName('shell')?.traverse(o => {
    if (!(o instanceof T.Mesh) || !slots.length) return
    const mat = (o.material as InstanceType<Three['MeshStandardMaterial']>).clone()
    Object.assign(mat, { transparent: true, opacity: 0.28, depthWrite: false })
    Object.assign(o, { material: mat, castShadow: false, renderOrder: 3 })
  })
  const size = new T.Box3().setFromObject(scene).getSize(new T.Vector3())
  return { name, scene, slots, size: [size.x, size.y, size.z] }
}

async function load(T: Three, names: string[]) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import(/* webpackChunkName: "three-models" */ 'three/examples/jsm/loaders/GLTFLoader.js'),
    import(/* webpackChunkName: "three-models" */ 'three/examples/jsm/libs/meshopt_decoder.module.js'),
  ])
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  await Promise.all(
    names
      .filter(n => !loaded.has(n))
      .map(async n => loaded.set(n, ready(T, n, (await loader.loadAsync(`/models/v1/${n}.glb`)).scene))),
  )
}

/** At once when they are here already; null when they did not come (the drawn models are shown then) */
export const realModels: ModelSource = (T, names) => {
  const have = () => names.map(n => loaded.get(n)).filter(m => m !== undefined)
  if (have().length === names.length) return have()
  const late = new Promise<null>(done => setTimeout(done, 20_000, null))
  return Promise.race([load(T, names).then(have), late]).catch(() => null)
}
