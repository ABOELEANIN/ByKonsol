// @vitest-environment jsdom
// The satellite globe of My MAP: routes travelled and to go, marks that move, what is pressed, and the way back to the drawn map.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EarthGlobe } from '@/features/my-map/lib/globe'
import type { W3Carrier, W3Place, W3Port } from '@/features/my-map/lib/w3-types'
import { fakeCesium } from './support/fakeCesium'

const ship = (more = {}) =>
  ({
    ...{ key: 'v1', kind: 'VESSEL', name: 'Nile Star', color: '#123456', lat: 30, lon: 35, leg: 'A', active: true },
    ...{ state: 'UNDERWAY', progress: 0.5, heading: 90 },
    route: [
      [30, 30, 0],
      [30, 34, 400],
      [30, 40, 1000],
    ],
    ...more,
  }) as unknown as W3Carrier
const site = { key: 'p1', name: 'Port Said', lat: 31, lon: 32, color: '#fff', count: 2, active: true } as W3Place
const port = { kind: 'S', code: 'EGPSD', name: 'Port Said', rank: 1, lat: 31, lon: 33 } as unknown as W3Port
const [FLOWS, TRACK, ROUTE] = [2, 3, 4]

let earth: ReturnType<typeof fakeCesium>
let globe: EarthGlobe
const el = document.createElement('div')
Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 600 } })
const pick = vi.fn()
const src = { onZoomIn: vi.fn(), onPortInfo: vi.fn(), satInfo: () => info }
const info = {
  ...{
    carriers: [ship()],
    places: [site],
    selKey: 'v1',
    ports: [port],
    shipPorts: [],
    kinds: null,
    homeFit: null,
    homeCc: 'EG',
  },
  ...{
    shapes: {
      EG: [
        [
          [25, 22],
          [35, 22],
          [35, 31],
        ],
      ],
    },
    labels: [{ code: 'EG', en: 'Egypt', lon: 20, lat: 27, size: 9 }],
  },
  ...{ route: null, flows: false, track: null, sun: null },
  ...{ view: { lat: 27, lon: 30, dist: 60 }, pick, cname: (_: string, en: string) => en, compass: () => null },
} as unknown as ReturnType<ConstructorParameters<typeof EarthGlobe>[2]['satInfo']>
const mark = (text: string) =>
  [...el.querySelectorAll<HTMLElement>('div[style*="pointer-events: auto"]')].find(m => m.textContent === text)
const ends = (line: { positions: { lon: number }[] }) => [line.positions[0].lon, line.positions.at(-1)?.lon]

beforeEach(() => {
  vi.useFakeTimers()
  earth = fakeCesium()
  Object.assign(info, { homeFit: null })
  globe = new EarthGlobe(el, earth.Cesium as never, src)
})
afterEach(() => {
  globe.dispose()
  vi.useRealTimers()
  vi.clearAllMocks()
})

it('shows what was travelled and what is still to go, from the place of the ship', () => {
  globe.setRoute(ship())
  const [done, rest] = earth.drawn(ROUTE)
  expect([ends(done), done.material.type]).toEqual([[30, 35], 'Color'])
  expect([ends(rest), rest.material.type]).toEqual([[35, 40], 'PolylineDash'])
  globe.setRoute(ship({ leg: 'B' })) // on its way back it comes from the other end
  expect(earth.drawn(ROUTE).map(ends)).toEqual([
    [40, 35],
    [35, 30],
  ])
  globe.setRoute(ship({ state: 'WAITING', kind: 'FLIGHT' }))
  expect(earth.drawn(ROUTE)).toHaveLength(1)
  globe.setRoute(null)
  expect(earth.drawn(ROUTE)).toHaveLength(0)
})

it('the routes of all shipments appear with their button, and the track of one ship', () => {
  expect(earth.drawn(FLOWS)).toHaveLength(0)
  globe.setFlowsVisible(true)
  expect(earth.drawn(FLOWS)).toHaveLength(1)
  const before = earth.drawn(FLOWS)
  globe.setData([ship({ progress: 0.6 })], [site], '')
  expect(earth.drawn(FLOWS)).toBe(before) // nothing new to draw
  globe.setData([ship(), ship({ key: 'v2', route: null })], [site], '')
  expect(earth.drawn(FLOWS)).toHaveLength(1)
  globe.setTrack([
    { lat: 30, lon: 179 },
    { lat: 30, lon: -179 },
  ])
  expect(earth.drawn(TRACK)[0].positions.length).toBeLessThan(5) // the short way over the date line
  globe.setTrack(null)
  expect(earth.drawn(TRACK)).toHaveLength(0)
})

