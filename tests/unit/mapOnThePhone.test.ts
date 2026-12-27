// @vitest-environment jsdom
// My MAP on a phone, and how the map moves to a shipment or to what a search leaves.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PhoneControls } from '@/features/my-map/components/controls/PhoneControls'
import { MoveHint } from '@/features/my-map/components/overlays/Hints'
import { useMapMoves } from '@/features/my-map/components/state/useMapMoves'
import type { MyMap } from '@/features/my-map/components/useMyMap'
import type { Ship } from '@/features/my-map/lib/mapLib'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

let leave = async () => {}
afterEach(async () => {
  await leave()
  vi.useRealTimers()
})

describe('the buttons on a phone', () => {
  const globe = { tiltBy: vi.fn(), zoomBy: vi.fn(), fitHome: vi.fn(), setCompass: vi.fn(), setPortKinds: vi.fn() }
  const setMapOpt = vi.fn()
  const toggleFlows = vi.fn()
  const setSel = vi.fn()
  const setPickCc = vi.fn()
  const model = (more: object = {}) =>
    ({
      ...{ narrow: true, view: '3D', w3Ref: { current: globe }, multi: true, colorBy: 'status', setColorBy: vi.fn() },
      ...{ countries: [{ code: 'EG', name: 'Egypt' }], home: { cc: 'EG', home: 'EG', ports: [] }, pickCc: '' },
      ...{ mapOpt: false, setMapOpt, flows: true, toggleFlows, sky: { night: false, toggleNight: vi.fn() } },
      ...{
        toggleReplay: vi.fn(),
        cxLayer: false,
        setCxLayer: vi.fn(),
        cxMissing: 3,
        portKinds: null,
        setSel,
        setPickCc,
      },
      ...{ setPortKinds: vi.fn(), toggleFull: vi.fn(), full: false, sel: null, portInfo: null, replayOn: false },
      ...{ legendOpen: false, inCloseUp: false, ...more },
    }) as unknown as MyMap
  async function open(more: object = {}, on3D = true) {
    const page = await partOf(PhoneControls, { m: model(more), globe: on3D })
    leave = page.leave
    return page
  }

  it('settings are behind one button that tells how many documents are missing', async () => {
    const page = await open()
    expect(page.button('Settings')?.textContent).toBe('3')
    expect(page.button('Routes')).toBeUndefined()
    await page.press('Settings')
    expect(setMapOpt.mock.lastCall?.[0](false)).toBe(true)
  })

  it('a switch closes the settings, so that the map is seen again; a tilt leaves them open', async () => {
    const page = await open({ mapOpt: true })
    expect(page.text()).toContain('COLOUR BY')
    expect(page.button('Settings')?.textContent).toBe('')
    setMapOpt.mockClear()
    await page.press('Tilt the view')
    await page.press('View from above')
    expect(globe.tiltBy.mock.calls).toEqual([[-12], [12]])
    expect(setMapOpt).not.toHaveBeenCalled()
    await page.press('Routes')
    expect(toggleFlows).toHaveBeenCalledOnce()
    expect(setMapOpt).toHaveBeenCalledWith(false)
  })

  it('the flat map has no country, tilt or zoom buttons', async () => {
    const page = await open({ mapOpt: true, view: '2D', multi: false }, false)
    for (const gone of ['Tilt the view', 'Zoom in', 'Day and night', 'Status'])
      expect(page.button(gone), gone).toBeUndefined()
    expect(page.button('Routes')).toBeDefined()
  })

  it('what opens at the bottom takes the place of the zoom buttons, a close-up that of the settings', async () => {
    const page = await open()
    await page.press('Zoom in')
    await page.press('Zoom out')
    await page.press('Back to my country')
    // 50% closer, 50% farther
    expect(globe.zoomBy.mock.calls).toEqual([[0.5], [1.5]])
    expect(globe.fitHome).toHaveBeenCalledOnce()
    for (const at of [
      { sel: { type: 'ship', id: 's1' } },
      { portInfo: {} },
      { replayOn: true },
      { legendOpen: true },
    ]) {
      await page.show({ m: model(at), globe: true })
      expect(page.button('Zoom in'), JSON.stringify(at)).toBeUndefined()
    }
    await page.show({ m: model({ inCloseUp: true, mapOpt: true }), globe: true })
    expect(page.button('Settings')).toBeUndefined()
    expect(page.button('Routes')).toBeUndefined()
    expect(page.button('Full screen')).toBeDefined()
  })

  it('from another country the house goes home first', async () => {
    const page = await open({ pickCc: 'CN' })
    globe.fitHome.mockClear()
    await page.press('Back to my country')
    expect(setPickCc).toHaveBeenCalledWith('')
    expect(globe.fitHome).not.toHaveBeenCalled()
  })

  it('the hint tells what can be done now', async () => {
    const page = await partOf(MoveHint, { m: model({ home: null }) })
    leave = page.leave
    expect(page.text()).not.toContain('double-click')
    await page.show({ m: model() })
    expect(page.text()).toContain('double-click a pin for its details')
    await page.show({ m: model({ sel: { type: 'ship', id: 's1' }, listOpen: true }) })
    expect(page.text()).toContain('Double-click it or keep zooming in')
    await page.show({ m: model({ inCloseUp: true }) })
    expect(page.text()).toContain('click a cargo unit')
  })
})

