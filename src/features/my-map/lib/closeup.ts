// My MAP close-up: one ship, plane, truck or site with its cargo, drawn with three.js (loaded on first use).
// All models are built from simple shapes in world3d-models.ts.
import { rnd } from './world3d-geo'
import { M, MKS, merge, part, placeKit, planeKit, shipKit, truckKit, vesselType, type MK } from './world3d-models'

/** One shipment's cargo in the close-up: its colour, tag text and how many units (containers, ULDs, pallets) to draw. */
type W3CargoItem = { ref: string; color: string; label: string; units: number; mode?: string }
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
  vtype?: string | null
}

/** three.js, loaded once */
export function loadThree(): Promise<any> {
  const w = window as any
  if (w.THREE) return Promise.resolve(w.THREE)
  // @ts-expect-error three ships no type file
  return import(/* webpackChunkName: "three" */ 'three').then((m: any) => (w.THREE = m))
}

type Stage = {
  spec: W3CloseUp
  scene: any
  cam: any
  root: any
  carry: any
  yaw: number
  pitch: number
  dist: number
  minD: number
  maxD: number
  tgt: any
  want: any
  auto: boolean
  ov: HTMLDivElement
  tags: { ref: string; el: HTMLDivElement; pos: any }[]
  units: { ref: string; mesh: any; edge: any }[]
  mats: Record<string, any>
  focus: string | null
  home: number
  anim: ((t: number, dt: number) => void)[]
  out: number
}
/** A profile (x, y) pushed along z into a solid of length d centred on z = 0. */
function prism(T: any, pts: [number, number][], d: number) {
  const s = new T.Shape()
  pts.forEach((p, i) => {
    if (i === 0) s.moveTo(p[0], p[1])
    else s.lineTo(p[0], p[1])
  })
  const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false })
  g.translate(0, 0, -d / 2)
  return g
}

export class CloseUpStage {
  private T: any
  private el: HTMLElement
  private renderer: any
  private env: any = null
  private geos: Record<string, any> = {}
  private mats: Record<string, any> = {}
  private raf = 0
  private alive = true
  private t0 = performance.now()
  private last = 0
  private ro: any
  onZoomOut: (() => void) | null = null
  onCargo: ((ref: string | null) => void) | null = null

