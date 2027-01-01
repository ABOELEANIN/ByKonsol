// My MAP close-up scenery: sea, sky, road, decals and cargo placement for CloseUpStage (closeup.ts).
import { rnd } from './world3d-geo'
import type { Camera, Geo, Group, LineSegments, Mesh, Obj3D, Scene, StdMat, Tex, Three, Vec3 } from './three-types'
import { fitInto, loadName, skinOf, stackOf, type Room, type Skin } from './cargoModels'
import type { RealModel } from './realModels'
import { asPallets, containerOf, isLong, ownTruck } from './palletLoads'
import type { Truck } from './mapLib'
import { cellsOf, roomOfCells, yardPlan } from './yard'
import type { VehicleLabel } from './vehicleLabels'
import { M, merge, part, type MK } from './world3d-models'

/** One shipment's cargo in the close-up: its colour, tag text and how many units (containers, ULDs, pallets) to draw. */
export type W3CargoItem = {
  ref: string
  color: string
  label: string
  units: number
  mode?: string
  goods?: string | null
  hs?: string | null
  pack?: 'CONTAINER' | 'BULK'
  /** FCL, LCL or CNS by sea, FTL, LTL or GRP by land */
  load?: string | null
  /** The type of each of its containers or ULDs: CNDYGP-20ST, ULCAKE-LDQA, ... */
  boxes?: string[]
  /** The number and weight of each of them, in the same order */
  marks?: { no: string | null; kg: string | null }[]
  /** The weight that is written on its first pallet or ULD, by air */
  written?: string
  /** At a cross-border customs site it stays inside its vehicles: their variant codes; empty text for one without a type */
  trucks?: string[]
  /** At another place: the vehicles that brought it, beside the cargo */
  came?: string[]
  /** What the booking says about each of its vehicles, in the same order */
  cars?: Truck[]
  /** Its vehicle is booked for it: nobody else's cargo is inside */
  alone?: boolean
  /** How much it is, where it is drawn as one unit */
  bulk?: number
}
/** What the close-up shows: one carrier or place and the cargo on it. Places use PORT, AIRPORT, CUSTOMS, FACTORY, OFFICE or WAREHOUSE. */
export type W3CloseUp = {
  type: 'carrier' | 'place'
  key: string
  kind: string
  name: string
  sub?: string
  state?: string | null
  cargo: W3CargoItem[]
  seed?: number
  /** Kind of the pin on the map: D dry port, W waterway, M multimodal */
  pin?: string
  /** ISO code of the country a place is in, for its flag */
  country?: string
  vtype?: string | null
  /** The variant codes of all vehicles that drive together, when there are several */
  vehicles?: string[]
  /** What the booking says about each of them, in the same order, and the shipment they belong to */
  cars?: Truck[]
  owner?: string
}

export type Stage = {
  spec: W3CloseUp
  scene: Scene
  cam: Camera
  root: Group
  carry: Group
  /** The places in the truck of each shipment that stands here with its truck */
  trucks: Record<string, Slot[]>
  yaw: number
  pitch: number
  dist: number
  minD: number
  maxD: number
  tgt: Vec3
  want: Vec3
  /** Where it looks when nothing is marked */
  start: Vec3
  auto: boolean
  ov: HTMLDivElement
  /** What each vehicle is, below it, */
  vehicles: VehicleLabel[]
  /** The vehicle, container or ULD that was clicked */
  chosen?: Chosen
  tags: { ref: string; el: HTMLDivElement; pos: Vec3; days: HTMLDivElement }[]
  /** `boards`: what is written on it */
  units: { ref: string; at?: number; mesh: Mesh; edge: LineSegments | null; boards: Obj3D | null }[]
  mats: Record<string, StdMat>
  /** Cargo models by name, and their colours for each shipment */
  loads: Record<string, RealModel>
  skins: Skin[]
  focus: string | null
  /** The camera went to the marked cargo */
  near: boolean
  home: number
  anim: ((t: number, dt: number) => void)[]
  out: number
}
/** A place for one unit of cargo. Real models give its measures (`sea`: when it is a container) and whether other cargo may stand there. */
/** One piece of a shipment: a vehicle, a container or a ULD, by its place among them */
export type Chosen = { ref: string; at?: number }

