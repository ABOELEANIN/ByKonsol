// @vitest-environment jsdom
// Settings > MY MAP SETTINGS: the choices are the ones the buttons on the map change; the numbers are the Portal Super Admin's.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MapSettings } from '@/features/my-map/settings'
import { FLOW_KEY, NIGHT_KEY } from '@/features/my-map/lib/remembered'
import {
  applyView,
  changed,
  closeUpView,
  pickedView,
  pressFarther,
  pressNearer,
  settingsOf,
  STANDARD,
  viewNow,
} from '@/features/my-map/lib/viewSettings'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const fake = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => fake.db }))

let page: Awaited<ReturnType<typeof partOf<{ superAdmin: boolean }>>>
let server: ReturnType<typeof fakeDb>
const open = async (superAdmin: boolean, answers: Record<string, unknown> = {}) => {
  server = fakeDb(answers)
  fake.db = server.db
  page = await partOf(MapSettings, { superAdmin })
  await page.unfold()
}
beforeEach(() => localStorage.clear())

describe('the card', () => {
  afterEach(() => page.leave())
  const states = () => [...page.at.querySelectorAll('[role=switch]')].map(s => s.getAttribute('aria-checked'))

  it('both are on at first, and a choice is kept for the map', async () => {
    await open(false)
    expect(states()).toEqual(['true', 'true'])
    await act(async () => page.at.querySelector<HTMLButtonElement>('[role=switch]')?.click())
    expect(states()).toEqual(['false', 'true'])
    expect([localStorage.getItem(NIGHT_KEY), localStorage.getItem(FLOW_KEY)]).toEqual(['0', null])
    await page.leave()
    await open(false)
    expect(states()).toEqual(['false', 'true'])
  })

  it('nobody but the Portal Super Admin sees the numbers', async () => {
    await open(false)
    expect([page.at.querySelectorAll('input').length, server.calls]).toEqual([0, []])
  })

  it('shows the numbers that count now and keeps only what differs from the standard', async () => {
    await open(true, {
      'rpc.fn_map_view': { port: 9 },
      'rpc.fn_map_view_save': (call: { value: { p_view: object } }) => call.value.p_view,
    })
    expect([page.box('SEA PORTS').value, page.box('SHIPS').value, page.box('A CLICK').value]).toEqual(['9', '7', '3'])
    await page.fill('SEA PORTS', '12')
    await page.fill('SHIPMENT ON THE WAY', '1500')
    await page.press('SAVE')
    expect(server.last('rpc.fn_map_view_save', 'call')).toEqual({ p_view: { way_km: 1500 } })
    expect(page.text()).toContain('Saved')
    await page.press('STANDARD NUMBERS')
    expect(page.box('SHIPMENT ON THE WAY').value).toBe('1000')
  })

  it('a number out of its range cannot be saved, and a refusal is said', async () => {
    await open(true, { 'rpc.fn_map_view_save': { error: { message: 'Only the Portal Super Admin can change this' } } })
    await page.fill('TRUCKS', '99')
    expect([page.box('TRUCKS').getAttribute('aria-invalid'), page.button('SAVE')?.disabled]).toEqual(['true', true])
    await page.fill('TRUCKS', '')
    expect(page.button('SAVE')?.disabled).toBe(true)
    await page.fill('TRUCKS', '8.5')
    await page.press('SAVE')
    expect(page.text()).toContain('Only the Portal Super Admin can change this')
    expect(page.box('TRUCKS').value).toBe('8.5')
  })

  it('without an answer it says so, and does not show the standard as if it were kept', async () => {
    await open(true, { 'rpc.fn_map_view': { error: { message: 'Not reached' } } })
    expect(page.at.querySelectorAll('input').length).toBe(0)
    expect(page.text()).toContain('Not reached')
  })
})

describe('the numbers on the map', () => {
  afterEach(() => applyView(null))

  it('are the standard until something else was kept, and wrong ones are passed over', () => {
    expect(viewNow()).toEqual(STANDARD)
    expect(settingsOf({ port: 9, ship: 1, cargo: '2', moon: 3 })).toEqual({ ...STANDARD, port: 9 })
    expect(changed({ ...STANDARD, zoom_in: 40 })).toEqual({ zoom_in: 40 })
  })

  it('open each kind of close-up at its own level, with room to go farther', () => {
    applyView({ plane: 5, customs: 20, site: 10 })
    const at = (type: string, kind: string) => Object.values(closeUpView({ type, kind }))
    expect([at('carrier', 'VESSEL'), at('carrier', 'FLIGHT'), at('carrier', 'TRUCK')]).toEqual([
      [7, 12],
      [5, 12],
      [7, 12],
    ])
    expect([at('place', 'PORT'), at('place', 'CUSTOMS'), at('place', 'FACTORY')]).toEqual([
      [12, 18],
      [20, 30],
      [10, 18],
    ])
  })

  it('say how far a press goes and how high the map stays, also on the flat map', () => {
    expect([pressNearer(), pressFarther()]).toEqual([0.5, 1.5])
    expect([pickedView(true), pickedView(false)]).toEqual([
      { km: 1000, zoom: 6 },
      { km: 200, zoom: 9 },
    ])
    applyView({ zoom_in: 20, zoom_out: 100, way_km: 20_000, place_km: 2 })
    expect([pressNearer(), pressFarther(), pickedView(true).zoom, pickedView(false).zoom]).toEqual([0.8, 2, 2, 14])
  })
})
