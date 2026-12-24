// @vitest-environment jsdom
// The keyboard shortcuts of the workflow canvas (src/features/flows/components/useFlowKeys.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFlowKeys } from '@/features/flows/components/useFlowKeys'
import { screenOf } from './support/hook'

const NAMES = ['undo', 'redo', 'copy', 'paste', 'duplicate', 'selectAll', 'group', 'remove', 'escape', 'fit'] as const
type Name = (typeof NAMES)[number]
const did: string[] = []
const acts = Object.fromEntries(NAMES.map(n => [n, () => void did.push(n)])) as Record<Name, () => void>
const keys = { ...acts, on: true, ro: false, selected: true, zoomBy: (f: number) => void did.push(`zoom ${f}`) }
let leave: () => Promise<void>
const canvas = async (changed: Partial<typeof keys> = {}) => {
  leave = (await screenOf(() => useFlowKeys({ ...keys, ...changed }))).leave
}
/** Presses a key; tells whether the browser still does its own thing with it. */
const press = (key: string, more: KeyboardEventInit = {}, on: EventTarget = window) =>
  on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }))
const ctrl = { ctrlKey: true }

beforeEach(() => void (did.length = 0))
afterEach(async () => {
  await leave()
  vi.restoreAllMocks()
})

describe('the keys of the canvas', () => {
  it.each([
    ['z', ctrl, 'undo'],
    ['Z', { ctrlKey: true, shiftKey: true }, 'redo'],
    ['y', ctrl, 'redo'],
    ['c', { metaKey: true }, 'copy'],
    ['v', ctrl, 'paste'],
    ['d', ctrl, 'duplicate'],
    ['a', ctrl, 'selectAll'],
    ['g', ctrl, 'group'],
    ['Delete', {}, 'remove'],
    ['Backspace', {}, 'remove'],
    ['Escape', {}, 'escape'],
    ['+', {}, 'zoom 1.15'],
    ['=', {}, 'zoom 1.15'],
    ['-', {}, 'zoom 0.87'],
    ['0', {}, 'fit'],
  ])('%s %o does %s', async (key, more, what) => {
    await canvas()
    press(key, more)
    expect(did).toEqual([what])
  })
  it('keeps the browser from copying, but not from what is not ours', async () => {
    await canvas()
    expect(press('c', ctrl)).toBe(false)
    expect(press('Delete')).toBe(false)
    expect(press('0')).toBe(true)
    expect(press('p', ctrl)).toBe(true)
    expect(press('constructor')).toBe(true)
  })
  it('without a selection there is nothing to copy, group or remove', async () => {
    await canvas({ selected: false })
    for (const key of ['c', 'd', 'g', 'Delete']) press(key, ctrl)
    expect(did).toEqual([])
    press('v', ctrl)
    expect(did).toEqual(['paste'])
  })
  it('a workflow that can only be looked at is not changed', async () => {
    await canvas({ ro: true })
    for (const key of ['v', 'd', 'g', 'Backspace']) press(key, ctrl)
    expect(did).toEqual([])
    press('c', ctrl)
    expect(did).toEqual(['copy'])
  })
  it('leaves typing alone, and everything while a window is open', async () => {
    await canvas()
    const field = document.body.appendChild(document.createElement('input'))
    press('Backspace', {}, field)
    field.remove()
    await leave()
    await canvas({ on: false })
    press('Delete')
    expect(did).toEqual([])
  })
})
