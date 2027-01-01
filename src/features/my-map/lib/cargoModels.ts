// My MAP close-up: which cargo model of the owner stands for a shipment (container, pallet, drums, ...)
// and how many of them fill a place. Sizes in metres.
import type { W3CargoItem } from './closeupScene'
import type { RealModel } from './realModels'
import { asPallets, containerOf, filesOf, PALLET_MODEL } from './palletLoads'
import type { Obj3D, StdMat, Three } from './three-types'

type Nature = 'COLD' | 'LIQUID' | 'BAGS' | 'METAL' | 'HEAVY' | 'MACHINE' | 'OTHER'
/** Room for a 40 or 20 foot container, the main deck and the belly of a plane, a loading floor, and a yard where all of them stand */
export type Room = 'C40' | 'C20' | 'DECK' | 'BELLY' | 'FLOOR' | 'YARD'

const BY_WORD: [RegExp, Nature][] = [
  [/\b(frozen|chilled|fresh|reefer|meat|poultry|fish|dairy|ice cream|vaccines?)\b/, 'COLD'],
  [/\b(excavators?|bulldozers?|cranes?|generators?|turbines?|transformers?|tractors?|oversized?)\b/, 'HEAVY'],
  [/\b(coils?|steel|iron|alumini?um|copper|rebar|billets?|pipes?|wire rod)\b/, 'METAL'],
  [/\b(oil|fuel|diesel|petrol|chemicals?|paints?|solvents?|acid|liquids?|resins?|juice)\b/, 'LIQUID'],
  [
    /\b(cement|sugar|flour|rice|wheat|grain|maize|corn|beans|seeds?|fertili[sz]ers?|granules|polymers?|coffee)\b/,
    'BAGS',
  ],
  [/\b(machines?|machinery|motors?|engines?|pumps?|compressors?|spare parts|equipment|electronics)\b/, 'MACHINE'],
]
/** The HS code says it in every language */
const BY_CODE: [RegExp, Nature][] = [
  [/^(0[2-478]|16)/, 'COLD'],
  [/^(8429|8430|8502|8701|8705)/, 'HEAVY'],
  [/^7[2-6]/, 'METAL'],
  [/^(15|22|27|28|29|32|34)/, 'LIQUID'],
  [/^(09|10|11|12|17|18|23|25|31|390|391[0-4])/, 'BAGS'],
  [/^(84|85|87|90)/, 'MACHINE'],
]

export function natureOf(c: Pick<W3CargoItem, 'goods' | 'hs'>): Nature {
  const words = (c.goods || '').toLowerCase()
  const code = (c.hs || '').replace(/\D/g, '')
  const known = BY_WORD.find(([r]) => r.test(words)) || BY_CODE.find(([r]) => r.test(code))
  return known?.[1] ?? 'OTHER'
}

const LOADS: Record<Exclude<Room, 'YARD'>, Partial<Record<Nature, string>> & { OTHER: string }> = {
  C40: { COLD: 'cargo-container-reefer', HEAVY: 'cargo-container-flat', OTHER: 'cargo-container-40' },
  C20: { LIQUID: 'cargo-container-tank', OTHER: 'cargo-container-20' },
  DECK: { OTHER: 'cargo-air-pallet' },
  BELLY: { OTHER: 'cargo-air-container' },
  FLOOR: {
    LIQUID: 'cargo-drums',
    BAGS: 'cargo-bags',
    METAL: 'cargo-steel-coil',
    HEAVY: 'cargo-crate',
    MACHINE: 'cargo-crate',
    OTHER: 'cargo-pallet',
  },
}
const IN_YARD: Record<string, Exclude<Room, 'YARD'>> = { SEA: 'C20', AIR: 'DECK' }

/** The model for a shipment in a room; null is somebody else's cargo. `box`: the type of its container */
export function loadName(room: Room, c: W3CargoItem | null, box?: string) {
  if (!c) return LOADS[room === 'YARD' ? 'FLOOR' : room].OTHER
  const container = room !== 'FLOOR' && containerOf(c, box)
  if (container) return container
  // LTL and GRP are pallets, whatever is on them
  if (asPallets(c)) return PALLET_MODEL
  if (c.mode === 'AIR') return 'cargo-air-pallet' // its weight is written on it
  return byNature(room === 'YARD' ? IN_YARD[c.mode || ''] || 'FLOOR' : room, c)
}
function byNature(room: Exclude<Room, 'YARD'>, c: W3CargoItem) {
  return LOADS[room][natureOf(c)] || LOADS[room].OTHER
}

