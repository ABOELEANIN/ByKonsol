// My MAP close-up: the real-looking models of the owner (public/models/v1, metres, front towards +z).
// Which model shows a carrier or place, and loading it once.
import type { W3CloseUp } from './closeupScene'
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
  TRUCK: ['truck-curtain', 'truck-box', 'truck-reefer'],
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
  OFFICE: 'place-office-small',
  WAREHOUSE: 'place-warehouse',
}
/** What stands on the marked spots of a place */
const BESIDE: Record<string, string[]> = {
  'place-sea-port': ['equip-ship-to-shore-crane', 'ship-container-feeder', 'equip-yard-crane'],
  'place-airport': ['plane-freighter-twin'],
  'place-air-cargo': ['plane-freighter-twin'],
  'place-border': ['truck-container', 'truck-curtain'],
  'place-customs': ['truck-container', 'truck-box'],
  'place-warehouse': ['truck-curtain'],
}

function placeModel(spec: W3CloseUp) {
  const name = spec.name.toLowerCase()
  if (spec.sub?.startsWith('TWIN|')) return 'place-border'
  const named = NAMED.find(([kind, words]) => kind === spec.kind && words.test(name))
  return PINS[spec.pin || ''] || named?.[2] || PLACES[spec.kind] || PLACES.WAREHOUSE
}

/** The model of a carrier or place first, then what stands beside it */
export function modelNames(spec: W3CloseUp): string[] {
  if (spec.type === 'place') {
    const place = placeModel(spec)
    return [place, ...(BESIDE[place] || [])]
  }
  const type = (spec.vtype || '').toLowerCase()
  const ship = spec.kind === 'VESSEL' && SHIPS.find(([words]) => words.test(type))
  return [pick(ship ? ship[1] : CARRIERS[spec.kind] || CARRIERS.TRUCK, spec.seed || 0)]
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
  // the hull of a plane or a trailer is seen through, so the cargo shows
  scene.getObjectByName('shell')?.traverse(o => {
    if (!(o instanceof T.Mesh)) return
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
