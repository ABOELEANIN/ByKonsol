// My MAP close-up with the real-looking models (realModels.ts): how they stand in the scene, their names and their cargo.
import { CloseUpScene, PLAIN, type Slot, type Stage } from './closeupScene'
import type { Group, Obj3D } from './three-types'
import type { RealModel } from './realModels'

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
const AIR_PALLET = [2.2, 2.1, 3]
const AIR_BOX = [1.5, 1.5, 1.45]
/** Ships that leave with an empty deck in the model: other people's containers are drawn on it */
const OPEN_DECK = ['ship-container-feeder', 'ship-river-barge', 'ship-general-cargo']
/** Distance, turn, tilt and height of the first look at places that are larger or higher than the others */
const LOOK: Record<string, number[]> = {
  'place-sea-port': [11.5, 0.3, 0.56, 0.1],
  'place-airport': [8.5, 0.5, 0.5, 0.2],
  'place-office': [7, 0.5, 0.35, 0.65],
}
const AIR = /airport|air-cargo/
const BY_THE_SEA = /sea-port|waterway|oil-terminal|roro-terminal|bulk-terminal/

/** Width and height of the painted name, as a part of the length of the carrier */
const NAMES: Record<string, { w: number; h: number; color: string }> = {
  VESSEL: { w: 0.3, h: 0.03, color: '#FFFFFF' },
  FLIGHT: { w: 0.16, h: 0.022, color: '#1D4E89' },
  TRUCK: { w: 0.5, h: 0.05, color: '#1D4E89' },
}

/** Flags in the models are painted as the Egyptian one: left edge, height of the middle and depth of each, in metres */
const FLAGS: Record<string, { x: number[]; y: number; z: number }> = {
  'place-border': { x: [-22.51, -11.25, 0.02, 11.28, 22.55], y: 8.57, z: -3.07 },
  'place-dry-port': { x: [-72.98, -66.98, -60.98], y: 12.88, z: 25.06 },
  'place-sea-port': { x: [-81.98, -65.97], y: 11.87, z: 31.06 },
}

/** Width, height and thickness of a flag: large enough to hide the painted one */
const FLAG = [3.1, 2.5, 0.14]

type Put = (m: RealModel, x: number, z: number, turn: number) => void

export abstract class CloseUpReal extends CloseUpScene {
  /** The model in its scene; the cargo is placed on `st.carry`, in metres */
  protected realStage(st: Stage, models: RealModel[]): Slot[] {
    st.scene.environment = this.env
    st.scene.environmentIntensity = 0.95
    st.minD = 0.6
    return st.spec.type === 'place' ? this.realPlace(st, models) : this.realCarrier(st, models[0])
  }

  /** Metres to the measures of the scene; the front of carriers looks to -z, where they go */
  private stand(st: Stage, model: RealModel, scale: number, turn: number) {
    const mover: Group = new this.T.Group()
    const inner: Group = new this.T.Group()
    inner.scale.setScalar(scale)
    inner.rotation.y = turn
    const scene = model.scene.clone()
    inner.add(scene)
    mover.add(inner)
    st.root.add(mover)
    return { mover, inner, scene }
  }

