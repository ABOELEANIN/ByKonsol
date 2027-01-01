// The close-up of My MAP: what stands on the stage, whose cargo is lit, and that nothing is left behind when it closes.
// three.js is the real one; only the part that needs a graphics card, and the page around it, are stand-ins.
import { existsSync, readFileSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CloseUpStage, loadThree, type W3CloseUp } from '@/features/my-map/lib/closeup'
import { modelNames, type ModelSource, type RealModel } from '@/features/my-map/lib/realModels'
import { shareSlots, type Stage } from '@/features/my-map/lib/closeupScene'
import type { Three } from '@/features/my-map/lib/three-types'

/** An element that keeps its children and can be clicked: enough of a page for the stage */
class El extends EventTarget {
  children: El[] = []
  parent: El | null = null
  style: Record<string, string> = {}
  innerHTML = ''
  clientWidth = 1000
  clientHeight = 500
  width = 0
  height = 0
  appendChild(c: El) {
    c.parent = this
    this.children.push(c)
  }
  textContent = ''
  append(...all: (El | string)[]) {
    for (const c of all) if (typeof c !== 'string') this.appendChild(c)
  }
  replaceChildren(...all: El[]) {
    this.children = []
    this.append(...all)
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this)
  }
  setPointerCapture() {}
  getBoundingClientRect = () => ({ left: 0, top: 0, width: this.clientWidth, height: this.clientHeight })
  getContext = () => {
    const pen: Record<string, unknown> = { measureText: (t: string) => ({ width: t.length * 40 }) }
    for (const does of ['fillRect', 'strokeRect', 'fillText']) pen[does] = () => {}
    pen.createLinearGradient = () => ({ addColorStop() {} })
    return pen
  }
}

let drawn: THREE.Scene[]
let next: ((now: number) => void) | null
let gone: string[]
let clock: number

class Renderer {
  domElement = new El()
  shadowMap = {}
  setPixelRatio() {}
  setSize() {}
  render(scene: THREE.Scene, cam: THREE.Camera) {
    scene.updateMatrixWorld()
    cam.updateMatrixWorld()
    drawn.push(scene)
  }
  dispose() {
    gone.push('renderer')
  }
  forceContextLoss() {}
}
class Reflections {
  fromScene = () => ({ texture: new THREE.Texture() })
  dispose() {}
}
const T = { ...THREE, WebGLRenderer: Renderer, PMREMGenerator: Reflections } as unknown as Three

beforeEach(() => {
  drawn = []
  gone = []
  next = null
  clock = performance.now()
  const watcher = class {
    observe() {}
    disconnect() {
      gone.push('watcher')
    }
  }
  vi.stubGlobal('window', { devicePixelRatio: 2, ResizeObserver: watcher })
  vi.stubGlobal('document', {
    ...{ createElement: () => new El(), createElementNS: () => new El(), hidden: false },
    documentElement: { lang: 'en' },
  })
  vi.stubGlobal('requestAnimationFrame', (f: (now: number) => void) => ((next = f), 1))
  vi.stubGlobal('cancelAnimationFrame', () => (next = null))
})
afterEach(() => vi.unstubAllGlobals())

/** The stage is private to the class; the tests look at it to know what is drawn. */
const stageOf = (s: CloseUpStage) => (s as unknown as { stage: Stage | null }).stage!
const open = (spec: Partial<W3CloseUp> = {}) => {
  const box = new El()
  const view = new CloseUpStage(box as unknown as HTMLElement, T)
  const all: W3CloseUp = { type: 'carrier', key: 'k', kind: 'VESSEL', name: 'Nile Star', cargo: [], ...spec }
  view.openCloseUp(all)
  return { box, view, spec: all, canvas: box.children[0], stage: () => stageOf(view) }
}
const cargo = (ref: string, units: number, mode = 'SEA') => ({
  ref,
  units,
  mode,
  color: '#22C55E',
  label: ref + ' & co',
})
const frames = (n: number, ms = 16) => {
  for (let i = 0; i < n; i++) next?.((clock += ms))
}
const pointer = (canvas: El, type: string, x: number, y: number, id = 1) =>
  canvas.dispatchEvent(Object.assign(new Event(type), { pointerId: id, clientX: x, clientY: y }))
