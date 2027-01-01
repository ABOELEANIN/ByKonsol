// My MAP close-up with the real-looking models (realModels.ts): how they stand in the scene, their names and their cargo.
import { CloseUpScene, PLAIN, type Slot, type Stage } from './closeupScene'
import type { Group, Obj3D } from './three-types'
import { besideOf, broughtBy, convoyModels, convoyOf, standing, type RealModel } from './realModels'
import { withAxles } from './axles'
import { roomsOf } from './cargoModels'
import { vehicleLabel, type Which } from './vehicleLabels'

const LENGTH: Record<string, number> = { VESSEL: 2.9, FLIGHT: 2.6, TRUCK: 2.3 }
/** Width, height and length in metres of one unit of cargo */
const BOX_40 = [2.44, 2.6, 12.2]
const BOX_20 = [2.44, 2.6, 6.06]
const CARGO: Record<string, number[]> = {
  'ship-container-large': [6.4, 5.2, 12.2],
  'ship-bulk': [9, 3, 14],
  'ship-general-cargo': BOX_20,
  'ship-river-barge': BOX_20,
  'ship-tanker-gas': [10, 3, 14],
  'ship-tanker-oil': [10, 3, 14],
  'ship-roro': [8, 2.5, 14],
}
const PALLET = [1.05, 1.5, 1.6]
const PICKUP = [1.1, 0.75, 0.7]
const JUMBO = [1.1, 1.3, 0.9]
/** How large one unit is on a truck: pallets side by side on most of them */
function truckLoad(model: RealModel) {
  if (!model.slots.length) return [0.6, 0.08, 1] // a mark on a tank, a tub or a car carrier
  const [room] = roomsOf(model.name)
  if (room !== 'FLOOR') return room === 'C20' ? BOX_20 : BOX_40
  if (model.name === 'truck-puegtm') return [1, 0.7, 0.8]
  if (model.name.startsWith('truck-pu')) return PICKUP
  return /^truck-(vn|rteg)/.test(model.name) ? JUMBO : PALLET
}
const MAIN_DECK = { box: [2.2, 2.1, 3], room: 'DECK' as const }
const LOWER_DECK = { box: [1.5, 1.5, 1.45], room: 'BELLY' as const }
/** Ships that leave with an empty deck in the model: other people's containers are drawn on it */
const OPEN_DECK = ['ship-container-feeder', 'ship-river-barge', 'ship-general-cargo']
/** Turn, tilt and height of the first look at places that are larger or higher than the others */
const LOOK: Record<string, number[]> = {
  'place-sea-port': [0.3, 0.56, 0.1],
  'place-airport': [0.5, 0.5, 0.2],
  'place-oil-terminal': [0.3, 0.56, 0.1],
  'place-roro-terminal': [0.3, 0.62, 0.1],
  'place-bulk-terminal': [0.3, 0.56, 0.1],
  'place-waterway': [0.3, 0.52, 0.1],
  'place-dry-port': [0.4, 0.52, 0.1],
  'place-multimodal': [0.3, 0.92, 0],
  'place-office': [0.5, 0.35, 0.65],
}
const AIR = /airport|air-cargo/
const BY_THE_SEA = /sea-port|waterway|oil-terminal|roro-terminal|bulk-terminal/

/** Width and height of the painted name, as a part of the length of the carrier */
const NAMES: Record<string, { w: number; h: number; color: string }> = {
  VESSEL: { w: 0.3, h: 0.03, color: '#FFFFFF' },
  FLIGHT: { w: 0.16, h: 0.022, color: '#1D4E89' },
  TRUCK: { w: 0.5, h: 0.05, color: '#1D4E89' },
}

/** These trucks have the name on a painted door */
const DARK_DOORS = ['puegtm', 'puegdb'].map(n => `truck-${n}`)

/** From one truck to the next on the road, in metres */
const BETWEEN = 3

/** To the right of the cargo of a place there is room for vehicles from here, in metres */
const BESIDE_CARGO = 25

/** Trucks side by side at a border */
const IN_ROW = 8

/** The track a train stands on, in front of the yard */
const TRACK: Record<string, number> = { 'place-dry-port': 50.1, 'place-multimodal': 48.3 }

