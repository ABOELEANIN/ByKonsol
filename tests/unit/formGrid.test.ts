// @vitest-environment jsdom
// The grid of a form: where fields stand, and moving them with the mouse and with the keyboard.
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { FormGrid, withLayouts, type Lay } from '@/features/work/components/FormGrid'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
Element.prototype.setPointerCapture = () => {} // the made-up mouse of a test cannot be held
const field = (id: string, type = 'TEXT', layout?: unknown) => ({ id, type, layout })

it('keeps saved places, puts new fields below, and repairs places outside the form', () => {
  const lays = withLayouts([
    field('new'),
    field('saved', 'TEXT', { x: 10, y: 0, w: 6, h: 2 }),
    field('table', 'TABLE'),
    field('object', 'OLE_OBJECT'),
    field('file', 'ATTACHMENT', { x: 'left' }),
  ])
  expect(lays.saved).toEqual({ x: 6, y: 0, w: 6, h: 2 })
  expect(lays.new).toEqual({ x: 0, y: 2, w: 12, h: 2 })
  expect([lays.table, lays.object, lays.file].map(l => [l.y, l.h])).toEqual([
    [4, 4],
    [8, 7],
    [15, 3],
  ])
})

it('pushes fields saved on the same place down', () => {
  const same = { x: 0, y: 0, w: 6, h: 2 }
  const lays = withLayouts([field('a', 'TEXT', same), field('b', 'TEXT', same), field('c', 'TEXT', same)])
  expect(Object.values(lays).map(l => l.y)).toEqual([0, 2, 4])
})

function shown(lays: Record<string, Lay>, editable = true) {
  const changed = vi.fn<(next: Record<string, Lay>) => void>()
  const at = document.createElement('div')
  document.body.append(at)
  const items = Object.keys(lays).map(id => ({ id, title: id, node: id }))
  act(() => createRoot(at).render(createElement(FormGrid, { items, lays, editable, onChange: changed })))
  const grid = at.querySelector<HTMLElement>('.byk-fgrid')!
  grid.getBoundingClientRect = () => ({ width: 1190 }) as DOMRect // twelve columns of 90 with gaps of 10
  const bar = at.querySelector<HTMLElement>('[aria-label^="Move a"]')
  const corner = at.querySelector<HTMLElement>('[role="presentation"]')
  const point = (el: HTMLElement, type: string, clientX: number, clientY: number) =>
    act(() => void el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY })))
  const key = (name: string, shiftKey = false) =>
    act(() => void bar!.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true })))
  return { changed, grid, bar, corner, point, key, last: () => changed.mock.lastCall?.[0] }
}
const TWO = { a: { x: 0, y: 0, w: 6, h: 2 }, b: { x: 6, y: 0, w: 6, h: 2 } }

it('a field dragged onto another keeps its new place, the other moves down', () => {
  const { changed, grid, bar, point, last } = shown(TWO)
  point(bar!, 'pointerdown', 0, 0)
  point(grid, 'pointermove', 20, 5)
  expect(changed).not.toHaveBeenCalled() // less than half a column
  point(grid, 'pointermove', 410, 0)
  expect(last()).toEqual({ a: { x: 4, y: 0, w: 6, h: 2 }, b: { x: 6, y: 2, w: 6, h: 2 } })
  point(grid, 'pointerup', 410, 0)
  point(grid, 'pointermove', 0, 0)
  expect(changed).toHaveBeenCalledTimes(1)
})

it('the corner makes a field wider and higher, never beyond the form', () => {
  const { grid, corner, point, last } = shown({ a: TWO.b })
  point(corner!, 'pointerdown', 0, 0)
  point(grid, 'pointermove', 900, 104)
  expect(last()?.a).toEqual({ x: 6, y: 0, w: 6, h: 4 })
  point(grid, 'pointermove', -900, -900)
  expect(last()?.a).toEqual({ x: 6, y: 0, w: 1, h: 1 })
})

it('arrow keys move a field and with Shift change its size', () => {
  const { changed, key, last } = shown({ a: { x: 2, y: 2, w: 4, h: 2 } })
  key('Tab')
  expect(changed).not.toHaveBeenCalled()
  key('ArrowLeft')
  expect(last()?.a).toEqual({ x: 1, y: 2, w: 4, h: 2 })
  key('ArrowDown', true)
  expect(last()?.a).toEqual({ x: 2, y: 2, w: 4, h: 3 })
})

it('a form that is only filled in cannot be moved', () => {
  expect(shown(TWO, false).bar).toBeNull()
})