const wheel = (canvas: El, deltaY: number) =>
  canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaMode: 0 }))
const unitsOf = (s: Stage, ref: string) => s.units.filter(u => u.ref === ref).length

describe('places for the cargo', () => {
  it('everybody on board gets a place, and the largest gives way first', () => {
    expect(shareSlots([2, 3], 14)).toEqual([2, 3])
    expect(shareSlots([40, 2, 1], 14)).toEqual([11, 2, 1])
    expect(shareSlots([0], 14)).toEqual([1])
    expect(shareSlots([5, 5, 5], 2)).toEqual([1, 1, 1])
    expect(shareSlots([], 14)).toEqual([])
  })
  it('a full truck still shows the small shipment behind the large one, with its name', () => {
    const { stage } = open({ kind: 'TRUCK', cargo: [cargo('BIG', 40, 'ROAD'), cargo('SMALL', 1, 'ROAD')] })
    expect([unitsOf(stage(), 'BIG'), unitsOf(stage(), 'SMALL')]).toEqual([13, 1])
    expect(stage().tags.map(t => t.ref)).toEqual(['BIG', 'SMALL'])
    expect(stage().tags[0].el.innerHTML).toContain('BIG &amp; co')
  })
  it('the timers of the port stand under the name of their shipment and change while it is open', () => {
    const { view, stage } = open({ type: 'place', kind: 'PORT', cargo: [cargo('A-1', 2), cargo('B-2', 1)] })
    const under = (i: number) =>
      (stage().tags[i].days as unknown as El).children.map(l => l.children.map(c => c.textContent).join(' '))
    const clock = (sec: number, words: string) => ({
      color: '#EF4444',
      ms: sec * 1000,
      running: true,
      days: null,
      words,
    })
    view.setDays({ 'A-1': [clock(3 * 86400, 'in demurrage')] })
    expect([under(0), under(1)]).toEqual([['3 d 00:00:00 in demurrage'], []])
    const words = (stage().tags[0].days as unknown as El).children[0].children[1]
    view.setDays({ 'A-1': [clock(3 * 86400 + 1, 'in demurrage')] })
    expect(under(0)).toEqual(['3 d 00:00:01 in demurrage'])
    expect((stage().tags[0].days as unknown as El).children[0].children[1]).toBe(words)
    frames(2)
    view.setDays({ 'B-2': [clock(5, 'in storage')] })
    expect([under(0), under(1)]).toEqual([[], ['00:00:05 in storage']])
  })
})

