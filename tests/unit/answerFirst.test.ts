// @vitest-environment jsdom
// The globe leaves out one picture after a press, so that the answer to it is on the screen first.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answerFirst } from '@/features/my-map/lib/answerFirst'

const widget = { useDefaultRenderLoop: true }
let end: () => void
const press = (what = 'click') => window.dispatchEvent(new Event(what))
beforeEach(() => {
  vi.useFakeTimers()
  widget.useDefaultRenderLoop = true
  end = answerFirst(widget)
})
afterEach(() => {
  end()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('holds the globe for one picture after a press or a key, and goes on by itself', () => {
  for (const what of ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup']) {
    press(what)
    expect(widget.useDefaultRenderLoop, what).toBe(false)
    press(what) // a second press does not hold it longer
    vi.advanceTimersByTime(40)
    expect(widget.useDefaultRenderLoop, what).toBe(true)
  }
  press('pointermove') // turning the Earth stays smooth
  expect(widget.useDefaultRenderLoop).toBe(true)
})

it('goes on also when the page draws no pictures', () => {
  vi.stubGlobal('requestAnimationFrame', () => 0)
  press()
  vi.advanceTimersByTime(900)
  expect(widget.useDefaultRenderLoop).toBe(false)
  vi.advanceTimersByTime(200)
  expect(widget.useDefaultRenderLoop).toBe(true)
})

it('never starts a globe again that stopped after an error or was closed', () => {
  widget.useDefaultRenderLoop = false
  press()
  vi.advanceTimersByTime(2000)
  expect(widget.useDefaultRenderLoop).toBe(false)
  widget.useDefaultRenderLoop = true
  press()
  end()
  vi.advanceTimersByTime(2000)
  expect(widget.useDefaultRenderLoop).toBe(false)
  widget.useDefaultRenderLoop = true
  press()
  expect(widget.useDefaultRenderLoop).toBe(true)
})
