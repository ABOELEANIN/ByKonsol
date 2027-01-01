// My MAP close-up: one ship, plane, truck or site with its cargo, drawn with three.js (loaded on first use).
// All models are built from simple shapes in world3d-models.ts.
import { isChosen, labelAt, markVehicle, nameVehicles, placeLabels, vehicleAt } from './vehicleLabels'
import { showCloseUpLevel } from './viewLevel'
import { closeUpView, viewNow } from './viewSettings'
import { clockNumber, type Clock } from './portDays'
import type { Chosen, Slot, Stage } from './closeupScene'
import { CloseUpReal } from './closeupReal'
import { addContainers } from './palletLoads'
import { Pace } from './pace'
import { modelNames, type ModelSource, type RealModel } from './realModels'
export type { W3CloseUp } from './closeupScene'
import type { W3CloseUp } from './closeupScene'
import type { Camera, Geo, Group, Mat, Obj3D, Renderer, Scene, StdMat, Tex, Three } from './three-types'
import type { Model } from './world3d-parts'
import { MKS, placeKit, planeKit, shipKit, truckKit, vesselType, type MK } from './world3d-models'

/** three.js, loaded once */
export function loadThree(): Promise<Three> {
  const w = window as Window & { THREE?: Three }
  if (w.THREE) return Promise.resolve(w.THREE)
  return import(/* webpackChunkName: "three" */ 'three').then(m => (w.THREE = m))
}

/** The two sides of a border crossing: "TWIN|EG|LY|name|code" */
const twinOf = ({ kind, type, sub }: W3CloseUp) =>
  kind === 'CUSTOMS' && type === 'place' && sub?.startsWith('TWIN|') ? sub.split('|') : null

type Yard = { x: number; z: number; cols: number; rows: number; dx: number; dz: number }
const YARD: Yard = { x: -0.6, z: 0.95, cols: 6, rows: 3, dx: 0.3, dz: 0.34 }
/** Where a place has its yard and its name board */
const LOOKS: Record<string, { yard: Yard; board: [number, number]; x: number }> = {
  PORT: { yard: { x: 1.2, z: -0.95, cols: 4, rows: 5, dx: 0.3, dz: 0.34 }, board: [-1.15, 0.2], x: 0.4 },
  AIRPORT: { yard: { x: 1.35, z: -0.7, cols: 4, rows: 5, dx: 0.3, dz: 0.32 }, board: [-1.15, 0.95], x: 0.4 },
  OFFICE: { yard: YARD, board: [-1.3, 0.8], x: 0 },
  SITE: { yard: YARD, board: [-1.3, 0.8], x: 0 },
}
function yardSlots(yard: Yard, type: string) {
  const slots: Slot[] = []
  for (let r = 0; r < yard.rows; r++)
    for (let c = 0; c < yard.cols; c++) slots.push({ p: [yard.x + c * yard.dx, 0.02, yard.z + r * yard.dz], type })
  return slots
}

function clockLine(c: Clock) {
  const line = document.createElement('div')
  line.style.cssText = `width:fit-content;margin:2px auto 0;background:rgba(15,23,42,.92);border-radius:999px;padding:2px 9px;font:700 11px/1.3 'Poppins',sans-serif;font-variant-numeric:tabular-nums;color:${c.color}`
  const n = document.createElement('span')
  n.translate = false
  n.dir = 'ltr'
  const words = document.createElement('span')
  words.textContent = c.words
  line.append(n, ' ', words)
  return line
}

/** The camera is at this piece already */
const isOpen = ({ near, focus, chosen }: Stage, { ref, at }: Chosen) =>
  near && focus === ref && (at == null || at === chosen?.at)

/** With more units than this the cargo stands close together */
const FULL = 18

export class CloseUpStage extends CloseUpReal {
  private el: HTMLElement
  private renderer: Renderer
  private geos: Record<string, Model> = {}
  private mats: Record<string, StdMat> = {}
  private raf = 0
  private alive = true
  private t0 = performance.now()
  private last = 0
  private pace = new Pace()
  /** which timers stand under a sign */
  private clocks = new WeakMap<HTMLElement, string>()
  private ro: ResizeObserver
  onZoomOut: (() => void) | null = null