describe('the stage', () => {
  it.each([
    ['VESSEL', { state: 'UNDERWAY', vtype: 'Container Ship' }],
    ['VESSEL', { state: 'MOORED', vtype: 'Tanker' }],
    ['FLIGHT', { state: 'UNDERWAY' }],
    ['FLIGHT', { state: 'LANDED' }],
    ['TRUCK', { state: 'UNDERWAY', sub: 'Carrier' }],
    ['PORT', { type: 'place' as const }],
    ['AIRPORT', { type: 'place' as const }],
    ['CUSTOMS', { type: 'place' as const }],
    ['CUSTOMS', { type: 'place' as const, sub: 'TWIN|EG|LY|Customs|Salloum' }],
    ['OFFICE', { type: 'place' as const }],
    ['WAREHOUSE', { type: 'place' as const }],
  ])('%s %o is drawn with its cargo, and everything has a place', (kind, more) => {
    const { stage } = open({ kind, ...more, cargo: [cargo('A', 2), cargo('B', 1, 'AIR')] })
    frames(4)
    expect(drawn).toHaveLength(4)
    // ships, planes and trucks open at 7, ports and sites at 12, and both can go further (owner, 27 December 2026)
    expect([stage().dist, stage().maxD]).toEqual('type' in more ? [12, 18] : [7, 12])
    expect([unitsOf(stage(), 'A'), unitsOf(stage(), 'B')]).toEqual([2, 1])
    stage().scene.updateMatrixWorld(true)
    stage().scene.traverse(o => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true))
    expect(stage().cam.position.y).toBeGreaterThan(0)
  })

  it('a shipment that is lit dims the others and brings the view nearer; the same again shows all', () => {
    const { view, stage } = open({ cargo: [cargo('A', 2), cargo('B', 1)] })
    const seen: (string | null)[] = []
    view.onCargo = ref => seen.push(ref)
    const far = stage().dist
    const tag = stage().tags[1].el as unknown as El
    tag.dispatchEvent(new Event('click'))
    expect([stage().mats.A.opacity, stage().mats.B.opacity]).toEqual([0.28, 1])
    expect([far, stage().dist]).toEqual([7, 3])
    expect(stage().tags.map(t => t.el.style.opacity)).toEqual(['0.45', '1'])
    frames(2)
    tag.dispatchEvent(new Event('click'))
    expect([stage().mats.A.opacity, stage().dist]).toEqual([1, far])
    expect(seen).toEqual(['B', null])
  })

  it('a scene opens as a whole with a shipment marked; a click on its cargo goes to it, the next one back', () => {
    const { view, spec, stage } = open({ cargo: [cargo('A', 1), cargo('B', 1)] })
    view.markCargo('B')
    expect([stage().mats.A.opacity, stage().focus, stage().dist]).toEqual([0.28, 'B', 7])
    view.openCloseUp({ ...spec, state: 'UNDERWAY' }) // new facts do not move the camera
    expect([stage().focus, stage().dist]).toEqual(['B', 7])
    const tag = stage().tags[1].el as unknown as El
    tag.dispatchEvent(new Event('click'))
    expect([stage().focus, stage().dist]).toEqual(['B', 3])
    stage().tags[1].el.dispatchEvent(new Event('click'))
    expect([stage().focus, stage().dist]).toEqual([null, 7])
  })

  it('a place opens at 12: cargo is still seen from 3, the next click goes back to 12, and the haze stays behind it', () => {
    const { canvas, stage } = open({ kind: 'PORT', type: 'place', cargo: [cargo('A', 1), cargo('B', 1)] })
    const haze = () => (stage().scene.fog as THREE.Fog).near
    frames(2)
    expect(haze()).toBeGreaterThan(12)
    const tag = stage().tags[1].el as unknown as El
    tag.dispatchEvent(new Event('click'))
    expect([stage().focus, stage().dist]).toEqual(['B', 3])
    tag.dispatchEvent(new Event('click'))
    expect([stage().focus, stage().dist]).toEqual([null, 12])
    wheel(canvas, 100)
    expect(stage().dist).toBeGreaterThan(12) // one turn of the wheel does not leave the scene
  })

  it('new facts about the same ship keep the view and the lit shipment; another ship starts anew', () => {
    const { box, view, spec, stage } = open({ cargo: [cargo('A', 1), cargo('B', 1)] })
    view.focusCargo('A')
    stage().yaw = 1
    view.openCloseUp({ ...spec, state: 'UNDERWAY' })
    expect([stage().yaw, stage().focus, stage().dist]).toEqual([1, 'A', 3])
    view.openCloseUp({ ...spec, key: 'other' })
    expect([stage().yaw, stage().focus]).toEqual([2.3, null])
    expect(box.children).toHaveLength(2) // the drawing, and the names of one ship only
  })
})

describe('turning and zooming', () => {
  it('a drag turns it and stops the slow turning; a second finger zooms', () => {
    const { canvas, stage } = open()
    const { yaw, pitch, dist } = stage()
    frames(3)
    expect(stage().yaw).toBeGreaterThan(yaw)
    pointer(canvas, 'pointerdown', 100, 100)
    const held = stage().yaw
    frames(3)
    expect(stage().yaw).toBe(held)
    pointer(canvas, 'pointermove', 200, 150)
    expect(stage().yaw).toBeCloseTo(held - 0.8)
    expect(stage().pitch).toBeCloseTo(pitch + 0.3)
    pointer(canvas, 'pointermove', 200, 5000)
    expect(stage().pitch).toBe(1.45) // never over the top
    pointer(canvas, 'pointerdown', 300, 5000, 2)
    pointer(canvas, 'pointermove', 400, 5000, 2)
    expect(stage().dist).toBeCloseTo(dist / 2)
    pointer(canvas, 'pointerup', 400, 5000, 2)
    pointer(canvas, 'pointercancel', 200, 5000)
    pointer(canvas, 'pointermove', 900, 100)
    expect(stage().pitch).toBe(1.45)
  })
  it('zooming out at the end leaves the close-up, zooming in has an end', () => {
    const { view, canvas, stage } = open()
    const left = vi.fn()
    view.onZoomOut = left
    wheel(canvas, -100_000)
    expect(stage().dist).toBe(stage().minD)
    wheel(canvas, 100_000)
    expect(stage().dist).toBe(stage().maxD)
    for (let i = 0; i < 3; i++) wheel(canvas, 100)
    expect(left).not.toHaveBeenCalled()
    wheel(canvas, 100)
    expect(left).toHaveBeenCalledTimes(1)
  })
  it('a tap on a container lights its shipment, a tap beside it shows all', () => {
    const { view, canvas, stage } = open({ cargo: [cargo('A', 1)] })
    const seen: (string | null)[] = []
    view.onCargo = ref => seen.push(ref)
    frames(1, 0)
    const s = stage()
    const at = s.units[0].mesh.getWorldPosition(new THREE.Vector3()).project(s.cam)
    const tap = (x: number, y: number) => {
      pointer(canvas, 'pointerdown', x, y)
      pointer(canvas, 'pointerup', x, y)
    }
    tap(((at.x + 1) / 2) * 1000, ((1 - at.y) / 2) * 500)
    tap(1, 1)
    expect(seen).toEqual(['A', null])
  })
})