describe('the way the map moves', () => {
  const ship = (id: string, lat: number | null, status = 'IN_TRANSIT') => ({ id, lat, lon: 30, status }) as Ship
  const globe = { flyTo: vi.fn(), fitPoints: vi.fn() }
  const flat = { flyTo: vi.fn(), flyToBounds: vi.fn(), getZoom: () => 8 }
  const setSel = vi.fn()
  async function open(more: object = {}) {
    for (const f of [globe.flyTo, globe.fitPoints, flat.flyTo, flat.flyToBounds, setSel]) f.mockClear()
    vi.useFakeTimers()
    const props = {
      ...{ view: '3D', w3Ready: true, mapReady: true, w3Ref: { current: globe }, mapRef: { current: flat } },
      ...{ q: '', ships: [ship('s1', 31)], setSel, ...more },
    } as unknown as Parameters<typeof useMapMoves>[0]
    const screen = await screenOf(() => useMapMoves(props))
    leave = screen.leave
    vi.advanceTimersByTime(500)
    return screen
  }

  it('one shipment that a search leaves is opened, more of them are shown together', async () => {
    await open({ q: 'MSC' })
    expect(globe.flyTo).toHaveBeenCalledWith(31, 30, expect.any(Number))
    expect(setSel).toHaveBeenCalledWith({ type: 'ship', id: 's1' })
    await leave()
    await open({ q: 'MSC', ships: [ship('s1', 31), ship('s2', 40), ship('s3', null)] })
    expect(globe.fitPoints.mock.lastCall?.[0]).toEqual([
      [31, 30],
      [40, 30],
    ])
    expect(setSel).not.toHaveBeenCalled()
  })

  it('stays where it is without a search, before it is ready and when nothing is left', async () => {
    for (const at of [{ q: ' ' }, { q: 'MSC', w3Ready: false }, { q: 'MSC', ships: [] }]) {
      await open(at)
      expect(globe.flyTo).not.toHaveBeenCalled()
      expect(globe.fitPoints).not.toHaveBeenCalled()
      await leave()
    }
    leave = async () => {}
  })

  it('goes closer to a shipment that stands still, and nowhere without a place', async () => {
    const { does } = await open()
    await does(m => m.focusShip(ship('s1', 31)))
    await does(m => m.focusShip(ship('s2', 31, 'LOADING')))
    // 110 km for each unit: 1,000 km on the way, 200 km at a place
    expect(globe.flyTo.mock.calls.map(c => Math.round(c[2] * 110))).toEqual([1000, 200])
    await does(m => m.focusShip(ship('s3', null)))
    expect(globe.flyTo).toHaveBeenCalledTimes(2)
    expect(setSel).toHaveBeenLastCalledWith({ type: 'ship', id: 's3' })
  })

  it('the flat map never zooms out on its way to a shipment', async () => {
    const { does } = await open({ view: '2D' })
    await does(m => m.focusShip(ship('s1', 31)))
    await does(m => m.focusShip(ship('s2', 31, 'LOADING')))
    expect(flat.flyTo.mock.calls.map(c => c[1])).toEqual([8, 9])
    await does(m => m.resetView())
    expect(setSel).toHaveBeenLastCalledWith(null)
    expect(flat.flyToBounds.mock.lastCall?.[1]).toMatchObject({ maxZoom: 6 })
    expect(globe.flyTo).not.toHaveBeenCalled()
  })
})
