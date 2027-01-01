// My MAP close-up: how each load type is shown (owner, 29 December 2026). OFCL: its containers, each of its own type. OLCL
// is one pallet in a container and OCNS several. ILTL is one pallet and IGRP several, in a closed trailer on the road and
// without it at a port or site.
import { unitModel } from '@/shared/lib/unitModels'
import { feetOf, unitName } from '@/shared/lib/unitPictures'
import type { RealModel } from './realModels'
import type { Group, Obj3D, StdMat, Three } from './three-types'

export const PALLET_MODEL = 'cargo-pallet'
/** The containers and ULDs of Master Data; the model of 40 ft is not a high one */
const isBox = (code: string) => !!unitName(code)
const highOf = (code: string) => (/^CNDYGP-[24]0HC$/.test(code) ? 2.9 / 2.6 : 1)
/** One type for each container or ULD of a shipment, from the equipment behind its number: (2/CNDYGP-20ST, 1/CNDYGP-40HC) */
export const boxesOf = (equipment: string | null | undefined) =>
  [...(equipment || '').matchAll(/(\d+)\/([A-Z0-9-]+)/g)].flatMap(([, n, code]) =>
    isBox(code) ? Array<string>(Math.min(+n, 60)).fill(code) : [],
  )

type Loaded = { load?: string | null }
/** The see-through container of OLCL and OCNS, for a type of container */
const opened = (c: Loaded | null, box?: string) =>
  c?.load === 'OLCL' ? 'open-lcl' : c?.load === 'OCNS' ? (feetOf(box) >= 30 ? 'open-cns-40' : 'open-cns') : undefined
/** The container a shipment is in, when it is known: seen through for OLCL and OCNS, else as its type looks */
export const containerOf = (c: Loaded | null, box?: string) =>
  opened(c, box) ?? (c && box && isBox(box) ? box : undefined)
/** The owner's containers with clear walls */
const clearOf = (name: string) => (name === 'open-cns-40' ? 'container-clear-40hc' : 'container-clear-20')
/** The model files a container is made from */
export const filesOf = (name: string) =>
  name.startsWith('open-') ? [clearOf(name), PALLET_MODEL] : [isBox(name) ? unitModel(unitName(name)!) : name]
/** These take the room of two places in a yard */
export const isLong = (name: string | undefined) => feetOf(name) >= 30 || !!name?.endsWith('-40')
/** By sea in containers: they go on a ship for containers */
export const inContainers = (c: Loaded) => ['OFCL', 'OLCL', 'OCNS'].includes(c.load || '')
/** ILTL and IGRP travel in a closed trailer */
export const inTrailer = (c: Loaded) => ['ILTL', 'IGRP'].includes(c.load || '')
/** Nobody else's cargo is in the truck: ILTL and IGRP are seen as they are, and IFTL is a truck of its own */
export const ownTruck = (c: Loaded) => inTrailer(c) || c.load === 'IFTL'
/** Without a container only the pallets are seen */
export const asPallets = (c: Loaded | null) => !!c && (!!opened(c) || inTrailer(c))

/** A container of 20 feet, in metres */
const [W, H] = [2.44, 2.6]
/** Length of the see-through containers, and how many pallets stand in them one behind the other, on each side */
const OPEN: Record<string, { long: number; rows: number }> = {
  'open-lcl': { long: 6.06, rows: 0 },
  'open-cns': { long: 6.06, rows: 4 },
  'open-cns-40': { long: 12.2, rows: 8 },
}
const palletsIn = ({ long, rows }: { long: number; rows: number }) =>
  rows
    ? Array.from({ length: rows }, (_, i) => (i - (rows - 1) / 2) * (long / rows - 0.08)).flatMap(z => [
        [-0.56, z],
        [0.56, z],
      ])
    : [[0, 0]]
const FLOOR = 0.16

/** A pallet from simple shapes, for when the model did not come */
function drawnPallet(T: Three): RealModel {
  const scene = new T.Group()
  const part = (name: string, color: string, h: number, y: number) => {
    const mesh = new T.Mesh(new T.BoxGeometry(1.2, h, 1.2), new T.MeshStandardMaterial({ name, color, roughness: 0.8 }))
    mesh.position.y = y
    scene.add(mesh)
  }
  part('fixed', '#A57A4B', 0.16, 0.08)
  part('paint', '#FFFFFF', 1.44, 0.88)
  return { name: PALLET_MODEL, scene, slots: [], size: [1.2, 1.6, 1.2] }
}