it('closing takes everything away, and nothing is drawn after it', () => {
  const { box, view, canvas } = open({ cargo: [cargo('A', 1)] })
  frames(1)
  view.dispose()
  frames(3)
  wheel(canvas, 100)
  expect(drawn).toHaveLength(1)
  expect(box.children).toHaveLength(0)
  expect(view.closeUpOpen).toBe(false)
  expect(gone).toEqual(['watcher', 'renderer'])
})

it('the drawing library is loaded once', async () => {
  const first = await loadThree()
  expect(first.Scene).toBe(THREE.Scene)
  expect(await loadThree()).toBe(first)
})

describe('the real models', () => {
  const spec = (more: Partial<W3CloseUp>): W3CloseUp => ({
    ...{ type: 'carrier', key: 'k', kind: 'VESSEL', name: 'Nile Star', cargo: [cargo('A', 2)] },
    ...more,
  })
  const place = (kind: string, name: string, more: Partial<W3CloseUp> = {}) =>
    modelNames(spec({ type: 'place', kind, name, ...more }))[0]

  it('a carrier gets the model of its type', () => {
    const main = (more: Partial<W3CloseUp>) => modelNames(spec(more))[0]
    expect(main({ vtype: 'LNG Tanker' })).toBe('ship-tanker-gas')
    expect(main({ vtype: 'Crude Oil Tanker' })).toBe('ship-tanker-oil')
    expect(main({ vtype: 'Ro-Ro Cargo' })).toBe('ship-roro')
    expect(main({ vtype: null, seed: 1 })).toBe('ship-container-large')
    expect(main({ kind: 'FLIGHT', seed: 5 })).toBe('plane-freighter-twin')
  })

  it('a truck fits its load, and a small plane flies only what fits in it', () => {
    const load = (units: number, goods: string, pack?: 'CONTAINER' | 'BULK') => ({
      ...cargo('A', units, 'LAND'),
      goods,
      pack,
    })
    const truck = (...list: ReturnType<typeof load>[]) => modelNames(spec({ kind: 'TRUCK', seed: 1, cargo: list }))[0]
    expect(truck(load(2, 'Shirts', 'CONTAINER'))).toBe('truck-trcisb')
    expect(truck(load(1, 'Diesel', 'BULK'))).toBe('truck-trlbft')
    expect(truck(load(3, 'Frozen fish'))).toBe('truck-trtcrf')
    expect(truck(load(3, 'Steel coils'))).toBe('truck-trgcfb')
    expect(truck(load(1, 'Generator'))).toBe('truck-trhpld')
    expect(truck(load(1, 'Shirts'))).toBe('truck-vnsvcr')
    expect(truck(load(3, 'Shirts'))).toBe('truck-rtgcbx')
    expect(truck(load(6, 'Shirts'), load(2, 'Paint'))).toBe('truck-trgcdv')
    expect(truck()).toBe('truck-trgcdv')
    // at home the type of the truck is known, whatever it carries
    const known = (vtype: string, units: number, goods = 'Shirts') =>
      modelNames(spec({ kind: 'TRUCK', seed: 1, vtype, cargo: [load(units, goods)] }))[0]
    expect(['PUEGTM-SC42', 'PUEGDB-SC42', 'RTEGJM-DY42', 'TRGCDS-AX03', 'TRGCDV-AX03'].map(t => known(t, 1))).toEqual([
      'truck-puegtm',
      'truck-puegdb',
      'truck-rtegjm',
      'truck-trgcds',
      'truck-trgcdv',
    ])
    expect(known('DEXP', 9)).toBe('truck-vnsvcr')
    expect(known('PUEGDB-SC42', 30)).toBe('truck-puegdb')
    expect(known('TRGCDV-AX03', 3, 'Frozen fish')).toBe('truck-trgcdv')
    const planes = (units: number) =>
      [0, 1, 2, 3, 4].map(seed => modelNames(spec({ kind: 'FLIGHT', seed, cargo: [cargo('A', units, 'AIR')] }))[0])
    expect(planes(2)).toContain('plane-turboprop')
    expect(planes(8)).toContain('plane-freighter-narrow')
    expect(planes(8)).not.toContain('plane-turboprop')
    expect(planes(20)).not.toContain('plane-freighter-narrow')
  })

  it('a place gets the model of its pin, its name or its kind', () => {
    expect(place('PORT', 'Alexandria port')).toBe('place-sea-port')
    expect(place('PORT', 'Sidi Kerir oil terminal')).toBe('place-oil-terminal')
    expect(place('WAREHOUSE', '6 October', { pin: 'D' })).toBe('place-dry-port')
    expect(place('CUSTOMS', 'Sallum', { sub: 'TWIN|EG|LY|Libya|Musaid' })).toBe('place-border')
    expect(place('WAREHOUSE', 'Cold store')).toBe('place-warehouse-cold')
    expect(place('SOMETHING', 'New')).toBe('place-warehouse')
  })

  it('every model that can be asked for is there', () => {
    const text = ['realModels', 'cargoModels'].map(f => readFileSync(`src/features/my-map/lib/${f}.ts`, 'utf8')).join()
    const names = [...text.matchAll(/'((?:ship|plane|truck|van|train|place|equip|cargo)-[a-z0-9-]+)'/g)].map(m => m[1])
    expect(names.length).toBeGreaterThan(60)
    expect(names.filter(n => !existsSync(`public/models/v1/${n}.glb`))).toEqual([])
  })

  const model = (name: string): RealModel => {
    const scene = new THREE.Group()
    if (name.startsWith('cargo-')) {
      for (const part of ['paint', 'fixed']) {
        const mat = new THREE.MeshStandardMaterial({ name: part })
        mat.addEventListener('dispose', () => gone.push(name))
        scene.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), mat))
      }
      scene.children.forEach(o => (o.userData.shared = true))
      return { name, scene, slots: [], size: [1.2, 1.2, 1.2] }
    }
    const body = new THREE.Mesh(new THREE.BoxGeometry(20, 5, 100), new THREE.MeshStandardMaterial())
    body.userData.shared = true
    body.geometry.addEventListener('dispose', () => gone.push(name))
    scene.add(body)
    for (const [n, x, z] of [
      ['name_left', -10, 0],
      ['gear', 0, 0],
      ['wheel_0_L', 1, 1],
      ['spot_01', 5, 5],
    ] as const) {
      const o = new THREE.Object3D()
      o.name = n
      o.position.set(x, 1, z)
      scene.add(o)
    }
    return {
      name,
      scene,
      slots:
        name === 'ship-roro'
          ? []
          : [
              [0, 3, 40],
              [0, 3, 0],
              [0, 3, 10],
            ],
      size: [20, 5, 100],
    }
  }
  const openReal = (s: W3CloseUp, models: ModelSource) => {
    const view = new CloseUpStage(new El() as unknown as HTMLElement, T, models)
    view.openCloseUp(s)
    return view
  }
  const here: ModelSource = (_, names) => names.map(model)

  it('the flags are those of the country, and of both countries at a border', () => {
    const flags = (more: Partial<W3CloseUp>) => {
      const view = openReal(spec({ type: 'place', ...more }), here)
      const names: string[] = []
      stageOf(view).scene.traverse((o: THREE.Object3D) => o.name.startsWith('flag_') && names.push(o.name))
      view.closeCloseUp()
      return names.join(' ')
    }
    expect(flags({ kind: 'CUSTOMS', sub: 'TWIN|EG|LY|Libya|LYMSD' })).toBe(
      'flag_EG flag_EG flag_EG flag_LY flag_LY flag_LY',
    )
    expect(flags({ kind: 'PORT', name: 'Shanghai port', country: 'CN' })).toBe('flag_CN flag_CN')
    expect(flags({ kind: 'WAREHOUSE', pin: 'D' })).toBe('flag_ flag_ flag_')
    expect(flags({ kind: 'OFFICE', country: 'CN' })).toBe('')
  })

  it('the ship at the quay of a sea port has containers on its deck', () => {
    const view = openReal(spec({ type: 'place', kind: 'PORT', name: 'Alexandria port' }), here)
    let boxes = 0
    stageOf(view).scene.traverse((o: THREE.Object3D) => {
      const size = o instanceof THREE.Mesh && o.geometry instanceof THREE.BoxGeometry && o.geometry.parameters
      if (size && size.depth === 12.2) boxes++
    })
    expect([stageOf(view).dist, stageOf(view).maxD]).toEqual([12, 18])
    // three places: three, two and three high
    expect(boxes).toBe(8)
    view.closeCloseUp()
    expect(gone).not.toContain('ship-container-feeder')
  })

  it.each([
    { vtype: 'Container' },
    { vtype: 'Ro-Ro' },
    { kind: 'FLIGHT', state: 'UNDERWAY' },
    { kind: 'FLIGHT', state: 'ARRIVED' },
    { kind: 'TRUCK', state: 'UNDERWAY' },
    { type: 'place' as const, kind: 'PORT' },
    { type: 'place' as const, kind: 'AIRPORT' },
    { type: 'place' as const, kind: 'WAREHOUSE', pin: 'D' },
    { type: 'place' as const, kind: 'CUSTOMS', sub: 'TWIN|EG|LY|Libya|Musaid' },
  ])('stands with its cargo: %j', more => {
    const view = openReal(spec(more), here)
    expect(unitsOf(stageOf(view), 'A')).toBe(2)
    frames(3)
    expect(drawn.length).toBeGreaterThan(0)
    view.closeCloseUp()
    expect(gone.filter(n => /^(ship|plane|truck|place)/.test(n))).toEqual([]) // the next close-up uses them again
  })

  it('the cargo is a real model in the colour of its shipment, and is lit and dimmed like the boxes', () => {
    const view = openReal(spec({ cargo: [cargo('A', 2), cargo('B', 1)], vtype: 'General cargo' }), here)
    const st = stageOf(view)
    const [a, b] = ['A', 'B'].map(ref => st.skins.find(s => s.ref === ref)!)
    expect([a.load, a.paint!.color.getHexString()]).toEqual(['cargo-container-20', '22c55e'])
    expect(st.units.map(u => u.mesh.visible)).toEqual([false, false, false]) // the box is only there for a click
    view.focusCargo('B')
    frames(1)
    expect([...a.mats.values()].map(m => m.opacity)).toEqual([0.28, 0.28])
    expect([...b.mats.values()].map(m => m.opacity)).toEqual([1, 1])
    expect(b.paint!.emissiveIntensity).toBeGreaterThan(a.paint!.emissiveIntensity)
    let own = 0
    for (const s of st.skins) s.mats.forEach(m => m.addEventListener('dispose', () => own++))
    view.closeCloseUp()
    expect(own).toBe(st.skins.length * 2) // the copies go, the loaded model stays
    expect(gone).toEqual([])
  })

  it('a container and a ULD are their own models, and stand nowhere else', () => {
    const boxes = ['CNDYGP-45HC', 'ULPPMC-MDQA']
    for (const more of [{ type: 'place' as const, kind: 'PORT' }, { vtype: 'General cargo' }]) {
      const st = stageOf(openReal(spec({ ...more, cargo: [{ ...cargo('A', 2), load: 'OFCL', boxes }] }), here))
      expect(st.skins.filter(k => k.ref === 'A').map(k => k.load)).toEqual(boxes)
    }
  })

  it('each load type stands in its place, on the way and at a port, also from simple shapes', () => {
    const load = (ref: string, load: string, mode: string, more = {}) => ({ ...cargo(ref, 1, mode), load, ...more })
    const all = [
      load('OLCL', 'OLCL', 'SEA'),
      load('OCNS', 'OCNS', 'SEA', { boxes: ['CNDYGP-40HC'] }),
      load('ILTL', 'ILTL', 'LAND'),
      load('OFCL', 'OFCL', 'SEA', { units: 2, boxes: ['CNDYGP-20ST', 'CNDYGP-40HC'] }),
    ]
    const air = [{ ...cargo('APAX', 1, 'AIR'), written: '2,400 kg' }]
    const yard = (_: Three, names: string[]) =>
      names.map(n => ({
        ...model(n),
        ...(n.startsWith('place-') && { slots: [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i * 6, 0, i > 3 ? 6 : 0]) }),
      }))
    for (const models of [yard, async () => null] as ModelSource[])
      for (const more of [
        { type: 'place' as const, kind: 'PORT', cargo: [...all, ...air] },
        { vtype: 'Container', cargo: all.filter(c => c.mode === 'SEA').slice(0, 2) },
        { kind: 'TRUCK', cargo: [all[2]] },
        { kind: 'FLIGHT', cargo: air },
      ]) {
        const view = openReal(spec(more), models)
        const st = stageOf(view)
        if (!st) continue
        for (const c of more.cargo) expect([c.ref, unitsOf(st, c.ref)]).toEqual([c.ref, c.units])
        view.focusCargo(more.cargo[0].ref)
        frames(2)
        view.closeCloseUp()
      }
    // the drawn ship and yard
    for (const kind of ['VESSEL', 'PORT']) {
      const { view, stage } = open({ kind, type: kind === 'PORT' ? 'place' : 'carrier', cargo: all.slice(0, 2) })
      expect(stage().skins.map(s => s.load)).toContain('open-lcl')
      expect(stage().units.map(u => u.mesh.visible)).toEqual([false, false])
      view.closeCloseUp()
    }
  })

  it('trains stand at a dry port, ships lie at a quay, a forklift works in a warehouse', () => {
    const names = (more: Partial<W3CloseUp>) => modelNames(spec({ type: 'place', name: '', ...more }))
    expect(names({ kind: 'PORT', pin: 'D' })).toContain('train-locomotive')
    expect(names({ kind: 'PORT', pin: 'W' })).toContain('equip-tugboat')
    expect(names({ kind: 'WAREHOUSE' })).toContain('equip-forklift')
  })

  it.each([
    { type: 'place' as const, kind: 'PORT', pin: 'M' },
    { type: 'place' as const, kind: 'PORT', pin: 'W' },
    { type: 'place' as const, kind: 'AIRPORT', name: 'Cargo' },
    { type: 'place' as const, kind: 'WAREHOUSE' },
    { type: 'place' as const, kind: 'OFFICE' },
  ])('everything beside the cargo has a place: %j', more => {
    const view = openReal(spec(more), here)
    expect(unitsOf(stageOf(view), 'A')).toBe(2)
    stageOf(view).scene.updateMatrixWorld(true)
    stageOf(view).scene.traverse(o => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true))
    view.closeCloseUp()
  })

  it('comes when it is loaded, with the cargo marked meanwhile; the drawn one stands in when it does not come', async () => {
    const ok = openReal(spec({}), async (_, names) => names.map(model))
    ok.focusCargo('A')
    expect(stageOf(ok)).toBeNull()
    await vi.waitFor(() => expect(stageOf(ok).focus).toBe('A'))
    const failed = openReal(spec({}), async () => null)
    await vi.waitFor(() => expect(unitsOf(stageOf(failed), 'A')).toBe(2))
    const wrong = openReal(spec({}), async () => [] as RealModel[])
    await vi.waitFor(() => expect(unitsOf(stageOf(wrong), 'A')).toBe(2))
  })

  it('is not shown any more when the close-up was left before it came', async () => {
    let come = (_: RealModel[]) => {}
    const view = openReal(spec({}), () => new Promise<RealModel[]>(done => (come = done)))
    view.closeCloseUp()
    come([model('ship-bulk')])
    await new Promise(r => setTimeout(r, 5))
    expect(stageOf(view)).toBeNull()
  })
})