  /** Without `models` everything is drawn from simple shapes */
  constructor(
    el: HTMLElement,
    THREE: Three,
    private models: ModelSource | null = null,
  ) {
    super()
    const T = (this.T = THREE)
    this.el = el
    const r = (this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }))
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    r.shadowMap.enabled = true
    r.shadowMap.type = T.PCFSoftShadowMap
    r.domElement.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none'
    el.appendChild(r.domElement)
    this.buildEnv()
    this.bindInput()
    this.resize()
    this.ro = new window.ResizeObserver(() => this.resize())
    this.ro.observe(el)
    const loop = (now: number) => {
      if (!this.alive) return
      this.raf = requestAnimationFrame(loop)
      if (document.hidden || !this.stage) return this.pace.pause()
      if (!this.pace.due(now)) return
      r.shadowMap.autoUpdate = this.pace.shadows(r.shadowMap.autoUpdate)
      const t = (now - this.t0) / 1000
      const dt = Math.min(0.1, (now - (this.last || now)) / 1000)
      this.last = now
      this.stageFrame(t, dt)
    }
    this.raf = requestAnimationFrame(loop)
  }

  dispose() {
    this.alive = false
    cancelAnimationFrame(this.raf)
    try {
      this.ro.disconnect()
    } catch {
      /* ignore */
    }
    this.unbind()
    this.closeCloseUp()
    Object.keys(this.geos).forEach(k => {
      const p = this.geos[k]
      MKS.forEach(m => p[m]?.dispose())
    })
    Object.keys(this.mats).forEach(k => this.mats[k].dispose())
    if (this.env) this.env.dispose()
    this.renderer.dispose()
    try {
      this.renderer.forceContextLoss()
    } catch {
      /* ignore */
    }
    this.renderer.domElement.remove()
  }

  protected modelMat(m: MK, faded = false) {
    const T = this.T,
      key = 'm_' + m + (faded ? '_f' : '')
    if (!this.mats[key]) {
      const o: ConstructorParameters<Three['MeshStandardMaterial']>[0] & object = {
        vertexColors: true,
        envMap: this.env,
        roughness: 0.55,
        metalness: 0.08,
        envMapIntensity: 0.7,
      }
      if (m === 'metal') {
        o.roughness = 0.32
        o.metalness = 0.7
        o.envMapIntensity = 1.0
      }
      if (m === 'glass') {
        o.roughness = 0.06
        o.metalness = 0.85
        o.envMapIntensity = 1.5
      }
      if (m === 'dark') {
        o.roughness = 0.85
        o.metalness = 0
        o.envMapIntensity = 0.3
      }
      if (faded) {
        o.transparent = true
        o.opacity = 0.3
        o.depthWrite = false
      }
      this.mats[key] = new T.MeshStandardMaterial(o)
    }
    return this.mats[key]
  }
  /** Small studio sky (blue top, bright horizon, warm sun) baked into a reflection map for the models. */
  private buildEnv() {
    const T = this.T
    const es = new T.Scene()
    const sg = new T.SphereGeometry(50, 32, 16)
    const cols = new Float32Array(sg.attributes.position.count * 3)
    const top = new T.Color('#5E9BD6'),
      hor = new T.Color('#F4F8FB'),
      bot = new T.Color('#5B6670'),
      c = new T.Color()
    for (let i = 0; i < sg.attributes.position.count; i++) {
      const y = sg.attributes.position.getY(i) / 50
      if (y > 0) c.copy(hor).lerp(top, Math.pow(y, 0.6))
      else c.copy(hor).lerp(bot, Math.pow(-y, 0.5))
      cols[i * 3] = c.r
      cols[i * 3 + 1] = c.g
      cols[i * 3 + 2] = c.b
    }
    sg.setAttribute('color', new T.BufferAttribute(cols, 3))
    es.add(new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })))
    const sunM = new T.Mesh(new T.SphereGeometry(4, 16, 8), new T.MeshBasicMaterial({ color: new T.Color(8, 7.2, 6) }))
    sunM.position.set(-25, 30, 20)
    es.add(sunM)
    const pm = new T.PMREMGenerator(this.renderer)
    this.env = pm.fromScene(es, 0.02).texture
    pm.dispose()
  }

  get closeUpOpen() {
    return !!this.stage
  }
  private stagePad = 0
  private stagePadY = 0
  /** Width in px covered by a panel on the right (negative: on the left), and height covered by a sheet at the bottom, so the close-up centres in the free part. */
  setStagePad(px: number, py = 0) {
    this.stagePad = px
    this.stagePadY = py
  }

  /** Counts what is opened and closed: a model that comes too late is not shown any more */
  private turn = 0
  private marked: string | null = null
  openCloseUp(spec: W3CloseUp) {
    const turn = ++this.turn
    if (this.stage?.spec.key !== spec.key) {
      this.marked = null
      this.clear()
    }
    const got = this.models?.(this.T, modelNames(spec)) ?? null
    if (!(got instanceof Promise)) return this.show(spec, got)
    const wait = this.stage ? null : this.waiting()
    const late = (m: RealModel[] | null) => {
      wait?.remove()
      if (this.alive && turn === this.turn) this.show(spec, m)
    }
    got.then(late).catch(() => late(null))
  }

  /** A turning ring while a model is on its way */
  private waiting() {
    const ring = document.createElement('div')
    ring.style.cssText =
      'position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px;border-radius:50%;border:4px solid rgba(255,255,255,.25);border-top-color:#129AF1'
    ring.animate?.({ rotate: ['0deg', '360deg'] }, { duration: 900, iterations: Infinity })
    this.el.appendChild(ring)
    return ring
  }

  private show(spec: W3CloseUp, real: RealModel[] | null) {
    const T = this.T
    const prev = this.stage
    const keep = prev && prev.spec.key === spec.key && prev.spec.kind === spec.kind ? prev : null
    const focus = this.marked
    this.clear()
    const kind = spec.kind
    const underway = spec.state === 'UNDERWAY'
    const air = kind === 'FLIGHT' && underway
    const sc = new T.Scene()
    const [top, hor] = air ? ['#2F7FD0', '#D6ECFA'] : ['#6FA8DC', '#EAF3F8']
    sc.background = this.gradientTex(top, hor)
    sc.fog = new T.Fog(hor, 12, 34)
    sc.add(new T.HemisphereLight('#FFFFFF', kind === 'VESSEL' ? '#2D6A8F' : '#8C8270', 1.05))
    const sun = new T.DirectionalLight('#FFF3DE', 1.9)
    sun.position.set(-3.5, 7, 4.5)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.01
    const scam = sun.shadow.camera
    scam.left = -3.2
    scam.right = 3.2
    scam.top = 3.2
    scam.bottom = -3.2
    scam.near = 1
    scam.far = 20
    sc.add(sun)
    const fill = new T.DirectionalLight('#DDEBFF', 0.45)
    fill.position.set(4, 3, -4)
    sc.add(fill)
    const root = new T.Group()
    sc.add(root)
    const st: Stage = {
      spec,
      scene: sc,
      cam: new T.PerspectiveCamera(34, 1, 0.03, 120),
      root,
      yaw: 2.35,
      pitch: 0.4,
      ...closeUpView(spec),
      minD: 1.1,
      tgt: new T.Vector3(0, 0.4, 0),
      want: new T.Vector3(0, 0.4, 0),
      start: new T.Vector3(),
      auto: true,
      carry: root,
      trucks: {},
      ov: document.createElement('div'),
      tags: [],
      vehicles: [],
      units: [],
      mats: {},
      loads: {},
      skins: [],
      focus: null,
      near: false,
      home: 4.4,
      anim: [],
      out: 0,
    }
    st.ov.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'
    this.el.appendChild(st.ov)

    const slots = real ? this.realStage(st, real) : this.drawnStage(st)
    addContainers(T, st.loads, spec.cargo)
    this.placeCargo(st, slots, kind)
    st.home = st.dist
    st.start.copy(st.want)
    if (keep) Object.assign(st, { yaw: keep.yaw, pitch: keep.pitch, dist: keep.dist, auto: keep.auto })
    st.tgt.copy(st.want)
    this.stage = st
    this.renderer.shadowMap.needsUpdate = true
    this.resize()
    this.markAgain(focus, keep)
  }

  /** The model from simple shapes, with its surroundings */
  private drawnStage(st: Stage): Slot[] {
    const { spec, root } = st
    const twin = twinOf(spec)
    const model = this.stageModel(twin ? 'CUSTOMS_X' : spec.kind, spec.seed || 0, spec.vtype)
    root.add(model)
    // cargo and names move with ships and planes
    if (spec.kind === 'VESSEL' || spec.kind === 'FLIGHT') st.carry = model
    if (spec.kind === 'VESSEL') return this.drawnShip(st, model)
    if (spec.kind === 'FLIGHT') return this.drawnPlane(st, model)
    if (spec.kind === 'TRUCK') return this.drawnTruck(st)
    return this.drawnPlace(st, model, twin)
  }
  private drawnShip(st: Stage, model: Group): Slot[] {
    const { spec, carry } = st
    this.stageSea(st, spec.state === 'UNDERWAY', 0.05)
    model.userData.bob = true
    const s: number[][] = this.kitFor('VESSEL', spec.seed || 0, spec.vtype).slots || []
    this.decal(carry, spec.name.toUpperCase(), 0.9, 0.1, '#FFFFFF', null, [0.437, 0.23, -0.1], Math.PI / 2)
    this.decal(carry, spec.name.toUpperCase(), 0.9, 0.1, '#FFFFFF', null, [-0.437, 0.23, -0.1], -Math.PI / 2)
    this.decal(carry, spec.name.toUpperCase(), 0.56, 0.075, '#FFFFFF', null, [0, 0.25, 1.257], 0)
    st.yaw = 2.3
    st.want.set(0, 0.45, 0)
    return s.map(p => ({ p: [p[0], p[1], p[2]], type: 'BOX' }))
  }
  private drawnPlane(st: Stage, model: Group): Slot[] {
    const T = this.T
    const { spec, carry, root, scene: sc } = st
    const slots: Slot[] = []
    // floor of the cargo deck, seen through the fuselage
    const floor = new T.Mesh(
      new T.BoxGeometry(0.34, 0.012, 1.52),
      new T.MeshStandardMaterial({ color: '#59616A', roughness: 0.7, metalness: 0.3 }),
    )
    floor.position.set(0, -0.036, -0.2)
    carry.add(floor)
    const lfloor = floor.clone()
    lfloor.scale.set(0.8, 1, 0.9)
    lfloor.position.set(0, -0.142, -0.17)
    carry.add(lfloor)
    for (let i = 0; i < 7; i++) slots.push({ p: [0, -0.03, -0.85 + i * 0.215], type: 'PMC' })
    for (let i = 0; i < 10; i++)
      [-1, 1].forEach(sd => slots.push({ p: [sd * 0.066, -0.136, -0.78 + i * 0.13], type: sd < 0 ? 'AKEL' : 'AKER' }))
    this.decal(carry, spec.name.toUpperCase(), 0.3, 0.055, '#1D4E89', null, [0.2145, -0.035, -0.95], Math.PI / 2)
    this.decal(carry, spec.name.toUpperCase(), 0.3, 0.055, '#1D4E89', null, [-0.2145, -0.035, -0.95], -Math.PI / 2)
    if (spec.state === 'UNDERWAY') {
      this.stageClouds(st)
      model.userData.fly = true
    } else {
      root.position.y = 0.55
      this.gear(root)
      this.ground(sc, '#9CA3AB')
      this.apronLines(sc)
    }
    st.yaw = 2.0
    st.pitch = 0.32
    st.want.set(0, root.position.y, -0.1)
    return slots
  }
  private drawnTruck(st: Stage): Slot[] {
    const { spec, root, scene: sc } = st
    const slots: Slot[] = []
    for (let i = 0; i < 7; i++)
      [-1, 1].forEach(sd => slots.push({ p: [sd * 0.15, 0.29, -0.42 + i * 0.205], type: 'PAL' }))
    const txt = (spec.sub || spec.name).toUpperCase()
    this.decal(root, txt, 1.2, 0.12, '#1D4E89', null, [0.343, 0.72, 0.24], Math.PI / 2)
    this.decal(root, txt, 1.2, 0.12, '#1D4E89', null, [-0.343, 0.72, 0.24], -Math.PI / 2)
    this.ground(sc, '#D8C9A6')
    this.stageRoad(st, spec.state === 'UNDERWAY')
    st.yaw = 2.2
    st.want.set(0, 0.45, 0)
    return slots
  }

  /** A place: the building, a yard with the cargo, and a name board */
  private drawnPlace(st: Stage, model: Group, twin: string[] | null): Slot[] {
    const { spec, root, scene: sc } = st
    const { kind, cargo } = spec
    if (kind === 'PORT') this.quayside(st)
    else if (kind === 'AIRPORT') this.ground(sc, '#C9C2AE')
    else this.yardGround(sc, kind)
    if (twin) {
      model.scale.setScalar(0.72)
      model.position.set(-0.95, 0, -0.15)
      const m2 = this.stageModel('CUSTOMS_X', 0)
      m2.scale.setScalar(0.72)
      m2.position.set(0.95, 0, -0.15)
      root.add(m2)
      this.borderLine(sc, twin)
    }
    const look = LOOKS[kind] || LOOKS.SITE
    this.nameBoard(sc, spec.name, '#0F3B57', look.board[0], look.board[1])
    st.yaw = twin ? 0.2 : 0.55
    st.pitch = 0.5
    st.want.set(look.x, 0.35, 0.35)
    const type = cargo.length && cargo.every(c => c.mode === 'SEA') ? 'GBOX' : 'GPAL'
    return yardSlots(look.yard, type)
  }
  /** Land, sea and a ship at the quay */
  private quayside(st: Stage) {
    const T = this.T
    const { root, scene: sc } = st
    const land = new T.Mesh(
      new T.PlaneGeometry(80, 40),
      new T.MeshStandardMaterial({ color: '#B9B4A6', roughness: 0.95 }),
    )
    land.rotation.x = -Math.PI / 2
    land.position.set(0, 0, 0.56 - 20)
    land.receiveShadow = true
    sc.add(land)
    this.stageSea(st, false, -0.08, 0.56)
    const ship = this.stageModel('VESSEL', 1)
    ship.rotation.y = Math.PI / 2
    ship.position.set(0.1, -0.06, 1.06)
    ship.scale.setScalar(0.92)
    ship.userData.bob = true
    root.add(ship)
  }
  private yardGround(sc: Scene, kind: string) {
    const T = this.T
    this.ground(sc, kind === 'CUSTOMS' ? '#D9CDAE' : '#CFC8B4')
    const yp = new T.Mesh(
      new T.BoxGeometry(1.9, 0.02, 1.15),
      new T.MeshStandardMaterial({ color: '#8E949A', roughness: 0.9 }),
    )
    yp.position.set(0.15, 0.01, 1.3)
    yp.receiveShadow = true
    sc.add(yp)
  }
  /** Two border posts with the line between their countries */
  private borderLine(sc: Scene, twin: string[]) {
    const T = this.T
    const box = (w: number, h: number, d: number, c: string, x: number, y: number, z: number) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color: c, roughness: 0.8 }))
      m.position.set(x, y, z)
      m.castShadow = h > 0.02
      m.receiveShadow = true
      sc.add(m)
      return m
    }
    box(7, 0.01, 0.3, '#4A4F55', 0, 0.006, 0.6)
    for (let i = 0; i < 14; i++) box(0.012, 0.004, 0.12, '#F4F4F4', -3.25 + i * 0.5, 0.013, 0.6)
    // the border itself: a red and white line across the land, with a pillar on each side of the road
    for (let i = 0; i < 28; i++) box(0.05, 0.006, 0.25, i % 2 ? '#FFFFFF' : '#B91C1C', 0, 0.016, -3.5 + i * 0.25)
    ;[0.36, 0.84].forEach(z => box(0.07, 0.22, 0.07, '#E5E7EB', 0, 0.11, z))
    // a barrier on each side, closed towards the line
    ;[-1, 1].forEach(sd => {
      box(0.05, 0.2, 0.05, '#374151', sd * 0.38, 0.1, 0.4)
      box(0.025, 0.025, 0.15, '#DC2626', sd * 0.38, 0.17, 0.5)
      box(0.025, 0.025, 0.15, '#FFFFFF', sd * 0.38, 0.17, 0.65)
      box(0.025, 0.025, 0.1, '#DC2626', sd * 0.38, 0.17, 0.77)
    })
    // flag board of each country on a pole
    ;[
      [-1, twin[1], '#B91C1C'],
      [1, twin[2], '#7F1D1D'],
    ].forEach(([sd, cc, bg]) => {
      const x = (sd as number) * 1.75
      box(0.02, 1.3, 0.02, '#D8DCE0', x, 0.65, -0.55)
      if (cc) this.decal(sc, String(cc), 0.3, 0.19, '#FFFFFF', String(bg), [x + (sd as number) * -0.16, 1.18, -0.55], 0)
    })
    this.nameBoard(sc, (twin[3] || twin[2] || '') + (twin[4] ? ' · ' + twin[4] : ''), '#7F1D1D', 1.3, 0.8)
  }
  /** A name board on two posts */
  private nameBoard(sc: Scene, text: string, color: string, x: number, z: number) {
    const T = this.T
    const post = new T.MeshStandardMaterial({ color: '#9AA3AB', metalness: 0.6, roughness: 0.35, envMap: this.env })
    ;[-0.42, 0.42].forEach(dx => {
      const m = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.36, 8), post)
      m.position.set(x + dx, 0.18, z)
      m.castShadow = true
      sc.add(m)
    })
    this.decal(sc, text, 1.0, 0.16, '#FFFFFF', color, [x, 0.38, z + 0.004], 0)
  }

  closeCloseUp() {
    this.turn++
    this.clear()
  }
  private clear() {
    const st = this.stage
    if (!st) return
    this.stage = null
    st.ov.remove()
    // free what the stage made; models and materials shared with the map stay
    const keepG = new Set<unknown>(),
      keepM = new Set<unknown>()
    Object.keys(this.geos).forEach(k => {
      const p = this.geos[k]
      MKS.forEach(m => p[m] && keepG.add(p[m]))
    })
    Object.keys(this.mats).forEach(k => keepM.add(this.mats[k]))
    st.scene.traverse(obj => {
      if (obj.userData.shared) return
      const o = obj as Obj3D & { geometry?: Geo; material?: Mat & { map?: Tex | null } }
      if (o.geometry && !keepG.has(o.geometry)) o.geometry.dispose()
      if (o.material && !keepM.has(o.material)) {
        if (o.material.map) o.material.map.dispose()
        o.material.dispose()
      }
    })
    st.skins.forEach(s => s.mats.forEach(m => m.dispose()))
    const bg = st.scene.background
    if (bg && 'dispose' in bg) bg.dispose()
  }

  /** New facts about the same scene: the mark stays, and the camera stays at the cargo if it was there */
  private markAgain(ref: string | null, before: Stage | null) {
    if (!ref) return
    if (before?.near) this.focusCargo(ref)
    else this.markCargo(ref)
  }

  /** Light up one shipment's cargo and dim the rest (null shows all); the camera stays where it is */
  markCargo(ref: string | null) {
    this.marked = ref
    const st = this.stage
    if (!st) return
    st.focus = ref
    // in a full yard a shipment stands behind and below others
    const faint = st.units.length > FULL ? 0.1 : 0.28
    const skins = st.skins.flatMap(s => [...s.mats.values()].map(m => [s.ref ?? ref, m] as const))
    ;[...Object.entries(st.mats), ...skins].forEach(([k, m]) => {
      const dim = !!ref && k !== ref
      const own = (m.userData.opacity as number | undefined) ?? 1 // the walls of a container are seen through
      m.transparent = dim || own < 1
      m.opacity = dim ? faint * own : own
      m.depthWrite = !m.transparent
      m.needsUpdate = true
    })
    if (st.chosen?.ref !== ref) st.chosen = undefined
    st.units.forEach(u => this.markUnit(st, u, !ref || u.ref === ref))
    markVehicle(st.vehicles, ref, st.chosen)
    this.markTags(st, ref)
  }
  private markTags({ tags, units }: Stage, ref: string | null) {
    const back = units.length > FULL ? '0.25' : '0.45'
    tags.forEach(tg => {
      tg.el.style.opacity = !ref || tg.ref === ref ? '1' : back
    })
  }
  /** The edges and the writing of a unit; those of other cargo would stand before the chosen one */
  private markUnit(st: Stage, { ref, at, edge, boards }: Stage['units'][number], seen: boolean) {
    if (boards) boards.visible = seen
    if (!edge) return
    edge.visible = seen
    const one = at != null && isChosen(st.chosen, { ref, at })
    if (edge.material instanceof this.T.LineBasicMaterial) edge.material.color.set(one ? '#FACC15' : '#FFFFFF')
  }

  /** The same, and the camera goes to the cargo (null: back to the whole scene) */
  focusCargo(ref: string | null) {
    this.markCargo(ref)
    const st = this.stage
    if (!st) return
    st.near = !!ref
    if (ref) {
      const us = st.units.filter(u => u.ref === ref)
      if (us.length) {
        const c = new this.T.Vector3()
        us.forEach(u => c.add(u.mesh.getWorldPosition(new this.T.Vector3())))
        c.multiplyScalar(1 / us.length)
        st.want.copy(c)
        st.dist = Math.min(st.dist, viewNow().cargo)
      }
    } else {
      st.want.copy(st.start)
      st.dist = Math.max(st.dist, st.home)
    }
  }

  /** What the variant codes of the vehicles mean */
  setVehicleNames(names: (code: string) => string[]) {
    nameVehicles(this.stage?.vehicles ?? [], names)
  }

  /** The timers of demurrage and storage under the name of each shipment; called every second while the close-up is open */
  setDays(days: Record<string, Clock[]>) {
    this.stage?.tags.forEach(tg => {
      const clocks = days[tg.ref] || []
      const key = clocks.map(c => c.color + c.words).join()
      // only the numbers change from one second to the next: the translated words stay as they are
      if (this.clocks.get(tg.days) !== key) {
        this.clocks.set(tg.days, key)
        tg.days.replaceChildren(...clocks.map(clockLine))
      }
      clocks.forEach((c, i) => {
        const n = tg.days.children[i].children[0]
        n.textContent = clockNumber(c)
      })
    })
  }

  private kitFor(kind: string, seed: number, vtype?: string | null) {
    const T = this.T
    const vt = vesselType(vtype)
    const k = kind === 'VESSEL' ? 'VESSEL' + vt + (seed % 4) : kind
    if (!this.geos[k])
      this.geos[k] =
        kind === 'VESSEL'
          ? shipKit(T, (seed % 4) + 1, vt)
          : kind === 'FLIGHT'
            ? planeKit(T)
            : kind === 'TRUCK'
              ? truckKit(T)
              : placeKit(T, kind)
    return this.geos[k]
  }
  /** The same model as on the map, with see-through hulls for planes and trailers. */
  private stageModel(kind: string, seed: number, vtype?: string | null) {
    const T = this.T
    const parts = this.kitFor(kind, seed, vtype)
    const g = new T.Group()
    MKS.forEach(m => {
      if (!parts[m]) return
      let mat = this.modelMat(m)
      if (m === 'shell') {
        if (!this.mats.s_shell)
          this.mats.s_shell = new T.MeshStandardMaterial({
            vertexColors: true,
            envMap: this.env,
            envMapIntensity: 1.3,
            roughness: 0.12,
            metalness: 0.15,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
            side: T.DoubleSide,
          })
        mat = this.mats.s_shell
      }
      if (kind === 'FLIGHT' && m === 'glass') return
      const mesh = new T.Mesh(parts[m], mat)
      mesh.castShadow = m !== 'glass' && m !== 'shell'
      mesh.receiveShadow = true
      if (m === 'shell') mesh.renderOrder = 3
      g.add(mesh)
    })
    if (kind !== 'VESSEL' && kind !== 'FLIGHT' && kind !== 'TRUCK') g.rotation.y = Math.PI
    return g
  }
  private stagePick(cx: number, cy: number) {
    const st = this.stage
    if (!st) return
    const T = this.T
    const r = this.renderer.domElement.getBoundingClientRect()
    const v = new T.Vector2(((cx - r.left) / r.width) * 2 - 1, (-(cy - r.top) / r.height) * 2 + 1)
    const rc = new T.Raycaster()
    rc.setFromCamera(v, st.cam)
    const hits = rc.intersectObjects(
      st.units.map(u => u.mesh),
      false,
    )
    // the shipment that is looked at shines through the cargo before it: a click on it is meant for it
    const hit = hits.find(h => st.near && h.object.userData.cargo === st.focus) ?? hits[0]
    const car = this.pickedVehicle(st, rc, cx, cy)
    const { cargo, at } = hit ? hit.object.userData : {}
    this.choose(st, car ?? (cargo ? { ref: cargo, at } : undefined))
  }
  /** The vehicle under the pointer, by its label or by its body */
  private pickedVehicle(st: Stage, rc: InstanceType<Three['Raycaster']>, cx: number, cy: number) {
    if (!st.vehicles.length) return undefined
    return (
      labelAt(st.vehicles, cx, cy) ?? vehicleAt(st.vehicles, st.carry, rc.intersectObjects(st.scene.children, true)[0])
    )
  }
  /** Goes to a shipment, or back to the whole scene when it was chosen already */
  private choose(st: Stage, one: Chosen | undefined) {
    const next = one && !isOpen(st, one) ? { ref: one.ref, at: one.at } : undefined
    st.chosen = next
    this.focusCargo(next ? next.ref : null)
    if (this.onCargo) this.onCargo(st.focus, next?.at)
  }
  /** Moves the picture aside for a panel that lies over it */
  private aside(cam: Camera, w: number, h: number) {
    const ox = this.stagePad && w > 700 ? this.stagePad / 2 : 0,
      oy = this.stagePadY ? Math.min(this.stagePadY, h * 0.6) / 2 : 0
    if (ox || oy) cam.setViewOffset(w, h, ox, oy, w, h)
    else if (cam.view) cam.clearViewOffset()
  }
  /** The haze stays behind the scene, however far the camera stands */
  private haze(st: Stage, away: number) {
    const fog = st.scene.fog
    if (!(fog instanceof this.T.Fog)) return
    fog.near = Math.max(12, away + 5)
    fog.far = fog.near + 22
  }
  private stageFrame(t: number, dt: number) {
    const st = this.stage!
    const T = this.T
    if (st.auto) st.yaw += dt * 0.1
    st.tgt.lerp(st.want, Math.min(1, dt * 4))
    showCloseUpLevel(st.dist)
    const cam = st.cam
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    this.aside(cam, w, h)
    const cp = Math.cos(st.pitch),
      sp = Math.sin(st.pitch)
    // tall, narrow screens (phones): step back so the whole model fits across
    const dd = st.dist * Math.max(1, Math.min(2.6, (1.3 * h) / Math.max(1, w)))
    this.haze(st, dd)
    cam.position.set(st.tgt.x + Math.sin(st.yaw) * cp * dd, st.tgt.y + sp * dd, st.tgt.z + Math.cos(st.yaw) * cp * dd)
    if (cam.position.y < 0.08) cam.position.y = 0.08
    cam.lookAt(st.tgt)
    st.anim.forEach(f => f(t, dt))
    st.root.children.forEach(c => {
      if (c.userData.bob) {
        c.position.y =
          (c.userData.y0 == null ? (c.userData.y0 = c.position.y) : c.userData.y0) + Math.sin(t * 1.3) * 0.015
        c.rotation.z = Math.sin(t * 0.9) * 0.012
        c.rotation.x = Math.sin(t * 0.7) * 0.006
      }
      if (c.userData.fly) {
        c.position.y = Math.sin(t * 0.8) * 0.03
        c.rotation.z = Math.sin(t * 0.4) * 0.03
      }
    })
    if (st.focus) {
      const glow = 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(t * 4))
      const lit = st.skins.filter(s => s.ref === st.focus).map(s => s.paint)
      ;[st.mats[st.focus], ...lit].forEach(m => m && (m.emissiveIntensity = glow))
    }
    // tags follow their cargo, pushed up when they would overlap
    const v = new T.Vector3()
    const pl: { x: number; y: number }[] = []
    // a tag with counts under its name is higher
    const gap = 24 + 20 * Math.max(0, ...st.tags.map(tg => tg.days.children.length))
    const order = st.tags.slice().sort((a, b) => (a.ref === st.focus ? -1 : 0) - (b.ref === st.focus ? -1 : 0))
    order.forEach(tg => {
      v.copy(tg.pos)
      st.carry.localToWorld(v)
      v.project(cam)
      if (v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1) {
        tg.el.style.display = 'none'
        return
      }
      const x = ((v.x + 1) / 2) * w
      let y = ((1 - v.y) / 2) * h
      for (let k = 0; k < 6 && pl.some(p => Math.abs(p.x - x) < 120 && Math.abs(p.y - y) < gap); k++) y -= gap + 2
      pl.push({ x, y })
      tg.el.style.display = 'block'
      tg.el.style.zIndex = tg.ref === st.focus ? '5' : '1'
      tg.el.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
    })
    placeLabels(st.vehicles, st.carry, cam, [w, h], [w > 700 ? w - this.stagePad : w, h - this.stagePadY])
    this.renderer.render(st.scene, cam)
  }

  private resize() {
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    if (this.stage) {
      this.stage.cam.aspect = w / h
      this.stage.cam.updateProjectionMatrix()
    }
  }

  // ---------- input: turn, tilt and zoom the close-up, tap cargo to light it up ----------
  private handlers: [EventTarget, string, EventListener][] = []
  private on<E extends Event>(t: EventTarget, ev: string, fn: (e: E) => void, opt?: AddEventListenerOptions) {
    const h = fn as EventListener
    t.addEventListener(ev, h, opt)
    this.handlers.push([t, ev, h])
  }
  private unbind() {
    this.handlers.forEach(h => h[0].removeEventListener(h[1], h[2]))
    this.handlers = []
  }
  private bindInput() {
    const c = this.renderer.domElement
    const ptrs: Record<number, { x: number; y: number }> = {}
    let start: { x: number; y: number; moved: boolean } | null = null
    let pinch = 0,
      pinchAng = 0
    this.on(c, 'contextmenu', (e: Event) => e.preventDefault())
    this.on(c, 'pointerdown', (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId)
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY }
      const ids = Object.keys(ptrs)
      if (ids.length === 1) start = { x: e.clientX, y: e.clientY, moved: false }
      if (this.stage) this.stage.auto = false
      if (ids.length === 2) {
        const a = ptrs[+ids[0]],
          b = ptrs[+ids[1]]
        pinch = Math.hypot(a.x - b.x, a.y - b.y)
        pinchAng = Math.atan2(b.y - a.y, b.x - a.x)
        if (start) start.moved = true
      }
    })
    this.on(c, 'pointermove', (e: PointerEvent) => {
      const p = ptrs[e.pointerId]
      if (!p) return
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y
      p.x = e.clientX
      p.y = e.clientY
      const st = this.stage
      if (!st) return
      const ids = Object.keys(ptrs)
      if (ids.length === 2) {
        const a = ptrs[+ids[0]],
          b = ptrs[+ids[1]]
        const d = Math.hypot(a.x - b.x, a.y - b.y),
          ang = Math.atan2(b.y - a.y, b.x - a.x)
        if (pinch > 0) this.stageZoom(pinch / d)
        st.yaw -= ang - pinchAng
        pinch = d
        pinchAng = ang
        return
      }
      if (!start) return
      if (Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) > 5) start.moved = true
      st.yaw -= dx * 0.008
      st.pitch = Math.max(0.04, Math.min(1.45, st.pitch + dy * 0.006))
    })
    const up = (e: PointerEvent) => {
      const was = start
      delete ptrs[e.pointerId]
      if (!Object.keys(ptrs).length) {
        if (was && !was.moved && e.type === 'pointerup' && this.stage) this.stagePick(e.clientX, e.clientY)
        start = null
        pinch = 0
      }
    }
    this.on(c, 'pointerup', up)
    this.on(c, 'pointercancel', up)
    this.on(
      c,
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault()
        if (!this.stage) return
        this.stage.auto = false
        this.stageZoom(Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0012)))
      },
      { passive: false },
    )
  }
  private stageZoom(f: number) {
    const st = this.stage!
    if (f > 1 && st.dist >= st.maxD - 0.01) {
      if (++st.out >= 4 && this.onZoomOut) {
        st.out = 0
        this.onZoomOut()
      }
      return
    }
    st.out = 0
    st.dist = Math.max(st.minD, Math.min(st.maxD, st.dist * f))
  }
}
