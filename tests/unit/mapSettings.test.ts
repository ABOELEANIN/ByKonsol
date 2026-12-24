// @vitest-environment jsdom
// Settings > MY MAP SETTINGS: the choices are the ones the buttons on the map change.
import { act } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { MapSettings } from '@/features/my-map/settings'
import { FLOW_KEY, NIGHT_KEY } from '@/features/my-map/lib/remembered'
import { partOf } from './support/part'

let page: Awaited<ReturnType<typeof partOf>>
beforeEach(() => localStorage.clear())
afterEach(() => page.leave())
const states = () => [...page.at.querySelectorAll('[role=switch]')].map(s => s.getAttribute('aria-checked'))

it('both are on at first, and a choice is kept for the map', async () => {
  page = await partOf(MapSettings, {})
  expect(states()).toEqual(['true', 'true'])
  await act(async () => page.at.querySelector<HTMLButtonElement>('[role=switch]')?.click())
  expect(states()).toEqual(['false', 'true'])
  expect([localStorage.getItem(NIGHT_KEY), localStorage.getItem(FLOW_KEY)]).toEqual(['0', null])
  await page.leave()
  page = await partOf(MapSettings, {})
  expect(states()).toEqual(['false', 'true'])
})