/** Flags in the models are painted as the Egyptian one: left edge, height of the middle and depth of each, in metres */
const FLAGS: Record<string, { x: number[]; y: number; z: number }> = {
  'place-border': { x: [-22.51, -11.25, 0.02, 11.28, 22.55], y: 8.57, z: -3.07 },
  'place-dry-port': { x: [-72.98, -66.98, -60.98], y: 12.88, z: 25.06 },
  'place-sea-port': { x: [-81.98, -65.97], y: 11.87, z: 31.06 },
}

/** Width, height and thickness of a flag: large enough to hide the painted one */
const FLAG = [3.1, 2.5, 0.14]

type Named = (names: string[]) => RealModel[]
type Put = (m: RealModel, x: number, z: number, turn: number) => void

/** Cargo, or the container or ULD it is in */
const isLoad = (m: RealModel) => /^(cargo|container|uld)-/.test(m.name)

export abstract class CloseUpReal extends CloseUpScene {
  /** The model in its scene; the cargo is placed on `st.carry`, in metres */
  protected realStage(st: Stage, models: RealModel[]): Slot[] {
    st.scene.environment = this.env
    st.scene.environmentIntensity = 0.95
    st.minD = 0.6
    const [main] = models
    const named = (names: string[]) => names.flatMap(n => models.find(m => m.name === n) ?? [])
    for (const m of models) if (isLoad(m)) st.loads[m.name] = m
    if (st.spec.type !== 'place') return this.realCarrier(st, main, named)
    return this.realPlace(st, main, named)
  }

  /** Metres to the measures of the scene; the front of carriers looks to -z, where they go */
  private stand(st: Stage, model: RealModel, scale: number, turn: number, code?: string) {
    const mover: Group = new this.T.Group()
    const inner: Group = new this.T.Group()
    inner.scale.setScalar(scale)
    inner.rotation.y = turn
    const scene = withAxles(model.scene.clone(), code)
    inner.add(scene)
    mover.add(inner)
    st.root.add(mover)
    return { mover, inner, scene }
  }

  private realCarrier(st: Stage, model: RealModel, named: Named): Slot[] {
    const { kind, state } = st.spec
    if (kind === 'TRUCK') return this.convoy(st, model, named)
    const underway = state === 'UNDERWAY'
    const scale = LENGTH[kind] / Math.max(model.size[0], model.size[2])
    const { mover, inner, scene } = this.stand(st, model, scale, Math.PI)
    st.carry = inner
    if (kind === 'VESSEL') this.atSea(st, mover, underway)
    else this.flying(st, mover, inner, scene, underway)
    this.names(inner, scene, st.spec, model)
    return this.carrierSlots(kind, model, scene)
  }

  /** The vehicles of the shipments one behind the other, each as its variant code says; most often there is one */
  private convoy(st: Stage, main: RealModel, named: Named): Slot[] {
    const models = named(convoyModels(st.spec))
    const all = models.length ? models : [main]
    const long = all.reduce((sum, m) => sum + m.size[2], 0) + (all.length - 1) * BETWEEN
    // a small truck is wide for its length: as large as a long one it would not fit into the picture
    // many of them may be longer than the picture, else none is seen well
    const scale = (LENGTH.TRUCK * Math.min(2, 0.8 + all.length * 0.2)) / Math.max(all[0].size[0] * 3, long)
    const codes = convoyOf(st.spec)
    const cars = st.spec.cars ?? []
    let front = all.length > 1 ? long / 2 : all[0].size[2] / 2
    return all.flatMap((model, i) => {
      const { inner, scene } = this.stand(st, model, scale, Math.PI, codes[i])
      const z = front - model.size[2] / 2
      front -= model.size[2] + BETWEEN
      if (!i) st.carry = inner
      const one: Group = new this.T.Group()
      one.position.z = z
      one.add(scene)
      st.carry.add(one)
      if (i) inner.removeFromParent()
      else this.driving(st, scene, st.spec.state === 'UNDERWAY')
      // several trucks: each has its own number, not the name of all
      const own = all.length > 1 ? { ...st.spec, sub: undefined, name: cars[i]?.no ?? '' } : st.spec
      this.names(one, scene, own, model)
      const which = { ref: st.spec.owner ?? '', at: i, car: cars[i] ?? { no: null, code: codes[i] } }
      this.label(st, which, model, 0, z, 0)
      return this.carrierSlots('TRUCK', model, scene).map(s => ({ ...s, car: i, p: [s.p[0], s.p[1], s.p[2] + z] }))
    })
  }