/** Ships that carry boxes; the others show marks on their deck */
const SHIP_ROOMS: Record<string, Room> = {
  'ship-container-feeder': 'C40',
  'ship-container-large': 'C40',
  'ship-reefer': 'C40',
  'ship-general-cargo': 'C20',
  'ship-river-barge': 'C20',
}
/** Tanks, tubs, car carriers and tractors: nothing is put on them */
const CLOSED = /^truck-(tr(lb|cg|db|vc)|rt(tk|bk)|tu)/
/** The rooms a model has for cargo */
export function roomsOf(model: string): Room[] {
  if (model.startsWith('place-')) return ['YARD']
  if (model.startsWith('plane-')) return ['DECK', 'BELLY']
  if (model.startsWith('ship-')) return SHIP_ROOMS[model] ? [SHIP_ROOMS[model]] : []
  if (CLOSED.test(model)) return []
  if (model.startsWith('truck-trci')) return [/sa|tk|tw/.test(model.slice(10)) ? 'C20' : 'C40']
  return ['FLOOR']
}

/** Every cargo model a close-up needs, for the shipments and for other people's cargo */
export function loadNames(model: string, cargo: W3CargoItem[]) {
  const names = roomsOf(model).flatMap(room => [
    loadName(room, null),
    ...cargo.flatMap(c => (c.boxes?.length ? c.boxes : [undefined]).map(box => loadName(room, c, box))),
  ])
  return [...new Set(names.flatMap(filesOf))]
}

type Fit = { count: number[]; scale: number; turned: boolean; size: number[] }
/** How a load fills its place: as many as go in, a little smaller when one is too wide. `alone`: only one; `most`: how much larger it may be. */
export function fitInto(load: number[], box: number[], alone = false, most = 1): Fit {
  const turned = load[2] > load[0] * 1.5 && box[0] > box[2] * 1.5
  const room = turned ? [box[2], box[1], box[0]] : box
  const scale = Math.min(most, ...room.map((r, i) => (r * (most > 1 ? 1 : 1.12)) / load[i]))
  const one = load.map(x => x * scale)
  const count = room.map((r, i) => (alone ? 1 : Math.max(1, Math.floor(r / one[i] + 0.15))))
  const size = one.map((x, i) => x * count[i])
  return { count, scale, turned, size: turned ? [size[2], size[1], size[0]] : size }
}

/** The colours of one shipment on one model: its `paint` takes the colour, the rest is only a copy that can be dimmed */
export type Skin = { ref: string | null; load: string; color: string; mats: Map<unknown, StdMat>; paint?: StdMat }

/** A shipment shines a little, so its colour is known in the shade too */
const GLOW = 0.18

export function skinOf(skins: Skin[], load: RealModel, ref: string | null, color: string) {
  const known = skins.find(s => s.ref === ref && s.load === load.name && s.color === color)
  if (known) return known
  const skin: Skin = { ref, load: load.name, color, mats: new Map() }
  load.scene.traverse(o => {
    const mat = (o as Obj3D & { material?: StdMat }).material
    if (!mat || skin.mats.has(mat)) return
    const own = mat.clone()
    skin.mats.set(mat, own)
    if (!mat.name.startsWith('paint')) return
    if (mat.name === 'paint') skin.paint = own
    own.color.set(color)
    if (ref) own.emissive.set(color)
    own.emissiveIntensity = GLOW
  })
  skins.push(skin)
  return skin
}

/** The loads of one place, side by side and on each other */
export function stackOf(T: Three, load: RealModel, fit: Fit, skin: Skin) {
  const all = new T.Group()
  const [nx, ny, nz] = fit.count
  const [w, h, l] = load.size.map(x => x * fit.scale)
  for (let i = 0; i < nx * ny * nz; i++) {
    const one = load.scene.clone()
    one.traverse(o => {
      const mesh = o as Obj3D & { material?: StdMat }
      if (mesh.material) mesh.material = skin.mats.get(mesh.material) ?? mesh.material
    })
    one.scale.setScalar(fit.scale)
    const [x, y, z] = [i % nx, Math.floor(i / (nx * nz)), Math.floor(i / nx) % nz]
    one.position.set((x - (nx - 1) / 2) * w, y * h, (z - (nz - 1) / 2) * l)
    all.add(one)
  }
  if (fit.turned) all.rotation.y = Math.PI / 2
  return all
}