export type Slot = {
  p: number[]
  type: string
  box?: number[]
  sea?: number[]
  other?: boolean
  room?: Room
  wide?: boolean
  /** Which of several vehicles it is in */
  car?: number
  /** Where pieces stand on each other: which of the stacks it belongs to */
  stack?: number
}

/** With several vehicles: a place in each of them, then the next one, so that every vehicle has its part of the cargo */
export function inTurn(slots: Slot[]): Slot[] {
  const cars: Slot[][] = []
  slots.forEach(s => (cars[s.car ?? 0] ??= []).push(s))
  const all = cars.filter(Boolean)
  const most = Math.max(0, ...all.map(c => c.length))
  return Array.from({ length: most }, (_, i) => all.flatMap(c => c[i] ?? [])).flat()
}

/** How many of the places each shipment gets. When they do not all fit, the largest gives way: nobody on board is left out. */
export function shareSlots(units: number[], places: number) {
  const share = units.map(n => Math.min(places, Math.max(1, n)))
  let over = share.reduce((sum, n) => sum + n, 0) - places
  for (; over > 0; over--) {
    const most = share.indexOf(Math.max(...share))
    if (share[most] <= 1) break
    share[most]--
  }
  return share
}

/** A profile (x, y) pushed along z into a solid of length d centred on z = 0. */
function prism(T: Three, pts: [number, number][], d: number) {
  const s = new T.Shape()
  pts.forEach((p, i) => {
    if (i === 0) s.moveTo(p[0], p[1])
    else s.lineTo(p[0], p[1])
  })
  const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false })
  g.translate(0, 0, -d / 2)
  return g
}

/** How much of the free room is filled with other cargo */
const OTHERS: Record<string, number> = { FLIGHT: 0.55, TRUCK: 0.55, VESSEL: 0.7 }

/** In a yard, cargo that travels by sea is a container */
const kindOfUnit = (type: string, mode?: string) => (type === 'GPAL' && mode === 'SEA' ? 'GBOX' : type)

/** The measures of a real model's place for this cargo */
const boxOf = (slot: Slot, mode?: string) => (mode === 'SEA' && slot.sea ? slot.sea : slot.box)

/** The measures of the drawn containers, on a ship and in a yard */
const DRAWN: Record<string, number[]> = { BOX: [0.131, 0.106, 0.249], GBOX: [0.15, 0.13, 0.3] }

/** A unit of cargo with these measures, standing on its place */
function unitOf(T: Three, box: number[] | undefined) {
  if (!box) return null
  const [w, h, l] = box
  const g = new T.BoxGeometry(w, h, l)
  g.translate(0, h / 2, 0)
  g.userData = { own: true }
  return g
}

/** The type of a container or ULD, and which one of its shipment it is */
type Piece = { code?: string; at?: number }

/** What is written on a unit, at the sides and on top: the number of a container; the number and weight of a ULD; the weight of the shipment on its first unit without a number */
export function textOn(c: W3CargoItem, at: number | undefined, first: boolean): string[] | null {
  const mark = at == null ? undefined : c.marks?.[at]
  if (mark?.no) return [mark.no, (c.mode === 'AIR' && mark.kg) || mark.no]
  return c.written && first ? [c.written, c.written] : null
}

/** A body that gives and takes shadow */
function solid(T: Three, shape: Geo, mat: StdMat) {
  const mesh = new T.Mesh(shape, mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** The white edges of a unit that belongs to a shipment */
function edgeOf(T: Three, unit: Geo) {
  const edge: LineSegments = new T.LineSegments(
    new T.EdgesGeometry(unit),
    new T.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.9 }),
  )
  edge.userData.own = true
  return edge
}

/** What takes two places side by side: how far apart they may be, and the measures of the new place */
type Wide = { near: number[]; box: number[]; room?: Room }
/** 40 feet in a yard, the see-through container on a ship, and the pallet in a plane */
const WIDE: Record<string, Wide> = {
  YARD: { near: [6.5, 0.1], box: [12.4, 3, 2.44], room: 'YARD' },
  VESSEL: { near: [2.8, 0.1], box: [5, 5.3, 12.2], room: 'C40' },
  FLIGHT: { near: [3.2, 1], box: [3.8, 2.4, 4.3], room: 'DECK' },
}
function wideAt(kind: string, c: W3CargoItem, box?: string): Wide | null {
  if (kind === 'VESSEL') return asPallets(c) ? WIDE.VESSEL : null
  if (kind === 'FLIGHT') return WIDE.FLIGHT
  return isLong(containerOf(c, box)) ? WIDE.YARD : null
}