  /** What a vehicle is, below it; nothing for one without a type */
  private label(st: Stage, of: Which, { size }: RealModel, x: number, z: number, near = size[2] / 2) {
    if (!of.car.code && !of.car.no) return
    const [pos, mid] = [near, 0].map(front => new this.T.Vector3(x, 0, z + front))
    const one = vehicleLabel(of, { pos, mid, size })
    st.ov.appendChild(one.el)
    st.vehicles.push(one)
  }

  private atSea(st: Stage, mover: Obj3D, underway: boolean) {
    this.stageSea(st, underway, 0)
    mover.userData.bob = true
    st.yaw = 2.3
    st.want.set(0, 0.2, 0)
  }

  private flying(st: Stage, mover: Obj3D, inner: Obj3D, scene: Obj3D, underway: boolean) {
    st.yaw = 2
    st.pitch = 0.32
    if (underway) {
      this.stageClouds(st)
      mover.userData.fly = true
      inner.position.y = -5.5 * inner.scale.y
      const gear = scene.getObjectByName('gear')
      if (gear) gear.visible = false
      st.want.set(0, 0, 0)
      return
    }
    this.ground(st.scene, '#9CA3AB')
    this.apronLines(st.scene)
    st.want.set(0, 0.25, 0)
  }

  private driving(st: Stage, scene: Obj3D, underway: boolean) {
    this.ground(st.scene, '#D8C9A6')
    this.stageRoad(st, underway)
    st.yaw = 2.2
    st.want.set(0, 0.28, 0)
    if (!underway) return
    const wheels: Obj3D[] = []
    scene.traverse(o => /^wheel_\d+_[LR]$/.test(o.name) && wheels.push(o))
    st.anim.push((_, dt) => wheels.forEach(w => (w.rotation.x += dt * 9)))
  }

  /** The name on both sides and at the back, where the model has room for it */
  private names(inner: Obj3D, scene: Obj3D, spec: Stage['spec'], model: RealModel) {
    const length = model.size[2]
    const { w, h, color: ink } = NAMES[spec.kind]
    const color = DARK_DOORS.includes(model.name) ? '#FFFFFF' : ink
    const text = (spec.kind === 'TRUCK' ? spec.sub || spec.name : spec.name).toUpperCase()
    const sides = [
      { side: 'name_left', wide: w, high: h },
      { side: 'name_right', wide: w, high: h },
    ]
    if (spec.kind === 'VESSEL') sides.push({ side: 'name_back', wide: w * 0.3, high: h * 0.6 })
    if (!text) return
    sides.forEach(({ side, wide, high }) => {
      const at = scene.getObjectByName(side)
      if (!at) return
      const m = this.decal(inner, text, wide * length, high * length, color, null, [0, 0, 0], 0)
      m.position.copy(at.position)
      m.quaternion.copy(at.quaternion)
      m.scale.copy(at.scale) // smaller on a door or a low side wall
      m.translateZ(0.12)
    })
  }

  private carrierSlots(kind: string, model: RealModel, scene: Obj3D): Slot[] {
    const [room] = roomsOf(model.name)
    const spots = model.slots.length ? model.slots.slice() : this.deckSpots(model, scene)
    if (kind === 'TRUCK') {
      const box = truckLoad(model)
      return spots.map(p => ({ p, type: 'REAL', box, room }))
    }
    if (kind === 'FLIGHT') {
      const main = Math.max(...spots.map(p => p[1]))
      const upper = (p: number[]) => p[1] > main - 1 && model.name !== 'plane-passenger-wide'
      // the shipments in the middle of the main deck, where they are seen
      spots.sort((a, b) => Number(upper(b)) - Number(upper(a)) || Math.abs(a[2] + 10) - Math.abs(b[2] + 10))
      return spots.map(p => ({ p, type: 'REAL', ...(upper(p) ? MAIN_DECK : LOWER_DECK) }))
    }
    const box = CARGO[model.name] || BOX_40
    // the middle of the ship first
    spots.sort((a, b) => Math.abs(a[2]) - Math.abs(b[2]))
    return spots.map(p => ({ p, type: 'REAL', box, room, other: OPEN_DECK.includes(model.name) }))
  }

