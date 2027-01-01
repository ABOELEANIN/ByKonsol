// @vitest-environment jsdom
// Small rules of My MAP: the state of a shipment, what comes next, pins, loads, and the place on the way.
import { existsSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { along, endsOf, wayKey, withEstimates } from '@/features/my-map/lib/estimate'
import { catOf, fmtNum, fmtSpan, journeySteps, nextStep, worstCat } from '@/features/my-map/lib/mapLib'
import type { MapData, Ship } from '@/features/my-map/lib/mapLib'
import { cargoUnits, esc, loadLeaflet, placeKey, placeKind } from '@/features/my-map/lib/map-helpers'
import { pinHtml, pinPicture, twinHtml, vehiclePicture } from '@/features/my-map/lib/pins'

const HOUR = 3600e3
const NOW = Date.parse('2026-12-24T12:00:00Z')
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString()
const ship = (more: object) => ({ status: 'IN_TRANSIT', direction: 'IMPORT', mode: 'SEA', ...more }) as Ship

describe('the state of a shipment', () => {
  it.each([
    [{ status: 'DELIVERED', cx: { hold: 'x' } }, 'DELIVERED'],
    [{ cx: { hold: 'papers' } }, 'DELAYED'],
    [{ eta: ago(2) }, 'DELAYED'],
    [{ eta: ago(0) }, 'ONTIME'],
    [{ eta: ago(2), status: 'ARRIVED' }, 'ONTIME'],
    [{ status: 'AT_CUSTOMS', status_at: ago(80) }, 'DELAYED'],
    [{ status: 'AT_CUSTOMS', status_at: ago(10) }, 'CUSTOMS'],
    [{ status: 'AT_CUSTOMS', status_at: null }, 'CUSTOMS'],
    [{ status: 'EXPORT_CUSTOMS' }, 'CUSTOMS'],
  ])('%j is %s', (more, cat) => expect(catOf(ship(more), NOW)).toBe(cat))
  it('of several is the most urgent one', () => {
    const [done, late] = [ship({ status: 'DELIVERED' }), ship({ eta: ago(5) })]
    expect(worstCat([done, late, done], NOW)).toBe('DELAYED')
    expect(worstCat([done], NOW)).toBe('DELIVERED')
    expect(worstCat([], NOW)).toBe('ONTIME')
  })
  it.each([
    ['BOOKED', 'EXPORT', /export documents/],
    ['BOOKED', 'IMPORT', /Waiting for loading/],
    ['EXPORT_CUSTOMS', 'EXPORT', /declaration and inspection/],
    ['LOADING', 'EXPORT', /Loading/],
    ['IN_TRANSIT', 'IMPORT', /before arrival/],
    ['IN_TRANSIT', 'EXPORT', /On the way/],
    ['ARRIVED', 'IMPORT', /Submit/],
    ['ARRIVED', 'EXPORT', /Hand over/],
    ['AT_CUSTOMS', 'IMPORT', /duty payment/],
    ['CLEARED', 'IMPORT', /delivery to the site/],
    ['DELIVERED', 'IMPORT', /Close/],
    ['SOMETHING', 'IMPORT', /^$/],
  ])('%s of an %s: what comes next', (status, direction, next) =>
    expect(nextStep(ship({ status, direction }))).toMatch(next),
  )
  it('a hold comes before everything, and each direction has its own journey', () => {
    expect(nextStep(ship({ cx: { hold: 'x' } }))).toMatch(/release the hold/)
    expect(['IMPORT', 'EXPORT', 'LOCAL'].map(direction => journeySteps(ship({ direction }))[0])).toEqual([
      ...['LOADING', 'BOOKED', 'BOOKED'],
    ])
    expect(journeySteps(ship({ direction: 'LOCAL' }))).not.toContain('AT_CUSTOMS')
  })
  it('numbers and times', () => {
    expect([fmtNum(null), fmtNum(1234.56), fmtNum(1.25, 1)]).toEqual(['—', '1,235', '1.3'])
    expect([fmtSpan(28 * HOUR), fmtSpan(-1.5 * HOUR), fmtSpan(60e3)]).toEqual(['1 d 4 h', '1 h 30 min', '1 min'])
  })
})

describe('what is drawn', () => {
  it('a site is a plant, an office or a warehouse by its name', () => {
    const names = ['Nile Mill', 'Head Office', 'Shed 4', 'Damietta Free Zone', 'Suez Economic Zone']
    expect(names.map(n => placeKind('SITE', n))).toEqual(['FACTORY', 'OFFICE', 'WAREHOUSE', 'ZONE', 'ZONE'])
    expect(placeKind('PORT', 'Mill')).toBe('PORT')
  })
  it('a load has its real number of containers, one pallet by air, and a few pallets by road', () => {
    const units = (more: object) => cargoUnits(ship(more))
    expect([units({}), units({ containers: Array(9).fill('C') })]).toEqual([1, 9])
    const air = [{}, { gross_kg: 3000 }, { gross_kg: 90000 }].map(m => units({ mode: 'AIR', ...m }))
    expect(air).toEqual([1, 1, 1])
    const land = [{}, { packages: 25 }, { packages: 900 }].map(m => units({ mode: 'LAND', ...m }))
    expect(land).toEqual([1, 3, 6])
    expect([placeKey(ship({ place_code: 'EGALY' })), placeKey(ship({ lat: 1, lon: 2 }))]).toEqual(['EGALY', '1,2'])
  })
  it('names cannot carry code into a pin', () => {
    expect(esc('<b a="1">\'&')).toBe('&lt;b a=&quot;1&quot;&gt;&#39;&amp;')
    expect([esc(null), esc(0)]).toEqual(['', '0'])
  })
  it('larger ports have larger pins', () => {
    const px = (k: string, r?: number) => Number(/;width:(\d+)px/.exec(pinHtml(k, r, 'none'))?.[1])
    expect([1, 2, 3, 4, 5, 9].map(r => px('S', r))).toEqual([34, 29, 25, 22, 20, 20])
    expect([px('A', 1), px('A', 2), px('D'), px('B'), px('?')]).toEqual([30, 22, 24, 21, 19])
    expect(twinHtml(1, 'none')).toMatch(/margin-left:-12px.*data-nb="1".*margin-left:0;filter:brightness/)
  })
  it('every port, place and vehicle has its picture', () => {
    const shown = ['S', 'A', 'D', 'W', 'M', 'B', 'PORT', 'AIRPORT', 'CUSTOMS', 'FACTORY', 'OFFICE', 'WAREHOUSE']
    const ships = ['LNG tanker', 'Ro-ro', 'Bulk carrier', 'Container ship', null].map(t => vehiclePicture('VESSEL', t))
    expect(ships.map(s => /ship-(\w+)/.exec(s)?.[1])).toEqual(['tanker', 'roro', 'bulk', 'container', 'container'])
    const trucks = ['TMOP', 'DBOP', 'JMOP', 'TROP', 'TRCL', 'DEX', null].map(t => vehiclePicture('TRUCK', t))
    expect(new Set(trucks).size).toBe(7)
    const sizes = ['TM', 'DB', 'JM'].map(size => ['OP', 'CL', 'RF'].map(type => vehiclePicture('TRUCK', size + type)))
    expect(sizes.map(s => new Set(s.map(f => /url.+/.exec(f)?.[0])).size)).toEqual([1, 1, 1]) // the sign of the same size until each has its own
    const all = [...shown.map(pinPicture), ...ships, vehiclePicture('FLIGHT'), ...trucks]
    expect(all.filter(f => !existsSync(`public${/url\((.+?)\)/.exec(f)?.[1]}`))).toEqual([])
  })
  describe('the flat map', () => {
    const w = window as unknown as { L?: object; __bykLeaflet?: unknown }
    afterEach(() => {
      delete w.L
      delete w.__bykLeaflet
      document.head.innerHTML = ''
    })
    const script = () => document.head.querySelector('script') as HTMLScriptElement
    it('is fetched once, and used when it is there', async () => {
      const [one, two] = [loadLeaflet(), loadLeaflet()]
      expect(two).toBe(one)
      expect(document.head.querySelectorAll('script,link')).toHaveLength(2)
      w.L = { map: 1 }
      script().onload?.(new Event('load'))
      expect(await one).toBe(w.L)
      expect(await loadLeaflet()).toBe(w.L)
    })
    it('that does not come is told, and asked for again', async () => {
      const lost = loadLeaflet()
      script().onload?.(new Event('load'))
      await expect(lost).rejects.toThrow('could not be loaded')
      w.__bykLeaflet = null
      const again = loadLeaflet()
      // the style sheet is there already
      expect(document.head.querySelectorAll('link')).toHaveLength(1)
      document.head.querySelectorAll('script')[1].dispatchEvent(new Event('error'))
      await expect(again).rejects.toThrow('could not be loaded')
      expect(w.__bykLeaflet).toBeNull()
    })
  })
})

describe('the place on the way', () => {
  it('goes over the date line in both directions', () => {
    const east = along([[0, 170, 0], [0, -170, 100]], 0.75) // prettier-ignore
    expect([east.lon, east.heading]).toEqual([-175, 90])
    const west = along([[0, -170, 0], [0, 170, 100]], 0.75) // prettier-ignore
    expect([west.lon, west.heading]).toEqual([175, 270])
    expect(along([[1, 1, 5], [1, 1, 5]], 0.5)).toMatchObject({ lat: 1, lon: 1 }) // prettier-ignore
  })
  const real = (more: object) =>
    ship({ id: 'a', origin_code: 'A', dest_code: 'B', origin: 'Ay', ends: [0, 0, 0, 10], carrier_key: 'k', ...more })
  const at = (more: object, ways = {}) => withEstimates({ shipments: [real(more)], carriers: [] } as never, ways, NOW)
  it('needs both ports', () => {
    expect(endsOf(ship({}))).toBeNull()
    expect(endsOf(ship({ ends: [1, 2, 3, null] }))).toBeNull()
  })
  it('waits at the airport before it leaves, and stays as it is without a way', () => {
    const first = (d: MapData) => d.shipments[0]
    const before = { etd: ago(-5), real: true }
    expect(first(at({ ...before, mode: 'AIR' }))).toMatchObject({ status: 'BOOKED', place_kind: 'AIRPORT' })
    expect(first(at(before))).toMatchObject({ status: 'BOOKED', place_kind: 'PORT' })
    expect(first(at({ etd: ago(5), real: true })).place_code).toBeUndefined()
    const way = { [wayKey(real({}))]: [[0, 0, 0], [0, 10, 100]] } // prettier-ignore
    const moving = at({ etd: ago(5), eta: ago(-5), real: true, reference: 'SH-1' }, way)
    expect(first(moving)).toMatchObject({ status: 'IN_TRANSIT', lat: 0 })
    expect(first(moving).lon).toBeCloseTo(5)
    // an arrival before the departure is no speed: it waits before the port
    const odd = at({ etd: ago(5), eta: ago(6), real: true, carrier_kind: 'VESSEL', carrier_name: 'NILE' }, way)
    expect(first(odd).lon).toBeCloseTo(9.7)
  })
})