const beside = (a: Slot, b: Slot, near: number[]) =>
  b !== a &&
  b.room === a.room &&
  b.p[1] === a.p[1] &&
  Math.abs(b.p[0] - a.p[0]) <= near[0] &&
  Math.abs(b.p[2] - a.p[2]) <= near[1]

/** How a load stands on its place. On a ship a container is as large as it is, or larger where it has two places. */
function fitOf(load: RealModel, box: number[], slot: Slot, c: W3CargoItem | null, container: boolean) {
  const room = container && slot.room === 'C40' ? box.map((x, i) => Math.max(x, load.size[i])) : box
  return fitInto(load.size, room, container || c?.load === 'LTL' || !!slot.wide, slot.wide ? 2 : 1)
}

/** Two places side by side as one */
function takeTwo(free: Slot[], { near, box, room }: Wide): Slot | null {
  for (const [i, a] of free.entries()) {
    if (a.room !== room) continue
    const k = free.findIndex(b => beside(a, b, near))
    if (k < 0) continue
    const mid = a.p.map((x, n) => (x + free[k].p[n]) / 2)
    free.splice(Math.max(i, k), 1)
    free.splice(Math.min(i, k), 1)
    return { ...a, p: mid, box, sea: box, wide: true }
  }
  return null
}

/** The rest of the hold or yard is partly full with other cargo (ships already carry their own stacks) */
function withOthers(cargo: W3CargoItem[], first: Slot | undefined, kind: string) {
  if (first?.type === 'REAL' && !first.room) return false // only the shipments are marked on a tank
  // one pallet in a trailer is seen as one: nothing of others beside it
  if (kind === 'TRUCK' && cargo.some(c => c.alone || ownTruck(c))) return false
  return kind !== 'VESSEL' || !!first?.other
}

/** One unit of cargo on its place; `at`: which container or ULD of its shipment it is */
type Used = { slot: Slot; ref: string | null; box?: string; at?: number }

/** More cargo than the yard has places for: everything gets one, on top of each other where it has to */
function fullYard(cargo: W3CargoItem[], slots: Slot[], loads: Stage['loads']): Used[] | null {
  if (slots[0]?.room !== 'YARD') return null
  const all = cargo.flatMap(c =>
    Array.from({ length: Math.max(1, c.units) }, (_, at) => ({ c, at, box: c.boxes?.[at] })),
  )
  const places = all.reduce((sum, { c, box }) => sum + (isLong(containerOf(c, box)) ? 2 : 1), 0)
  if (places <= slots.length) return null
  const cells = all.map(({ c, box }) => {
    const { size } = (loads[loadName('YARD', c, box)] as RealModel | undefined) ?? { size: [0, 0, 6] }
    return cellsOf(Math.max(size[0], size[2]))
  })
  return yardPlan(
    cells,
    slots.map(s => s.p),
  ).map(({ p, stack, cells: n }, i) => {
    const room = roomOfCells(n)
    const { c, at, box } = all[i]
    return { slot: { ...slots[0], p, stack, box: room, sea: room }, ref: c.ref, box, at: box ? at : undefined }
  })
}

/** Which place each shipment gets, and where other cargo stands */
function loadOf(cargo: W3CargoItem[], slots: Slot[], kind: string): Used[] {
  const units: { ref: string; box?: string; at?: number; wide: Wide | null }[] = []
  const share = shareSlots(
    cargo.map(c => c.units),
    slots.length,
  )
  cargo.forEach((c, n) => {
    for (let i = 0; i < share[n]; i++) {
      // on a ship LCL and CNS are a short container, drawn twice as large so that the pallets are seen
      const box = kind === 'VESSEL' && asPallets(c) ? undefined : c.boxes?.[i]
      units.push({ ref: c.ref, box, at: c.boxes?.[i] ? i : undefined, wide: wideAt(kind, c, box) })
    }
  })
  const free = inTurn(slots)
  const used: Used[] = []
  units.forEach(({ ref, box, at, wide }, n) => {
    // as long as the others still have a place
    const slot = (wide && free.length > units.length - n && takeTwo(free, wide)) || free.shift()
    if (slot) used.push({ slot, ref, box, at })
  })
  if (withOthers(cargo, slots[0], kind)) {
    const r = rnd(units.length + 3)
    free.forEach(s => {
      if (r() < (OTHERS[kind] ?? 0.35)) used.push({ slot: s, ref: null })
    })
  }
  return used
}