it('one press chooses a shipment or a site, two open its close-up; two on a port tell about it', () => {
  mark('Nile Star')!.click()
  expect(pick).toHaveBeenCalledWith({ type: 'carrier', key: 'v1' })
  mark('Nile Star')!.click()
  expect(src.onZoomIn).toHaveBeenCalledWith({ type: 'carrier', key: 'v1' })
  vi.setSystemTime(Date.now() + 1000)
  mark('Port Said · 2')!.click()
  expect(pick).toHaveBeenLastCalledWith({ type: 'place', key: 'p1' })
  mark('EGPSD')!.click()
  expect(src.onPortInfo).not.toHaveBeenCalled()
  mark('EGPSD')!.click()
  expect(src.onPortInfo).toHaveBeenCalledWith(port)
  globe.markPort(null)
})

it('a ship that sailed on glides to its new place; one that is gone disappears', () => {
  const x = () => Number(/translate\((-?[\d.]+)px/.exec(mark('Nile Star')!.style.transform)?.[1])
  earth.draw()
  expect(x()).toBe(436)
  vi.advanceTimersByTime(10_000)
  globe.setData([ship({ lon: 45 })], [site], 'v1')
  vi.advanceTimersByTime(5_000)
  expect(x()).toBeGreaterThan(480)
  expect(x()).toBeLessThan(500)
  vi.advanceTimersByTime(6_000)
  expect(x()).toBe(536)
  globe.setData([], [], '')
  expect(mark('Nile Star')).toBeUndefined()
  expect(mark('Port Said · 2')).toBeUndefined()
})

it('what stands behind the Earth or beside the window is not shown', () => {
  const shown = () => mark('Nile Star')!.style.display
  earth.draw()
  expect(shown()).toBe('flex')
  globe.setData([ship({ lon: 170 })], [site], '')
  earth.draw()
  expect(shown()).toBe('none')
  globe.setPortKinds(['R'])
  earth.draw()
  expect(mark('EGPSD')!.style.display).toBe('none')
})

it('the ports of the chosen shipment stand with their point on the place, the name only where there is room', () => {
  const at = (code: string, lat: number, lon: number) => ({ code, name: code, lat, lon, roles: ['POL' as const] })
  globe.setShipPorts([at('DEHAM', 31, 45), at('FAR', 31, 170)])
  earth.draw()
  const sign = mark('POL · DEHAM')!
  expect([sign.style.display, sign.title]).toEqual(['flex', 'DEHAM (DEHAM)'])
  expect(sign.innerHTML).toContain('pin-port-of-loading.webp')
  expect(mark('POL · FAR')!.style.display).toBe('none')
  globe.setShipPorts([at('EGPSD', 30, 35)]) // under the ship: the sign stays, the name goes
  earth.draw()
  expect(mark('POL · DEHAM')).toBeUndefined()
  expect(mark('POL · EGPSD')!.style.display).toBe('flex')
  globe.setShipPorts([])
  expect(mark('POL · EGPSD')).toBeUndefined()
})

it('goes to a place, to all shipments and to the country of the person', () => {
  globe.flyTo(10, 20, 5)
  expect(earth.flights.at(-1)).toMatchObject({ at: { lat: 10, lon: 20 }, range: 550_000 })
  // close to the ground, but not into it
  globe.flyTo(10, 20, 200 / 110)
  expect(earth.flights.at(-1)?.range).toBeCloseTo(200_000)
  globe.flyTo(10, 20, 0)
  expect(earth.flights.at(-1)?.range).toBe(1500)
  const before = earth.flights.length
  globe.fitPoints([])
  expect(globe.fitHome()).toBe(false)
  globe.showHome()
  expect(earth.flights).toHaveLength(before)
  Object.assign(info, {
    homeFit: [
      [22, 25],
      [31, 35],
    ],
  })
  expect(globe.fitHome()).toBe(true)
  const country = earth.flights.at(-1)!.range
  globe.showHome() // a country that is chosen: the whole earth stays in the picture
  const whole = earth.flights.at(-1)!
  expect(whole.at).toMatchObject({ lat: 26.5, lon: expect.closeTo(30) })
  expect(whole.range).toBeGreaterThan(6_378_137)
  expect(whole.range).toBeGreaterThan(country * 2)
  expect(whole.range).toBeLessThan(40_000_000)
  expect(globe.view()).toMatchObject({ lat: expect.closeTo(30), lon: expect.closeTo(30) })
})

it('the lights of the cities come with the night and go with the day', () => {
  const day = earth.layers.all.length
  globe.setSun(Date.UTC(2026, 11, 24))
  expect(earth.layers.all).toHaveLength(day + 1)
  globe.setSun(null)
  expect(earth.layers.all).toHaveLength(day)
})

it('leaves nothing behind, and a late answer changes nothing any more', () => {
  globe.dispose()
  expect(earth.isGone()).toBe(true)
  expect(el.childElementCount).toBe(0)
  globe.setData([ship()], [site], '')
  globe.setRoute(ship())
  globe.setSun(1)
  expect(el.childElementCount).toBe(0)
})

describe('on a phone', () => {
  let names: () => string[]
  const wrap = document.createElement('div')
  const phone = document.createElement('div')
  const box = (x: Element, [left, top, right, bottom]: number[]) =>
    (x.getBoundingClientRect = () => ({ left, top, right, bottom }) as DOMRect)
  beforeEach(() => {
    globe.dispose()
    earth = fakeCesium()
    Object.defineProperties(phone, { clientWidth: { value: 400 }, clientHeight: { value: 700 } })
    wrap.className = 'byk-mapwrap'
    wrap.innerHTML = '<button data-over-map=""></button>'
    wrap.appendChild(phone)
    box(phone, [0, 0, 400, 700])
    box(wrap.firstElementChild!, [100, 250, 200, 350])
    Object.assign(info, {
      ...{ carriers: [], places: [], ports: [], view: null },
      labels: [
        ['Middle', 0, 30],
        ['Too near', 1, 30],
        ['Under a button', -25, 30],
        ['Edge of the earth', 0, -40],
      ].map(([en, lon, lat], i) => ({ code: String(i), en, lon, lat, size: 9 })),
    })
    Object.assign(earth.camera.positionCartographic, { height: 2e7, longitude: 0 })
    Object.assign(earth.Cesium, {
      EllipsoidalOccluder: class {
        isPointVisible = () => true
      },
    })
    names = () =>
      [...phone.querySelectorAll<HTMLElement>('[lang]')].filter(x => x.style.display === 'flex').map(x => x.textContent)
  })

  it('names stand apart, not under a button and not over the edge of the earth', () => {
    Object.assign(earth.Cesium.SceneTransforms, {
      worldToWindowCoordinates: (_: unknown, p: { lat: number; lon: number }) => ({
        ...{ x: 300 + p.lon * 6, y: 300 - (p.lat - 30) * 2 },
      }),
    })
    globe = new EarthGlobe(phone, earth.Cesium as never, src)
    earth.draw()
    expect(names()).toEqual(['Middle'])
  })

  it('the first picture is the whole earth, turned to the country when it is known', () => {
    globe = new EarthGlobe(phone, earth.Cesium as never, src)
    const first = earth.flights.at(-1)!
    globe.dispose()
    Object.assign(info, {
      homeFit: [
        [22, 25],
        [31, 35],
      ],
    })
    globe = new EarthGlobe(phone, earth.Cesium as never, src)
    expect(earth.flights.at(-1)).toMatchObject({ at: { lat: 26.5 }, range: first.range })
    expect(first.range).toBeGreaterThan(6_378_137)
  })
})

it('the names beside the marks are measured once, and again only for other words or another font', () => {
  const fonts = new EventTarget()
  Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
  globe.dispose()
  globe = new EarthGlobe(el, earth.Cesium as never, src)
  const measured = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(50)
  for (const chosen of ['v1', 'p1', '']) {
    globe.setData([ship()], [site], chosen) // with their names and without them
    earth.draw()
  }
  expect(measured).toHaveBeenCalled()
  measured.mockClear()
  earth.draw()
  globe.setData([ship({ lat: 31 })], [site], 'p1') // another one is chosen: the words stay
  earth.draw()
  expect(measured).not.toHaveBeenCalled()
  globe.setData([ship({ name: 'Delta Star' })], [site], 'p1')
  earth.draw()
  expect(measured).toHaveBeenCalledTimes(1)
  measured.mockClear()
  fonts.dispatchEvent(new Event('loadingdone'))
  earth.draw()
  expect(measured.mock.calls.length).toBeGreaterThan(1)
  measured.mockRestore()
  Reflect.deleteProperty(document, 'fonts')
})