  /** Tankers and car carriers have no places for boxes: the marks lie on top of the deck */
  private deckSpots(model: RealModel, scene: Obj3D): number[][] {
    const T = this.T
    const ray = new T.Raycaster()
    const at: number[][] = []
    const free = scene.clone()
    free.position.set(0, 0, 0)
    free.getObjectByName('front_cab')?.removeFromParent() // nothing lies on the cab of a truck
    free.updateMatrixWorld(true)
    const { wide, first, step } = this.deckOf(model, free)
    for (let i = 0; i < 6; i++)
      for (const x of [-wide, wide]) {
        const z = first - i * step
        ray.set(new T.Vector3(x, 300, z), new T.Vector3(0, -1, 0))
        const hit = ray.intersectObject(free, true)[0]
        if (hit) at.push([x, hit.point.y, z])
      }
    return at
  }
  /** Where the marks lie: on the tank or tub of a truck, on the deck of a ship */
  private deckOf(model: RealModel, scene: Obj3D) {
    const [w, , l] = model.size
    const body = model.name.startsWith('truck-') && scene.getObjectByName('shell')
    if (!body) return { wide: w * 0.28, first: l * 0.26, step: l * 0.1 }
    const { min, max } = new this.T.Box3().setFromObject(body)
    const long = max.z - min.z
    return { wide: (max.x - min.x) * 0.2, first: (min.z + max.z) / 2 + long * 0.33, step: long * 0.132 }
  }

  private realPlace(st: Stage, model: RealModel, named: Named): Slot[] {
    const [w, , d] = model.size
    const scale = 4.6 / Math.min(w, 110)
    const { inner, scene } = this.stand(st, model, scale, 0)
    st.carry = inner
    const byTheSea = BY_THE_SEA.test(model.name)
    if (byTheSea) this.shore(st, (d / 2) * scale)
    else this.ground(st.scene, '#C9C2AE', -0.02)
    // the sun reaches the whole place
    const sun = st.scene.children.find(o => o instanceof this.T.DirectionalLight && o.castShadow)
    if (sun instanceof this.T.DirectionalLight)
      Object.assign(sun.shadow.camera, { left: -5.5, right: 5.5, top: 5.5, bottom: -5.5 })
    const { cargo } = st.spec
    const own = broughtBy(model.name, cargo).flatMap(code =>
      named([standing(code)]).map(m => ({ ...m, scene: withAxles(m.scene.clone(), code) })),
    )
    const spots = this.beside(inner, scene, model, [...own, ...named(besideOf(model.name, cargo))], own.length)
    const parked = cargo.flatMap(c => (c.came ? (c.cars ?? []).map((car, at) => ({ ref: c.ref, at, car })) : []))
    spots?.forEach(([x, z], i) => this.label(st, parked[i], own[i], x, z))
    this.signs(st, model.slots)
    this.flags(inner, model.name, st.spec)
    const [yaw, pitch, up] = LOOK[model.name] || [0.5, 0.42, 0.25]
    Object.assign(st, { yaw, pitch })
    st.want.set(0, up, 0)
    this.trucks(st, named, model.slots, scale)
    const sea20 = [BOX_20[2], BOX_20[1], BOX_20[0]]
    return model.slots.map(p => ({ p, type: 'REAL', box: [2.4, 1.9, 2.4], sea: sea20, room: 'YARD' }))
  }

