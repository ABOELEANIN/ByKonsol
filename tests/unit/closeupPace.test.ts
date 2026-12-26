import { describe, expect, it } from 'vitest'
import { Pace } from '@/features/my-map/lib/pace'

/** Runs the page for a while; a picture keeps it busy for `cost` ms, otherwise it turns every 16 ms */
function run(pace: Pace, cost: number, turns: number, from = 1000) {
  let now = from
  let drawn = 0
  let shadows = true
  for (let i = 0; i < turns; i++) {
    const draw = pace.due(now)
    if (draw) {
      drawn++
      shadows = pace.shadows(shadows)
    }
    now += draw ? cost : 16
  }
  return { now, drawn, shadows, busy: (drawn * cost) / (now - from) }
}

describe('the pace of the My MAP close-up', () => {
  it('draws at every turn on a quick device, with moving shadows', () => {
    const r = run(new Pace(), 16, 200)
    expect(r.drawn).toBe(200)
    expect(r.shadows).toBe(true)
  })

  it('leaves a slow device more free time than drawing time', () => {
    const r = run(new Pace(), 400, 400)
    expect(r.drawn).toBeGreaterThan(5)
    expect(r.busy).toBeLessThan(0.6)
    expect(r.shadows).toBe(false)
  })

  it('never rests longer than a second and a half', () => {
    const pace = new Pace()
    const { now } = run(pace, 5000, 5)
    expect(pace.due(now + 5000 + 1500)).toBe(true)
  })

  it('does not count one hiccup, and gets quick again after a slow start', () => {
    const pace = new Pace()
    const a = run(pace, 16, 20)
    const b = run(pace, 300, 1, a.now)
    expect(pace.slow).toBe(0)
    const c = run(pace, 300, 60, b.now)
    expect(pace.slow).toBeGreaterThan(0)
    const d = run(pace, 16, 400, c.now)
    expect(pace.slow).toBe(0)
    expect(d.shadows).toBe(true)
  })

  it('does not take time in the background for a slow picture', () => {
    const pace = new Pace()
    const { now } = run(pace, 16, 20)
    pace.pause()
    expect(pace.due(now + 60_000)).toBe(true)
    expect(pace.slow).toBe(0)
  })
})
