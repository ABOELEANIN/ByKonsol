// @vitest-environment jsdom
// The load type and equipment filters of My MAP: a list with picture, code and name on every line.
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { CodePick } from '@/features/my-map/components/top/CodePick'
import { EQUIPMENT_CODES } from '@/shared/lib/equipment'
import { LOAD_TYPES } from '@/shared/lib/loadTypes'
import { VEHICLES } from './support/vehicles'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
Element.prototype.scrollIntoView = vi.fn()

vi.mock('@/infra/supabase/client', () => ({
  createClient: () => ({ rpc: async () => ({ data: VEHICLES, error: null }) }),
}))
const all = [...LOAD_TYPES.map(t => t.code), ...EQUIPMENT_CODES, 'RTEGJM-DY42']
const list = all.map(code => ({ code, here: code !== '20GP' }))

it('every line has its picture, code and name; a line without shipments cannot be chosen', async () => {
  const set = vi.fn()
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const show = (value: string) =>
    act(() => root.render(createElement(CodePick, { label: 'Equipment', value, set, list })))
  const field = () => document.querySelector<HTMLElement>('[role=combobox]')!
  const lines = () => [...document.querySelectorAll<HTMLElement>('[role=option]')]
  const line = (text: string) => lines().find(l => l.textContent === text)!
  const down = (at: HTMLElement) => act(() => void at.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
  show('')
  expect(field().textContent).toContain('All')
  act(() => field().click())
  await act(async () => void (await Promise.resolve())) // the names of the vehicles arrive
  expect(lines().length).toBe(all.length + 1)
  expect(
    lines()
      .slice(1)
      .filter(l => !l.querySelector('[data-icon]') || !/^(\w{3,4}-|\w{6}-\w{4} ).{5}/.test(l.textContent!)),
  ).toEqual([])
  for (const name of [
    '40HC-40 FT HIGH CUBE CONTAINER',
    'CBM-CUBIC METRE',
    'RTEGJM-DY42 Jumbo · Day cab · 4×2',
    'FCL-FULL CONTAINER LOAD',
  ])
    expect(line(name)).toBeTruthy()
  down(line('20GP-20 FT CONTAINER'))
  expect(set).not.toHaveBeenCalled()
  down(line('40HC-40 FT HIGH CUBE CONTAINER'))
  expect(set).toHaveBeenLastCalledWith('40HC')
  expect(lines()).toEqual([])
  show('40HC')
  expect(field().textContent).toContain('40HC-40 FT HIGH CUBE CONTAINER')
  // with the keys: the first line shows all again
  act(() => field().click())
  for (const key of ['ArrowDown', 'Enter'])
    act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
  expect(set).toHaveBeenLastCalledWith('')
})