  /** Every vehicle that crosses the border here, side by side in front of the gate with its cargo inside */
  private trucks(st: Stage, named: Named, yard: number[][], scale: number) {
    const { cargo } = st.spec
    const all = cargo.flatMap(c =>
      (c.trucks ?? []).flatMap((code, at) =>
        named([standing(code)]).map(truck => ({
          ...{ ref: c.ref, at, truck },
          car: c.cars?.[at] ?? { no: null, code },
        })),
      ),
    )
    if (!all.length) return
    const inYard = cargo.some(c => !c.trucks)
    const behind = yard.map(p => p[2])
    const free = inYard ? Math.max(...behind) + 2 : Math.min(...behind)
    const wide = Math.max(...all.map(a => a.truck.size[0])) + 2.4
    const long = Math.max(...all.map(a => a.truck.size[2]))
    all.forEach(({ ref, at, car, truck }, i) => {
      const row = Math.floor(i / IN_ROW)
      const many = Math.min(IN_ROW, all.length - row * IN_ROW)
      const x = ((i % IN_ROW) - (many - 1) / 2) * wide
      const z = free + truck.size[2] / 2 + row * (long + 3)
      const one: Group = new this.T.Group()
      one.position.set(x, 0, z)
      const scene = withAxles(truck.scene.clone(), car.code)
      one.add(scene)
      st.carry.add(one)
      this.names(one, scene, { ...st.spec, kind: 'TRUCK', vtype: null, sub: undefined, name: ref }, truck)
      this.label(st, { ref, at, car }, truck, x, z)
      const room = this.carrierSlots('TRUCK', truck, scene)
      st.trucks[ref] = (st.trucks[ref] ?? []).concat(
        room.map(s => ({ ...s, car: at, p: [x + s.p[0], s.p[1], z + s.p[2]] })),
      )
    })
    st.want.z = (free + long / 2) * scale
  }

  /** The quay at the front, land behind it */
  private shore(st: Stage, edge: number) {
    const T = this.T
    this.stageSea(st, false, -0.1, edge - 0.02)
    const land = new T.Mesh(
      new T.PlaneGeometry(80, 40),
      new T.MeshStandardMaterial({ color: '#B9B4A6', roughness: 0.95 }),
    )
    land.rotation.x = -Math.PI / 2
    land.position.set(0, -0.02, edge - 0.04 - 20)
    land.receiveShadow = true
    st.scene.add(land)
  }

  /** Cranes, planes, trucks and trains around the yard, and a ship at the quay; says where the vehicles of the shipments stand */
  private beside(inner: Obj3D, scene: Obj3D, place: RealModel, models: RealModel[], own = 0): number[][] | void {
    const put: Put = (m, x, z, turn) => {
      const o = m.scene.clone()
      o.position.set(x, 0, z)
      o.rotation.y = turn
      inner.add(o)
    }
    const spots: Obj3D[] = []
    scene.traverse(o => /^spot_\d+$/.test(o.name) && spots.push(o))
    if (place.name === 'place-sea-port') return this.quay(put, spots, models)
    if (BY_THE_SEA.test(place.name)) return this.moored(put, place, models)
    const [first] = models
    // the small ones stand by the cargo
    const small = models.find(m => /forklift|dollies/.test(m.name))
    if (small) put(small, 21, Math.max(...place.slots.map(p => p[2])), -Math.PI / 2)
    if (AIR.test(place.name)) return this.planes(put, spots, first)
    if (TRACK[place.name]) return this.trainYard(put, spots, TRACK[place.name], models)
    if (own) return this.parked(put, spots, models.slice(0, own))
    const large = models.filter(m => m !== small)
    const free = spots.slice(0, 4).filter((_, i) => i !== 2)
    if (large.length) free.forEach((s, i) => put(large[i % large.length], s.position.x, s.position.z, 0))
  }
  /** The vehicles of the shipments: on the marked spots, or side by side when there are more of them than spots */
  private parked(put: Put, spots: Obj3D[], vehicles: RealModel[]): number[][] {
    if (!spots.length) return []
    const enough = spots.length >= vehicles.length
    return vehicles.map((m, i) => {
      const { x, z } = spots[enough ? i : 0].position
      const at = [enough ? x : BESIDE_CARGO + i * 3.8, z]
      put(m, at[0], z, 0)
      return at
    })
  }
  /** Ships alongside, the largest first */
  private moored(put: Put, place: RealModel, ships: RealModel[]) {
    let z = place.size[2] / 2 + 1
    ships.forEach((ship, i) => {
      put(ship, i * -20, z + ship.size[0] / 2, Math.PI / 2)
      z += ship.size[0] + 4
    })
  }
  /** Reach stackers on the marked spots, and a train with containers on its track */
  private trainYard(put: Put, spots: Obj3D[], track: number, [stacker, engine, wagon]: RealModel[]) {
    spots.forEach(s => put(stacker, s.position.x, s.position.z, Math.PI / 2))
    const loaded = { ...wagon, scene: this.withContainers(wagon, BOX_20, 1) }
    put(engine, 50, track, Math.PI / 2)
    for (let i = 1; i < 6; i++) put(loaded, 50 - i * 20.4, track, Math.PI / 2)
  }
  private quay(put: Put, spots: Obj3D[], [crane, ship, yard]: RealModel[]) {
    spots.forEach((s, i) => {
      if (i === 1) return // the middle stays free, so the cargo behind it is seen
      const { x, z } = s.position
      if (i < 3) put(crane, x, z - 8, 0)
      else put(yard, x, z, 0)
    })
    put({ ...ship, scene: this.withContainers(ship, BOX_40, 3) }, 0, 88, Math.PI / 2)
  }