  constructor(el: HTMLElement, THREE: any) {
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
      if (document.hidden || !this.stage) return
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
      Object.keys(p).forEach(m => p[m] && p[m].dispose && p[m].dispose())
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

  private modelMat(m: MK, faded = false) {
    const T = this.T,
      key = 'm_' + m + (faded ? '_f' : '')
    if (!this.mats[key]) {
      const o: any = { vertexColors: true, envMap: this.env, roughness: 0.55, metalness: 0.08, envMapIntensity: 0.7 }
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

  private stage: Stage | null = null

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

  openCloseUp(spec: W3CloseUp) {
    const T = this.T
    const prev = this.stage
    const keep =
      prev && prev.spec.key === spec.key && prev.spec.kind === spec.kind
        ? { yaw: prev.yaw, pitch: prev.pitch, dist: prev.dist, auto: prev.auto }
        : null
    const focus = prev && keep ? prev.focus : null
    this.closeCloseUp()
    const kind = spec.kind
    const underway = spec.state === 'UNDERWAY'
    const air = kind === 'FLIGHT' && underway
    const sc = new T.Scene()
    const top = air ? '#2F7FD0' : '#6FA8DC',
      hor = air ? '#D6ECFA' : '#EAF3F8'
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
      dist: 4.4,
      minD: 1.1,
      maxD: 12,
      tgt: new T.Vector3(0, 0.4, 0),
      want: new T.Vector3(0, 0.4, 0),
      auto: true,
      carry: root,
      ov: document.createElement('div'),
      tags: [],
      units: [],
      mats: {},
      focus: null,
      home: 4.4,
      anim: [],
      out: 0,
    }
    st.ov.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'
    this.el.appendChild(st.ov)

    // the model itself
    const twin =
      kind === 'CUSTOMS' && spec.type === 'place' && spec.sub && spec.sub.indexOf('TWIN|') === 0
        ? spec.sub.split('|')
        : null
    const model = this.stageModel(twin ? 'CUSTOMS_X' : kind, spec.seed || 0, spec.vtype)
    root.add(model)
    // cargo and names move with ships and planes
    if (kind === 'VESSEL' || kind === 'FLIGHT') st.carry = model
    const carry = st.carry
    const slots: { p: number[]; type: string }[] = []
    const ground = (color: string, y = 0) => {
      const g = new T.Mesh(
        new T.CircleGeometry(40, 64),
        new T.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 }),
      )
      g.rotation.x = -Math.PI / 2
      g.position.y = y
      g.receiveShadow = true
      sc.add(g)
      return g
    }
    if (kind === 'VESSEL') {
      this.stageSea(st, underway, 0.05)
      model.userData.bob = true
      const s: number[][] = this.kitFor('VESSEL', spec.seed || 0, spec.vtype).slots || []
      s.forEach(p => slots.push({ p: [p[0], p[1], p[2]], type: 'BOX' }))
      this.decal(carry, spec.name.toUpperCase(), 0.9, 0.1, '#FFFFFF', null, [0.437, 0.23, -0.1], Math.PI / 2)
      this.decal(carry, spec.name.toUpperCase(), 0.9, 0.1, '#FFFFFF', null, [-0.437, 0.23, -0.1], -Math.PI / 2)
      this.decal(carry, spec.name.toUpperCase(), 0.56, 0.075, '#FFFFFF', null, [0, 0.25, 1.257], 0)
      st.yaw = 2.3
      st.dist = 4.6
      st.want.set(0, 0.45, 0)
    } else if (kind === 'FLIGHT') {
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
      if (air) {
        this.stageClouds(st)
        model.userData.fly = true
      } else {
        root.position.y = 0.55
        this.gear(root)
        ground('#9CA3AB')
        this.apronLines(sc)
      }
      st.yaw = 2.0
      st.pitch = 0.32
      st.dist = 4.0
      st.want.set(0, root.position.y, -0.1)
    } else if (kind === 'TRUCK') {
      for (let i = 0; i < 7; i++)
        [-1, 1].forEach(sd => slots.push({ p: [sd * 0.15, 0.29, -0.42 + i * 0.205], type: 'PAL' }))
      const txt = (spec.sub || spec.name).toUpperCase()
      this.decal(root, txt, 1.2, 0.12, '#1D4E89', null, [0.343, 0.72, 0.24], Math.PI / 2)
      this.decal(root, txt, 1.2, 0.12, '#1D4E89', null, [-0.343, 0.72, 0.24], -Math.PI / 2)
      ground('#D8C9A6')
      this.stageRoad(st, underway)
      st.yaw = 2.2
      st.dist = 3.4
      st.want.set(0, 0.45, 0)
    } else {
      // a place: the building, a yard with the cargo, and a name board
      let yard = { x: -0.6, z: 0.95, cols: 6, rows: 3, dx: 0.3, dz: 0.34 }
      if (kind === 'PORT') {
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
        yard = { x: 1.2, z: -0.95, cols: 4, rows: 5, dx: 0.3, dz: 0.34 }
      } else if (kind === 'AIRPORT') {
        ground('#C9C2AE')
        yard = { x: 1.35, z: -0.7, cols: 4, rows: 5, dx: 0.3, dz: 0.32 }
      } else {
        ground(kind === 'CUSTOMS' ? '#D9CDAE' : '#CFC8B4')
        const yp = new T.Mesh(
          new T.BoxGeometry(1.9, 0.02, 1.15),
          new T.MeshStandardMaterial({ color: '#8E949A', roughness: 0.9 }),
        )
        yp.position.set(0.15, 0.01, 1.3)
        yp.receiveShadow = true
        sc.add(yp)
      }
      const mode = spec.cargo.length && spec.cargo.every(c => c.mode === 'SEA') ? 'BOX' : 'MIX'
      for (let r = 0; r < yard.rows; r++)
        for (let c = 0; c < yard.cols; c++) {
          const p = [yard.x + c * yard.dx, 0.02, yard.z + r * yard.dz]
          slots.push({ p, type: mode === 'BOX' ? 'GBOX' : 'GPAL' })
        }
      if (twin) {
        model.scale.setScalar(0.72)
        model.position.set(-0.95, 0, -0.15)
        const m2 = this.stageModel('CUSTOMS_X', 0)
        m2.scale.setScalar(0.72)
        m2.position.set(0.95, 0, -0.15)
        root.add(m2)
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
          if (cc)
            this.decal(sc, String(cc), 0.3, 0.19, '#FFFFFF', String(bg), [x + (sd as number) * -0.16, 1.18, -0.55], 0)
        })
        // the other side's name board
        const pm = new T.MeshStandardMaterial({ color: '#9AA3AB', metalness: 0.6, roughness: 0.35, envMap: this.env })
        ;[-0.42, 0.42].forEach(dx => {
          const m = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.36, 8), pm)
          m.position.set(1.3 + dx, 0.18, 0.8)
          m.castShadow = true
          sc.add(m)
        })
        this.decal(
          sc,
          (twin[3] || twin[2] || '') + (twin[4] ? ' · ' + twin[4] : ''),
          1.0,
          0.16,
          '#FFFFFF',
          '#7F1D1D',
          [1.3, 0.38, 0.804],
          0,
        )
      }
      // name board on two posts
      const bx = kind === 'PORT' || kind === 'AIRPORT' ? -1.15 : -1.3,
        bz = kind === 'PORT' ? 0.2 : kind === 'AIRPORT' ? 0.95 : 0.8
      const post = new T.MeshStandardMaterial({ color: '#9AA3AB', metalness: 0.6, roughness: 0.35, envMap: this.env })
      ;[-0.42, 0.42].forEach(dx => {
        const m = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.36, 8), post)
        m.position.set(bx + dx, 0.18, bz)
        m.castShadow = true
        sc.add(m)
      })
      this.decal(sc, spec.name, 1.0, 0.16, '#FFFFFF', '#0F3B57', [bx, 0.38, bz + 0.004], 0)
      st.yaw = twin ? 0.2 : 0.55
      st.pitch = 0.5
      st.dist = twin ? 6.2 : kind === 'OFFICE' ? 5.2 : 4.8
      st.want.set(kind === 'PORT' || kind === 'AIRPORT' ? 0.4 : 0, 0.35, 0.35)
    }
    this.placeCargo(st, slots, kind)
    st.home = st.dist
    if (keep) {
      st.yaw = keep.yaw
      st.pitch = keep.pitch
      st.dist = keep.dist
      st.auto = keep.auto
    }
    st.tgt.copy(st.want)
    this.stage = st
    this.resize()
    if (focus) this.focusCargo(focus)
  }

  closeCloseUp() {
    const st = this.stage
    if (!st) return
    this.stage = null
    st.ov.remove()
    // free what the stage made; models and materials shared with the map stay
    const keepG = new Set<any>(),
      keepM = new Set<any>()
    Object.keys(this.geos).forEach(k => {
      const p = this.geos[k]
      Object.keys(p).forEach(m => keepG.add(p[m]))
    })
    Object.keys(this.mats).forEach(k => keepM.add(this.mats[k]))
    st.scene.traverse((o: any) => {
      if (o.geometry && !keepG.has(o.geometry)) o.geometry.dispose()
      if (o.material && !keepM.has(o.material)) {
        if (o.material.map) o.material.map.dispose()
        o.material.dispose()
      }
    })
    if (st.scene.background && st.scene.background.dispose) st.scene.background.dispose()
  }

  /** Light up one shipment's cargo and dim the rest (null shows all). */
  focusCargo(ref: string | null) {
    const st = this.stage
    if (!st) return
    st.focus = ref
    Object.keys(st.mats).forEach(k => {
      const m = st.mats[k],
        dim = !!ref && k !== ref
      m.transparent = dim
      m.opacity = dim ? 0.28 : 1
      m.depthWrite = !dim
      m.needsUpdate = true
    })
    st.units.forEach(u => {
      if (u.edge) u.edge.visible = !ref || u.ref === ref
    })
    if (ref) {
      const us = st.units.filter(u => u.ref === ref)
      if (us.length) {
        const c = new this.T.Vector3()
        us.forEach(u => c.add(u.mesh.getWorldPosition(new this.T.Vector3())))
        c.multiplyScalar(1 / us.length)
        st.want.copy(c)
        st.dist = Math.min(st.dist, this.stageNear(st.spec.kind))
      }
    } else {
      st.want.copy(this.stageHome(st))
      st.dist = Math.max(st.dist, st.home)
    }
    st.tags.forEach(tg => {
      tg.el.style.opacity = !ref || tg.ref === ref ? '1' : '0.45'
    })
  }

  private stageNear(kind: string) {
    return kind === 'FLIGHT' ? 2.0 : kind === 'TRUCK' ? 2.2 : 2.8
  }
  private stageHome(st: Stage) {
    const T = this.T,
      k = st.spec.kind
    if (k === 'VESSEL') return new T.Vector3(0, 0.45, 0)
    if (k === 'FLIGHT') return new T.Vector3(0, st.root.position.y, -0.1)
    if (k === 'TRUCK') return new T.Vector3(0, 0.45, 0)
    return new T.Vector3(k === 'PORT' || k === 'AIRPORT' ? 0.4 : 0, 0.35, 0.35)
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
  private gradientTex(top: string, hor: string) {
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
  private decal(
    parent: any,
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
  private stageSea(st: Stage, moving: boolean, y: number, fromZ?: number) {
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
  private stageClouds(st: Stage) {
    const T = this.T
    const r = rnd(11)
    const parts: any[] = []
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
  private stageRoad(st: Stage, moving: boolean) {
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
  private apronLines(sc: any) {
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
  private gear(root: any) {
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
  /** Cargo units: the shipments' own units in their colours, the rest of the load in plain colours. */
  private placeCargo(st: Stage, slots: { p: number[]; type: string }[], kind: string) {
    const T = this.T
    const geo: Record<string, any> = {}
    const shape = (type: string) => {
      if (geo[type]) return geo[type]
      let g: any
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
    const pallet = new T.BoxGeometry(0.26, 0.04, 0.19)
    pallet.translate(0, 0.02, 0)
    const palMat = new T.MeshStandardMaterial({ color: '#A57A4B', roughness: 0.9 })
    const plainCols =
      kind === 'FLIGHT' ? ['#AEB6BF', '#C3CAD1', '#9AA3AD'] : ['#C8A46E', '#BF9960', '#D2B07A', '#B8C0C8']
    const plain: any[] = plainCols.map(
      c =>
        new T.MeshStandardMaterial({
          color: c,
          roughness: 0.75,
          metalness: c[1] === 'A' || c[1] === '9' ? 0.4 : 0,
          envMap: this.env,
          envMapIntensity: 0.5,
        }),
    )
    const units: string[] = []
    st.spec.cargo.forEach(c => {
      for (let i = 0; i < Math.max(1, c.units); i++) units.push(c.ref)
    })
    const free = slots.slice()
    const used: { slot: { p: number[]; type: string }; ref: string | null }[] = []
    units.forEach(ref => {
      const s = free.shift()
      if (s) used.push({ slot: s, ref })
    })
    // the rest of the hold or yard is partly full with other cargo (ships already carry their own stacks)
    if (kind !== 'VESSEL') {
      const r = rnd(units.length + 3)
      free.forEach(s => {
        if (r() < (kind === 'FLIGHT' || kind === 'TRUCK' ? 0.55 : 0.35)) used.push({ slot: s, ref: null })
      })
    }
    const pos = new T.Vector3()
    used.forEach((u, n) => {
      const c = u.ref ? st.spec.cargo.find(x => x.ref === u.ref) : null
      let type = u.slot.type
      if (type === 'GPAL' && c && c.mode === 'SEA') type = 'GBOX'
      let mat: any
      if (c) {
        if (!st.mats[c.ref])
          st.mats[c.ref] = new T.MeshStandardMaterial({
            color: c.color,
            emissive: c.color,
            emissiveIntensity: 0.22,
            roughness: 0.45,
            metalness: 0.1,
            envMap: this.env,
            envMapIntensity: 0.6,
          })
        mat = st.mats[c.ref]
      } else mat = plain[n % plain.length]
      const g = new T.Group()
      g.position.set(u.slot.p[0], u.slot.p[1], u.slot.p[2])
      if (type === 'BOX' && c) g.position.y += 0.002
      const mesh = new T.Mesh(shape(type), mat)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData.cargo = c ? c.ref : null
      g.add(mesh)
      if (type === 'PAL' || type === 'GPAL') {
        const p = new T.Mesh(pallet, palMat)
        p.castShadow = true
        p.receiveShadow = true
        g.add(p)
      }
      let edge: any = null
      if (c) {
        edge = new T.LineSegments(
          new T.EdgesGeometry(shape(type)),
          new T.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.9 }),
        )
        edge.userData.own = true
        g.add(edge)
      }
      st.carry.add(g)
      if (c) st.units.push({ ref: c.ref, mesh, edge })
    })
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
          ch => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as any)[ch],
        )
      el.innerHTML =
        `<div style="display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.95);border-radius:999px;padding:3px 9px 3px 4px;box-shadow:0 2px 8px rgba(0,0,0,.3);font:600 11px/1.2 'Poppins',sans-serif;color:#0F172A;border:2px solid ${c.color}">` +
        `<span style="width:14px;height:14px;border-radius:4px;background:${c.color}"></span><b translate="no">${esc(c.ref)}</b><span translate="no" style="color:#475569">${esc(c.label)}</span></div>` +
        `<div style="width:2px;height:16px;background:${c.color};margin:0 auto"></div>`
      el.addEventListener('click', e => {
        e.stopPropagation()
        this.focusCargo(this.stage && this.stage.focus === c.ref ? null : c.ref)
        if (this.onCargo) this.onCargo(this.stage ? this.stage.focus : null)
      })
      st.ov.appendChild(el)
      const top = new T.Box3().setFromObject(u.mesh)
      st.tags.push({ ref: c.ref, el, pos: st.carry.worldToLocal(new T.Vector3(pos.x, top.max.y + 0.02, pos.z)) })
    })
  }
  private stagePick(cx: number, cy: number) {
    const st = this.stage
    if (!st) return
    const T = this.T
    const r = this.renderer.domElement.getBoundingClientRect()
    const v = new T.Vector2(((cx - r.left) / r.width) * 2 - 1, (-(cy - r.top) / r.height) * 2 + 1)
    const rc = new T.Raycaster()
    rc.setFromCamera(v, st.cam)
    const hit = rc.intersectObjects(
      st.units.map(u => u.mesh),
      false,
    )[0]
    const ref = hit ? hit.object.userData.cargo : null
    this.focusCargo(ref && st.focus !== ref ? ref : null)
    if (this.onCargo) this.onCargo(st.focus)
  }
  private stageFrame(t: number, dt: number) {
    const st = this.stage!
    const T = this.T
    if (st.auto) st.yaw += dt * 0.1
    st.tgt.lerp(st.want, Math.min(1, dt * 4))
    const cam = st.cam
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    const ox = this.stagePad && w > 700 ? this.stagePad / 2 : 0,
      oy = this.stagePadY ? Math.min(this.stagePadY, h * 0.6) / 2 : 0
    if (ox || oy) cam.setViewOffset(w, h, ox, oy, w, h)
    else if (cam.view) cam.clearViewOffset()
    const cp = Math.cos(st.pitch),
      sp = Math.sin(st.pitch)
    // tall, narrow screens (phones): step back so the whole model fits across
    const dd = st.dist * Math.max(1, Math.min(2.6, (1.3 * h) / Math.max(1, w)))
    cam.position.set(st.tgt.x + Math.sin(st.yaw) * cp * dd, st.tgt.y + sp * dd, st.tgt.z + Math.cos(st.yaw) * cp * dd)
    if (cam.position.y < 0.08) cam.position.y = 0.08
    cam.lookAt(st.tgt)
    st.anim.forEach(f => f(t, dt))
    st.root.children.forEach((c: any) => {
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
      const m = st.mats[st.focus]
      if (m) m.emissiveIntensity = 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(t * 4))
    }
    // tags follow their cargo, pushed up when they would overlap
    const v = new T.Vector3()
    const pl: { x: number; y: number }[] = []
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
      for (let k = 0; k < 6 && pl.some(p => Math.abs(p.x - x) < 120 && Math.abs(p.y - y) < 24); k++) y -= 26
      pl.push({ x, y })
      tg.el.style.display = 'block'
      tg.el.style.zIndex = tg.ref === st.focus ? '5' : '1'
      tg.el.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
    })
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
  private handlers: [any, string, any][] = []
  private on(t: any, ev: string, fn: any, opt?: any) {
    t.addEventListener(ev, fn, opt)
    this.handlers.push([t, ev, fn])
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
