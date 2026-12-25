import { describe, expect, it } from 'vitest'
import { add, minus, percentOf, round, times } from '@/shared/lib/exact'

describe('exact arithmetic for money', () => {
  it('leaves no residue behind', () => {
    expect(0.3 - 0.1 - 0.2).not.toBe(0)
    expect(minus(0.3, [0.1, 0.2])).toBe(0)
    expect(add([0.1, 0.2])).toBe(0.3)
    expect(minus(1_234_567_890.12, ['1234567890.11'])).toBe(0.01)
    expect(add(Array(1000).fill(0.01))).toBe(10)
  })
  it('rounds half away from zero, like the database', () => {
    expect([round(1.005), round(-1.005), round('2.675'), round(0.125, 2), round(1.0049)]).toEqual([
      1.01, -1.01, 2.68, 0.13, 1,
    ])
    expect([percentOf(100.5, 1), percentOf('100', '1.005'), percentOf(33.35, 10)]).toEqual([1.01, 1.01, 3.34])
    expect([times(1.15, 3, 1), times('-0.5', 0.05, 2)]).toEqual([3.5, -0.03])
  })
  it('counts what is no number as 0, and reads an exponent', () => {
    expect([round('x'), round(null), round(undefined), round(''), round(Infinity)]).toEqual([0, 0, 0, 0, 0])
    expect([round(1e-7, 8), round(1.5e3), round('.5', 1)]).toEqual([1e-7, 1500, 0.5])
  })
})