  /** A ship or wagon that is empty in the model, with containers stacked on it, some one lower than the others */
  private withContainers(ship: RealModel, [w, h, l]: number[], high: number) {
    const all = ship.scene.clone()
    const mats = PLAIN.VESSEL.map(color => new this.T.MeshStandardMaterial({ color, roughness: 0.7 }))
    const box = new this.T.BoxGeometry(w, h, l)
    ship.slots.forEach(([x, y, z], i) => {
      for (let n = 0; n < Math.max(1, i % 4 === 1 ? high - 1 : high); n++) {
        const o = new this.T.Mesh(box, mats[(i * 7 + (i >> 2) + n * 5) % mats.length])
        o.position.set(x, y + h * (n + 0.5), z)
        o.castShadow = o.receiveShadow = true
        all.add(o)
      }
    })
    return all
  }
  private planes(put: Put, spots: Obj3D[], plane: RealModel) {
    if (spots.length < 5) return spots.forEach(s => put(plane, s.position.x, s.position.z, Math.PI))
    ;[spots[0], spots[spots.length - 1]].forEach(s => put(plane, s.position.x, s.position.z + 30, Math.PI))
  }

  /** The real flags over the painted ones: at a border one country on the left and the other on the right */
  private flags(inner: Obj3D, place: string, spec: Stage['spec']) {
    const at = FLAGS[place]
    if (!at) return
    const [, here, there] = spec.sub?.startsWith('TWIN|') ? spec.sub.split('|') : ['', spec.country]
    at.x.forEach(x => {
      if (!there || x < -1) return this.flag(inner, here, x, at)
      // the pole in the middle carries both
      if (x < 1) this.flag(inner, here, x - FLAG[0], at)
      this.flag(inner, there, x, at)
    })
  }
  private flag(inner: Obj3D, country: string | undefined, x: number, { y, z }: { y: number; z: number }) {
    const [w, h, d] = FLAG
    const mat = new this.T.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.8 })
    const o = new this.T.Mesh(new this.T.BoxGeometry(w, h, d), mat)
    o.name = `flag_${country || ''}`
    o.position.set(x + w / 2, y, z)
    o.castShadow = true
    inner.add(o)
    // white until the picture is there, and when the country is not known
    if (!country || !/^[A-Z]{2}$/.test(country)) return
    new this.T.TextureLoader().load(`/flags/256/${country.toLowerCase()}.png`, picture => {
      picture.colorSpace = this.T.SRGBColorSpace
      picture.anisotropy = 4
      mat.map = picture
      mat.needsUpdate = true
    })
  }

  /** The name of the place behind the cargo; at a border also the name of the other side */
  private signs(st: Stage, slots: number[][]) {
    const z = Math.min(...slots.map(p => p[2])) - 3.5
    const other = st.spec.sub?.startsWith('TWIN|') ? st.spec.sub.split('|') : null
    const board = (text: string, x: number, bg: string) => {
      this.decal(st.carry, text, 16, 2.6, '#FFFFFF', bg, [x, 4, z], 0).castShadow = true
      for (const dx of [-6, 6]) {
        const post = new this.T.Mesh(new this.T.CylinderGeometry(0.15, 0.15, 3.4, 8), this.modelMat('metal'))
        post.position.set(x + dx, 1.7, z - 0.2)
        st.carry.add(post)
      }
    }
    board(st.spec.name, other ? -9 : 0, '#0F3B57')
    if (other) board(other.slice(3).filter(Boolean).join(' · ') || other[2], 9, '#7F1D1D')
  }
}