/** The same, with the shipments that stand in a truck of their own */
function loadsOf({ spec: { cargo }, trucks, loads }: Stage, slots: Slot[], kind: string) {
  const [inTruck, inYard] = [cargo.filter(c => trucks[c.ref]), cargo.filter(c => !trucks[c.ref])]
  const own = inTruck.flatMap(c => loadOf([c], trucks[c.ref], 'TRUCK'))
  return inTruck.length && !inYard.length
    ? own
    : [...own, ...(fullYard(inYard, slots, loads) ?? loadOf(inYard, slots, kind))]
}

/** Colours of other people's cargo */
export const PLAIN: Record<string, string[]> = {
  FLIGHT: ['#AEB6BF', '#C3CAD1', '#9AA3AD'],
  VESSEL: ['#2F5F8A', '#A63A2B', '#2E6B4F', '#C29A2E', '#7D848C', '#D8D3C4'],
  PLACE: ['#C8A46E', '#BF9960', '#D2B07A', '#B8C0C8'],
}

/** The drawn units of cargo, each kind made once */
function shapes(T: Three) {
  const geo: Record<string, Geo> = {}
  return (type: string): Geo => {
    if (geo[type]) return geo[type]
    let g: Geo
    if (type === 'BOX') g = new T.BoxGeometry(0.131, 0.106, 0.249)
    else if (type === 'GBOX') {
      g = new T.BoxGeometry(0.15, 0.13, 0.3)
      g.translate(0, 0.065, 0)
    } else if (type === 'PMC')
      g = prism(
        T,
        [
          [-0.12, 0],
          [0.12, 0],
          [0.12, 0.1],
          [0.08, 0.15],
          [-0.08, 0.15],
          [-0.12, 0.1],
        ],
        0.19,
      )
    else if (type === 'AKER')
      g = prism(
        T,
        [
          [-0.05, 0],
          [0.035, 0],
          [0.058, 0.035],
          [0.058, 0.1],
          [-0.05, 0.1],
        ],
        0.115,
      )
    else if (type === 'AKEL')
      g = prism(
        T,
        [
          [-0.035, 0],
          [0.05, 0],
          [0.05, 0.1],
          [-0.058, 0.1],
          [-0.058, 0.035],
        ],
        0.115,
      )
    else {
      g = new T.BoxGeometry(0.24, 0.24, 0.17)
      g.translate(0, 0.16, 0)
    } // PAL / GPAL: load on a pallet
    g.userData = { own: true }
    return (geo[type] = g)
  }
}

/** How other people's cargo looks on one place */
type Look = { shape: (type: string) => Geo; mat: StdMat; color: string }

export abstract class CloseUpScene {
  protected T!: Three
  protected env: Tex | null = null
  protected stage: Stage | null = null
  /** The shipment that was clicked, and which of its vehicles, containers or ULDs when it was one */
  onCargo: ((ref: string | null, at?: number) => void) | null = null
  protected abstract modelMat(m: MK, faded?: boolean): StdMat
  abstract focusCargo(ref: string | null): void

