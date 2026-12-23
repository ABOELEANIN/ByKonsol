import { describe, expect, it } from 'vitest'
import { recordOf, rowsOf } from '@/shared/lib/answers'

describe('answers of the database', () => {
  it('gives the rows of a list', () => {
    const list = [{ id: 1 }]
    expect(rowsOf<{ id: number }>(list)).toBe(list)
  })
  it.each([[null], [undefined], [{ error: 'x' }], ['text'], [0]])('gives no rows for %j', answer => {
    expect(rowsOf(answer)).toEqual([])
  })
  it('gives a record', () => {
    const one = { id: 1 }
    expect(recordOf<{ id: number }>(one)).toBe(one)
  })
  it.each([[null], [undefined], [[{ id: 1 }]], ['text'], [0], [false]])('gives no record for %j', answer => {
    expect(recordOf(answer)).toBeNull()
  })
})