/** Posts, rails and ribs of the container: middle and size of each */
function beams(L: number) {
  const all: number[][] = []
  const [x, z, thick] = [W / 2 - 0.08, L / 2 - 0.08, 0.16]
  for (const sx of [-x, x]) {
    for (const sz of [-z, z]) all.push([sx, H / 2, sz, thick, H, thick])
    for (const y of [0.08, H - 0.08]) all.push([sx, y, 0, thick, 0.16, L])
    for (let at = 1; at < L; at++) all.push([sx, H / 2, at - L / 2, 0.05, H, 0.05])
  }
  for (const sz of [-z, z]) for (const y of [0.08, H - 0.08]) all.push([0, y, sz, W, 0.16, thick])
  return all
}

/** A see-through container from simple shapes, for when the model did not come */
function drawnClear(T: Three, L: number): Group {
  const scene: Group = new T.Group()
  const box = (mat: StdMat, [x, y, z, w, h, l]: number[], solid = true) => {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, l), mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = solid
    mesh.receiveShadow = solid
    if (!solid) mesh.renderOrder = 3
    scene.add(mesh)
  }
  const frame = new T.MeshStandardMaterial({ name: 'paint', roughness: 0.5, metalness: 0.1 })
  const clear = new T.MeshStandardMaterial({
    ...{ name: 'paint-clear', transparent: true, opacity: 0.16, depthWrite: false, side: T.DoubleSide },
  })
  clear.userData.opacity = clear.opacity
  const wood = new T.MeshStandardMaterial({ name: 'fixed', color: '#8A6A45', roughness: 0.9 })
  beams(L).forEach(b => box(frame, b))
  box(wood, [0, FLOOR - 0.03, 0, W - 0.3, 0.06, L - 0.3])
  box(clear, [0, H - 0.02, 0, W, 0.02, L], false)
  for (const side of [-1, 1]) {
    box(clear, [side * (W / 2 - 0.02), H / 2, 0, 0.02, H, L], false)
    box(clear, [0, H / 2, side * (L / 2 - 0.02), W, H, 0.02], false)
  }
  return scene
}

/** The owner's see-through container: what stands behind its walls is drawn first, and they keep their own opacity when dimmed */
function realClear({ scene }: RealModel): Obj3D {
  const all: Obj3D = scene.clone()
  all.traverse(o => {
    const { material } = o as Obj3D & { material?: StdMat }
    if (material?.name !== 'paint-clear') return
    material.depthWrite = false
    material.userData.opacity = material.opacity
    Object.assign(o, { castShadow: false, renderOrder: 3 })
  })
  return all
}

/** A container that is seen through, with one or several pallets on its floor */
function container(T: Three, name: string, pallet: RealModel, clear?: RealModel): RealModel {
  const { long } = OPEN[name]
  const scene: Group = new T.Group()
  scene.add(clear ? realClear(clear) : drawnClear(T, long))
  // the pallets keep the colour of cardboard, so they stand out in a container of the shipment's colour
  const goods = pallet.scene.clone()
  goods.traverse(o => {
    const mesh = o as Obj3D & { material?: StdMat }
    if (mesh.material?.name !== 'paint') return
    mesh.material = mesh.material.clone()
    mesh.material.name = 'goods'
    mesh.material.color.set('#D6A462')
  })
  for (const [x, z] of palletsIn(OPEN[name])) {
    const one: Obj3D = goods.clone()
    one.position.set(x, FLOOR, z)
    scene.add(one)
  }
  return { name, scene, slots: [], size: clear?.size ?? [W, H, long] }
}

/** The owner's container or ULD, as high as this type is */
function typed(T: Three, name: string, model: RealModel): RealModel {
  const scene: Group = new T.Group()
  scene.add(model.scene.clone())
  scene.children[0].scale.set(1, highOf(name), 1)
  const [w, h, l] = model.size
  const feet = feetOf(name)
  // open doors stand out beyond its place
  return {
    name,
    scene,
    slots: [],
    size: feet ? [Math.min(w, 2.6), h * highOf(name), Math.min(l, feet * 0.305)] : [w, h, l],
  }
}

/** Adds the containers that the cargo of a close-up needs to its models */
export function addContainers(T: Three, loads: Record<string, RealModel>, cargo: (Loaded & { boxes?: string[] })[]) {
  const names = new Set(cargo.flatMap(c => [undefined, ...(c.boxes ?? [])].map(box => containerOf(c, box))))
  for (const name of names) {
    const [model, pallet] = name ? filesOf(name).map(file => loads[file] as RealModel | undefined) : []
    if (name?.startsWith('open-')) loads[name] = container(T, name, pallet ?? drawnPallet(T), model)
    else if (name && model) loads[name] = typed(T, name, model)
  }
}