  protected gradientTex(top: string, hor: string) {
    const T = this.T
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 256
    const x = c.getContext('2d')!
    const gr = x.createLinearGradient(0, 0, 0, 256)
    gr.addColorStop(0, top)
    gr.addColorStop(0.62, hor)
    gr.addColorStop(1, hor)
    x.fillStyle = gr
    x.fillRect(0, 0, 4, 256)
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace
    return t
  }
  /** Text painted on a surface: names on hulls, fuselages, trailers and boards. */
  protected decal(
    parent: Obj3D,
    text: string,
    w: number,
    h: number,
    fg: string,
    bg: string | null,
    at: number[],
    ry: number,
  ) {
    const T = this.T
    const H = 96,
      W = Math.min(1024, Math.round((H * w) / h))
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const x = c.getContext('2d')!
    if (bg) {
      x.fillStyle = bg
      x.fillRect(0, 0, W, H)
      x.strokeStyle = 'rgba(255,255,255,.6)'
      x.lineWidth = 4
      x.strokeRect(4, 4, W - 8, H - 8)
    }
    let fs = H * 0.62
    x.font = `800 ${fs}px Poppins, Arial, sans-serif`
    const tw = x.measureText(text).width
    if (tw > W * 0.92) {
      fs *= (W * 0.92) / tw
      x.font = `800 ${fs}px Poppins, Arial, sans-serif`
    }
    x.fillStyle = fg
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText(text, W / 2, H / 2 + fs * 0.04)
    const tex = new T.CanvasTexture(c)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    const m = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshStandardMaterial({
        map: tex,
        transparent: !bg,
        roughness: 0.6,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        side: bg ? T.DoubleSide : T.FrontSide,
      }),
    )
    m.position.set(at[0], at[1], at[2])
    m.rotation.y = ry
    m.userData.own = true
    parent.add(m)
    return m
  }
  protected stageSea(st: Stage, moving: boolean, y: number, fromZ?: number) {
    const T = this.T
    const geo = fromZ == null ? new T.PlaneGeometry(70, 70, 110, 110) : new T.PlaneGeometry(70, 30, 110, 48)
    geo.rotateX(-Math.PI / 2)
    if (fromZ != null) geo.translate(0, 0, fromZ + 15)
    const base = Float32Array.from(geo.attributes.position.array)
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        color: '#1B6A97',
        roughness: 0.22,
        metalness: 0.15,
        envMap: this.env,
        envMapIntensity: 0.9,
        flatShading: true,
      }),
    )
    mesh.position.y = y
    mesh.receiveShadow = true
    mesh.userData.own = true
    st.scene.add(mesh)
    // foam flecks drifting past a moving ship
    const fl = new T.InstancedMesh(
      new T.CircleGeometry(0.035, 8),
      new T.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.75 }),
      160,
    )
    fl.userData.own = true
    const r = rnd(5),
      flecks: number[][] = []
    for (let i = 0; i < 160; i++) {
      const side = r() < 0.5 ? -1 : 1
      flecks.push([moving ? side * (0.45 + r() * 1.6) : (r() - 0.5) * 12, (r() - 0.5) * 14, 0.6 + r() * 1.4])
    }
    st.scene.add(fl)
    const pos = geo.attributes.position
    const m4 = new T.Matrix4(),
      q = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0)),
      v = new T.Vector3(),
      sv = new T.Vector3()
    const spd = moving ? 1.2 : 0
    const wave = (x: number, z: number, t: number) =>
      0.03 * Math.sin(x * 1.3 + t * 1.1) +
      0.022 * Math.sin((z + t * spd) * 1.9 + x * 0.35 + t * 1.4) +
      0.012 * Math.sin((z + t * spd) * 4.1 - x * 2.2 + t * 2.3)
    let n = 0
    st.anim.push((t: number) => {
      if ((n++ & 1) === 0) {
        for (let i = 0; i < pos.count; i++) pos.setY(i, wave(base[i * 3], base[i * 3 + 2], t))
        pos.needsUpdate = true
      }
      flecks.forEach((f, i) => {
        const z = moving ? ((((f[1] + t * spd + 7) % 14) + 14) % 14) - 7 : f[1]
        if (fromZ != null && z < fromZ + 0.1) {
          sv.setScalar(0)
        } else sv.setScalar(f[2] * (moving ? 1 : 0.6))
        v.set(f[0], y + wave(f[0], z, t) + 0.006, z)
        m4.compose(v, q, sv)
        fl.setMatrixAt(i, m4)
      })
      fl.instanceMatrix.needsUpdate = true
    })
  }
  protected stageClouds(st: Stage) {
    const T = this.T
    const r = rnd(11)
    const parts: Geo[] = []
    for (let i = 0; i < 6; i++)
      parts.push(
        part(
          T,
          new T.IcosahedronGeometry(0.5 + r() * 0.4, 1),
          '#FFFFFF',
          M(T, (r() - 0.5) * 1.8, (r() - 0.3) * 0.3, (r() - 0.5) * 1.0, 0, 0, 0, 1.3, 0.75, 1),
        ),
      )
    const geo = merge(T, parts)
    const mat = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 0,
      flatShading: true,
      transparent: true,
      opacity: 0.95,
    })
    const N = 26
    const im = new T.InstancedMesh(geo, mat, N)
    im.userData.own = true
    const list: number[][] = []
    for (let i = 0; i < N; i++) {
      const sd = r() < 0.5 ? -1 : 1
      list.push([sd * (1.6 + r() * 10), -2.2 - r() * 2.2, (r() - 0.5) * 40, 0.7 + r() * 1.0])
    }
    st.scene.add(im)
    const m4 = new T.Matrix4(),
      q = new T.Quaternion(),
      v = new T.Vector3(),
      sv = new T.Vector3()
    st.anim.push((t: number) => {
      list.forEach((c, i) => {
        const z = ((((c[2] + t * 2.4 + 20) % 40) + 40) % 40) - 20
        v.set(c[0], c[1], z)
        sv.setScalar(c[3])
        m4.compose(v, q, sv)
        im.setMatrixAt(i, m4)
      })
      im.instanceMatrix.needsUpdate = true
    })
    // a far sea below the clouds
    const sea = new T.Mesh(
      new T.CircleGeometry(60, 48),
      new T.MeshStandardMaterial({ color: '#2B78AE', roughness: 0.5 }),
    )
    sea.rotation.x = -Math.PI / 2
    sea.position.y = -7
    sea.userData.own = true
    st.scene.add(sea)
  }
  protected stageRoad(st: Stage, moving: boolean) {
    const T = this.T
    const road = new T.Mesh(
      new T.PlaneGeometry(1.5, 80),
      new T.MeshStandardMaterial({ color: '#3A3F45', roughness: 0.9 }),
    )
    road.rotation.x = -Math.PI / 2
    road.position.set(0, 0.004, 0)
    road.receiveShadow = true
    road.userData.own = true
    st.scene.add(road)
    ;[-0.7, 0.7].forEach(x => {
      const e = new T.Mesh(new T.PlaneGeometry(0.03, 80), new T.MeshBasicMaterial({ color: '#E8E8E8' }))
      e.rotation.x = -Math.PI / 2
      e.position.set(x, 0.006, 0)
      e.userData.own = true
      st.scene.add(e)
    })
    const N = 40
    const dash = new T.InstancedMesh(new T.PlaneGeometry(0.035, 0.4), new T.MeshBasicMaterial({ color: '#F2C230' }), N)
    dash.userData.own = true
    st.scene.add(dash)
    const posts = new T.InstancedMesh(
      new T.BoxGeometry(0.04, 0.22, 0.04),
      new T.MeshStandardMaterial({ color: '#E9ECEF', roughness: 0.6 }),
      N,
    )
    posts.castShadow = true
    posts.userData.own = true
    st.scene.add(posts)
    const m4 = new T.Matrix4(),
      q = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0)),
      q0 = new T.Quaternion(),
      v = new T.Vector3(),
      one = new T.Vector3(1, 1, 1)
    const spd = moving ? 3.2 : 0
    st.anim.push((t: number) => {
      for (let i = 0; i < N; i++) {
        const z = ((((i * 1.0 + t * spd) % N) + N) % N) - N / 2
        v.set(0, 0.007, z)
        m4.compose(v, q, one)
        dash.setMatrixAt(i, m4)
        v.set(i % 2 ? 0.95 : -0.95, 0.11, ((((i * 2.0 + t * spd) % (N * 2)) + N * 2) % (N * 2)) - N)
        m4.compose(v, q0, one)
        posts.setMatrixAt(i, m4)
      }
      dash.instanceMatrix.needsUpdate = true
      posts.instanceMatrix.needsUpdate = true
    })
  }
  protected ground(sc: Obj3D, color: string, y = 0) {
    const T = this.T
    const g = new T.Mesh(
      new T.CircleGeometry(40, 64),
      new T.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 }),
    )
    g.rotation.x = -Math.PI / 2
    g.position.y = y
    g.receiveShadow = true
    sc.add(g)
  }
  protected apronLines(sc: Obj3D) {
    const T = this.T
    const mat = new T.MeshBasicMaterial({ color: '#F2C230' })
    const l = new T.Mesh(new T.PlaneGeometry(0.04, 30), mat)
    l.rotation.x = -Math.PI / 2
    l.position.set(0, 0.003, 0)
    l.userData.own = true
    sc.add(l)
    const c = new T.Mesh(new T.PlaneGeometry(6, 0.04), mat)
    c.rotation.x = -Math.PI / 2
    c.position.set(0, 0.003, -1.1)
    c.userData.own = true
    sc.add(c)
  }
  /** Landing gear for a plane on the ground (the plane sits 0.55 above the apron). */
  protected gear(root: Obj3D) {
    const T = this.T
    const metal = this.modelMat('metal'),
      dark = this.modelMat('dark')
    const add = (x: number, z: number, h: number, n: number) => {
      const s = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, h, 8), metal)
      s.position.set(x, -0.2 - h / 2, z)
      s.castShadow = true
      s.userData.own = true
      root.add(s)
      for (let i = 0; i < n; i++) {
        const w = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, 0.04, 16), dark)
        w.rotation.z = Math.PI / 2
        w.position.set(x + (i - (n - 1) / 2) * 0.05, -0.495, z)
        w.castShadow = true
        w.userData.own = true
        root.add(w)
      }
    }
    add(0, -0.95, 0.24, 2)
    add(-0.22, 0.05, 0.24, 2)
    add(0.22, 0.05, 0.24, 2)
  }
  /** The colour of one shipment, the same for all its units */
  private cargoMat(st: Stage, c: W3CargoItem) {
    return (st.mats[c.ref] ||= new this.T.MeshStandardMaterial({
      color: c.color,
      emissive: c.color,
      emissiveIntensity: 0.22,
      roughness: 0.45,
      metalness: 0.1,
      envMap: this.env,
      envMapIntensity: 0.6,
    }))
  }
  /** The owner's cargo model on a place of a real model; null when there is none for it */
  private realLoad(st: Stage, slot: Slot, c: W3CargoItem | null, plain: string, type?: string) {
    const container = containerOf(c, type)
    const load = st.loads[(slot.room ? loadName(slot.room, c, type) : container) || '']
    const box = boxOf(slot, c?.mode) ?? DRAWN[kindOfUnit(slot.type, c?.mode)]
    if (!load || !box) return null
    const fit = fitOf(load, box, slot, c, container === load.name)
    const [ref, color] = c ? [c.ref, c.color] : [null, plain]
    const skin = skinOf(st.skins, load, ref, color)
    return { size: fit.size, model: stackOf(this.T, load, fit, skin) }
  }
  /** Cargo units: the shipments' own units in their colours, the rest of the load in plain colours. */
  protected placeCargo(st: Stage, slots: Slot[], kind: string) {
    const T = this.T
    const shape = shapes(T)
    const colors = PLAIN[kind] || PLAIN.PLACE
    const plain = colors.map(
      c =>
        new T.MeshStandardMaterial({
          color: c,
          roughness: 0.75,
          metalness: c[1] === 'A' || c[1] === '9' ? 0.4 : 0,
          envMap: this.env,
          envMapIntensity: 0.5,
        }),
    )
    const pallet = new T.BoxGeometry(0.26, 0.04, 0.19)
    pallet.translate(0, 0.02, 0)
    const wood = new T.MeshStandardMaterial({ color: '#A57A4B', roughness: 0.9 })
    const tops: number[] = []
    loadsOf(st, slots, kind).forEach(({ slot, ref, box, at }, n) => {
      const c = st.spec.cargo.find(x => x.ref === ref) || null
      const g = new T.Group()
      const below = slot.stack == null ? 0 : (tops[slot.stack] ?? 0)
      g.position.set(slot.p[0], slot.p[1] + below, slot.p[2])
      st.carry.add(g)
      const look = { shape, mat: plain[n % plain.length], color: colors[n % colors.length] }
      const high = this.unitAt(st, g, slot, c, look, { code: box, at })
      if (slot.stack != null) tops[slot.stack] = below + high
      if (/PAL$/.test(slot.type) && kindOfUnit(slot.type, c?.mode) === slot.type) g.add(solid(T, pallet, wood))
    })
    this.tagCargo(st)
  }
  /** What stands on one place: the owner's cargo model, or a drawn box where there is none. Says how high it is. */
  private unitAt(st: Stage, g: Group, slot: Slot, c: W3CargoItem | null, look: Look, box: Piece) {
    const mode = c?.mode
    const type = kindOfUnit(slot.type, mode)
    const real = this.realLoad(st, slot, c, look.color, box.code)
    const high = (real?.size ?? boxOf(slot, mode) ?? [0, 0])[1]
    if (real) g.add(real.model)
    if (real && !c) return high
    const unit = unitOf(this.T, real ? real.size : boxOf(slot, mode)) || look.shape(type)
    if (!c) {
      g.add(solid(this.T, unit, look.mat))
      return high
    }
    this.ownUnit(st, g, c, unit, { seen: !real, at: box.at })
    if (type === 'BOX') g.position.y += real ? -DRAWN.BOX[1] / 2 : 0.002 // the place is the middle of a container
    return high
  }
  /** The weight of a shipment on its pallet, or the number of a container: on the four sides and on top */
  private written(g: Obj3D, [text, above]: string[], unit: Geo) {
    unit.computeBoundingBox()
    const { min, max } = unit.boundingBox!
    const [w, h, l] = [max.x - min.x, max.y - min.y, max.z - min.z]
    const board = (wide: number, at: number[], turn: number, said = text) =>
      this.decal(g, said, wide * 0.8, Math.min(h * 0.5, wide * 0.3), '#0F172A', '#FFFFFF', at, turn)
    const [mid, off] = [min.y + h * 0.55, w * 0.02]
    board(l, [max.x + off, mid, 0], Math.PI / 2)
    board(l, [min.x - off, mid, 0], -Math.PI / 2)
    board(w, [0, mid, max.z + off], 0)
    board(w, [0, mid, min.z - off], Math.PI)
    board(l, [0, max.y + off, 0], 0, above).rotation.set(-Math.PI / 2, 0, Math.PI / 2)
  }
  /** A unit of a shipment: it can be clicked and lit. Where a real model is seen, the box is only what a click finds. */
  private ownUnit(st: Stage, g: Group, c: W3CargoItem, unit: Geo, { seen, at }: { seen: boolean; at?: number }) {
    const mesh = solid(this.T, unit, this.cargoMat(st, c))
    mesh.visible = seen
    mesh.userData.cargo = c.ref
    mesh.userData.at = at
    const edge = edgeOf(this.T, unit)
    g.add(mesh, edge)
    const text = textOn(c, at, !st.units.some(u => u.ref === c.ref))
    const boards = text && new this.T.Group()
    if (boards) {
      this.written(boards, text, unit)
      g.add(boards)
    }
    st.units.push({ ref: c.ref, at, mesh, edge, boards })
  }
  private tagCargo(st: Stage) {
    const T = this.T
    const pos = new T.Vector3()
    // a tag over each shipment's first unit
    st.spec.cargo.forEach(c => {
      const u = st.units.find(x => x.ref === c.ref)
      if (!u) return
      u.mesh.updateWorldMatrix(true, false)
      pos.set(0, 0, 0)
      u.mesh.localToWorld(pos)
      const el = document.createElement('div')
      el.style.cssText =
        'position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;transform:translate(-50%,-100%);white-space:nowrap;will-change:transform;transition:opacity .2s'
      const esc = (s: string) =>
        s.replace(
          /[&<>"']/g,
          ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch as '&'],
        )
      el.innerHTML =
        `<div style="display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.95);border-radius:999px;padding:3px 9px 3px 4px;box-shadow:0 2px 8px rgba(0,0,0,.3);font:600 11px/1.2 'Poppins',sans-serif;color:#0F172A;border:2px solid ${c.color}">` +
        `<span style="width:14px;height:14px;border-radius:4px;background:${c.color}"></span><b translate="no">${esc(c.ref)}</b><span translate="no" style="color:#475569">${esc(c.label)}</span></div>`
      const days = document.createElement('div')
      const stem = document.createElement('div')
      stem.style.cssText = `width:2px;height:16px;background:${c.color};margin:0 auto`
      el.appendChild(days)
      el.appendChild(stem)
      el.addEventListener('click', e => {
        e.stopPropagation()
        this.focusCargo(this.stage?.near && this.stage.focus === c.ref ? null : c.ref)
        if (this.onCargo) this.onCargo(this.stage ? this.stage.focus : null)
      })
      st.ov.appendChild(el)
      const top = new T.Box3().setFromObject(u.mesh)
      const at = st.carry.worldToLocal(new T.Vector3(pos.x, top.max.y + 0.02, pos.z))
      st.tags.push({ ref: c.ref, el, pos: at, days })
    })
  }
}