  private realCarrier(st: Stage, model: RealModel): Slot[] {
    const { kind, state } = st.spec
    const underway = state === 'UNDERWAY'
    const scale = LENGTH[kind] / Math.max(model.size[0], model.size[2])
    const { mover, inner, scene } = this.stand(st, model, scale, Math.PI)
    st.carry = inner
    if (kind === 'VESSEL') this.atSea(st, mover, underway)
    else if (kind === 'FLIGHT') this.flying(st, mover, inner, scene, underway)
    else this.driving(st, scene, underway)
    st.dist = st.home = { VESSEL: 3.7, FLIGHT: 3.7 }[kind] ?? 3.6
    this.names(inner, scene, st.spec, model.size[2])
    return this.carrierSlots(kind, model, scene)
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
  private names(inner: Obj3D, scene: Obj3D, spec: Stage['spec'], length: number) {
    const { w, h, color } = NAMES[spec.kind]
    const text = (spec.kind === 'TRUCK' ? spec.sub || spec.name : spec.name).toUpperCase()
    const sides = [
      { side: 'name_left', wide: w, high: h },
      { side: 'name_right', wide: w, high: h },
    ]
    if (spec.kind === 'VESSEL') sides.push({ side: 'name_back', wide: w * 0.3, high: h * 0.6 })
    sides.forEach(({ side, wide, high }) => {
      const at = scene.getObjectByName(side)
      if (!at) return
      const m = this.decal(inner, text, wide * length, high * length, color, null, [0, 0, 0], 0)
      m.position.copy(at.position)
      m.quaternion.copy(at.quaternion)
      m.translateZ(0.12)
    })
  }

  private carrierSlots(kind: string, model: RealModel, scene: Obj3D): Slot[] {
    if (kind === 'TRUCK') return model.slots.map(p => ({ p, type: 'REAL', box: PALLET }))
    if (kind === 'FLIGHT') {
      const main = Math.max(...model.slots.map(p => p[1]))
      const upper = (p: number[]) => p[1] > main - 1 && model.name !== 'plane-passenger-wide'
      return model.slots.map(p => ({ p, type: 'REAL', box: upper(p) ? AIR_PALLET : AIR_BOX }))
    }
    const box = CARGO[model.name] || BOX_40
    const spots = model.slots.length ? model.slots : this.deckSpots(model, scene)
    // the middle of the ship first
    spots.sort((a, b) => Math.abs(a[2]) - Math.abs(b[2]))
    return spots.map(p => ({ p, type: 'REAL', box, other: OPEN_DECK.includes(model.name) }))
  }

  /** Tankers and car carriers have no places for boxes: the marks lie on top of the deck */
  private deckSpots(model: RealModel, scene: Obj3D): number[][] {
    const T = this.T
    const ray = new T.Raycaster()
    const [w, , l] = model.size
    const at: number[][] = []
    const free = scene.clone()
    free.updateMatrixWorld(true)
    for (let i = 0; i < 6; i++)
      for (const side of [-1, 1]) {
        const x = side * w * 0.28
        const z = l * (0.26 - i * 0.1)
        ray.set(new T.Vector3(x, 300, z), new T.Vector3(0, -1, 0))
        const hit = ray.intersectObject(free, true)[0]
        if (hit) at.push([x, hit.point.y, z])
      }
    return at
  }

  private realPlace(st: Stage, [model, ...beside]: RealModel[]): Slot[] {
    const [w, , d] = model.size
    const scale = 4.6 / Math.min(w, 110)
    const { inner, scene } = this.stand(st, model, scale, 0)
    st.carry = inner
    const sea = BY_THE_SEA.test(model.name)
    if (sea) this.shore(st, (d / 2) * scale)
    else this.ground(st.scene, '#C9C2AE', -0.02)
    // the sun reaches the whole place
    const sun = st.scene.children.find(o => o instanceof this.T.DirectionalLight && o.castShadow)
    if (sun instanceof this.T.DirectionalLight)
      Object.assign(sun.shadow.camera, { left: -5.5, right: 5.5, top: 5.5, bottom: -5.5 })
    this.beside(inner, scene, model.name, beside)
    this.signs(st, model.slots)
    this.flags(inner, model.name, st.spec)
    const [dist, yaw, pitch, up] = LOOK[model.name] || [5.6, 0.5, 0.42, 0.25]
    Object.assign(st, { dist, yaw, pitch, maxD: 18 })
    st.want.set(0, up, 0)
    return model.slots.map(p => ({ p, type: 'REAL', box: [2.4, 1.9, 2.4], sea: [BOX_20[2], BOX_20[1], BOX_20[0]] }))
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

  /** Cranes, planes and trucks on the marked spots, and a ship at the quay */
  private beside(inner: Obj3D, scene: Obj3D, place: string, models: RealModel[]) {
    const put: Put = (m, x, z, turn) => {
      const o = m.scene.clone()
      o.position.set(x, 0, z)
      o.rotation.y = turn
      inner.add(o)
    }
    const spots: Obj3D[] = []
    scene.traverse(o => /^spot_\d+$/.test(o.name) && spots.push(o))
    if (place === 'place-sea-port') return this.quay(put, spots, models)
    if (AIR.test(place)) return this.planes(put, spots, models[0])
    if (!models.length) return // nothing is known to stand here
    spots.slice(0, 4).forEach((s, i) => i % 3 !== 2 && put(models[i % models.length], s.position.x, s.position.z, 0))
  }
  private quay(put: Put, spots: Obj3D[], [crane, ship, yard]: RealModel[]) {
    spots.forEach((s, i) => {
      if (i === 1) return // the middle stays free, so the cargo behind it is seen
      const { x, z } = s.position
      if (i < 3) put(crane, x, z - 8, 0)
      else put(yard, x, z, 0)
    })
    put({ ...ship, scene: this.withContainers(ship) }, 0, 88, Math.PI / 2)
  }

  /** A ship whose deck is empty in the model, with containers stacked on it, two or three high */
  private withContainers(ship: RealModel) {
    const [w, h, l] = BOX_40
    const all = ship.scene.clone()
    const mats = PLAIN.VESSEL.map(color => new this.T.MeshStandardMaterial({ color, roughness: 0.7 }))
    const box = new this.T.BoxGeometry(w, h, l)
    ship.slots.forEach(([x, y, z], i) => {
      for (let n = 0; n < (i % 4 === 1 ? 2 : 3); n++) {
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
