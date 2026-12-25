// @vitest-environment jsdom
// The load type filter of My MAP: one picture for each load type.
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { LoadPicks } from '@/features/my-map/components/top/LoadPicks'
import { LOAD_TYPES } from '@/shared/lib/loadTypes'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

it('a picture chooses its load type and a second click shows all again', () => {
  const set = vi.fn()
  const list = LOAD_TYPES.map((t): [string, string] => [t.code, t.label])
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const show = (value: string) => act(() => root.render(createElement(LoadPicks, { value, set, list })))
  const pick = () => document.querySelector<HTMLElement>('[data-icon=load-cns]')!.closest('button')!
  show('')
  expect(document.querySelectorAll('button').length).toBe(6)
  expect(pick().title).toBe('Consolidation in a full container (CNS)')
  act(() => pick().click())
  show('CNS')
  expect(pick().getAttribute('aria-pressed')).toBe('true')
  expect(document.body.textContent).toContain('Consolidation in a full container (CNS)')
  act(() => pick().click())
  expect(set.mock.calls).toEqual([['CNS'], ['']])
})
