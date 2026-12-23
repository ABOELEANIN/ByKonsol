import { describe, expect, it } from 'vitest'
import { needed, recordOf, rowsOf, whyNot } from '@/shared/lib/answers'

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

describe('the answer of a save and of a read', () => {
  it('a save that worked gives no reason', () => {
    for (const data of [null, undefined, [{ id: 1 }], true]) expect(whyNot({ error: null, data })).toBe('')
  })
  it('a refused save, and one that changed no row, give a reason', () => {
    expect(whyNot({ error: { message: 'Not for you' }, data: null })).toBe('Not for you')
    expect(whyNot({ error: { message: '' }, data: null })).toBe('Not saved')
    expect(whyNot({ error: null, data: [] })).toBe('Not saved')
  })
  it('a failed read never looks like an empty one', () => {
    expect(needed({ data: null, error: null })).toBeNull()
    expect(() => needed({ data: null, error: { message: 'no connection' } })).toThrow('no connection')
  })
})
