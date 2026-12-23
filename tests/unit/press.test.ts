import { expect, it, vi } from 'vitest'
import { press, pressRow } from '@/shared/ui/press'

const key = (name: string, inside = false) => {
  const line = {}
  return { key: name, target: inside ? {} : line, currentTarget: line, preventDefault: vi.fn() }
}
it.each(['Enter', ' '])('%j does what a click does, and does not scroll the page', name => {
  const act = vi.fn()
  const e = key(name)
  press(act).onKeyDown(e as never)
  pressRow(act).onKeyDown?.(e as never)
  expect(act).toHaveBeenCalledTimes(2)
  expect(e.preventDefault).toHaveBeenCalled()
})
it('leaves other keys, and keys pressed in a button inside it, alone', () => {
  const act = vi.fn()
  for (const e of [key('Tab'), key('a'), key('Enter', true)]) press(act).onKeyDown(e as never)
  expect(act).not.toHaveBeenCalled()
})
it('a line without an action cannot be reached', () => {
  expect(pressRow(false)).toEqual({})
  expect(press(() => {})).toMatchObject({ role: 'button', tabIndex: 0 })
})
