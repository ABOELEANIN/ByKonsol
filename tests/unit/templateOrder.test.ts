import { describe, expect, it } from 'vitest'
import { inOrder, nextPosition, putBefore, shifted, withSteps } from '@/features/flows/lib/templateOrder'
import type { Phase, Step } from '@/features/flows/components/TemplateEditorParts'

const step = (id: string, position: number) => ({ id, position }) as Step
const phase = (id: string, position: number, ...steps: Step[]) => ({ id, position, steps }) as Phase
const seen = (ps: Phase[]) => ps.map(p => `${p.id}${p.position}:${p.steps.map(s => s.id + s.position).join()}`)
const ids = ['a', 'b', 'c']

describe('order of phases and steps', () => {
  it('moves one place, not past the ends', () => {
    expect(shifted(ids, 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(shifted(ids, 'b', 1)).toEqual(['a', 'c', 'b'])
    expect([shifted(ids, 'a', -1), shifted(ids, 'c', 1), shifted(ids, 'x', 1)]).toEqual([null, null, null])
  })
  it('puts one before another, or last', () => {
    expect(putBefore(ids, 'c', 'a')).toEqual(['c', 'a', 'b'])
    expect(putBefore(ids, 'a', null)).toEqual(['b', 'c', 'a'])
    expect(putBefore(ids, 'new', 'b')).toEqual(['a', 'new', 'b', 'c'])
    expect(putBefore(ids, 'a', 'gone')).toEqual(['b', 'c', 'a'])
  })
  it('numbers phases in their new order', () => {
    expect(seen(inOrder([phase('p', 1), phase('q', 2)], ['q', 'gone', 'p']))).toEqual(['q1:', 'p2:'])
  })
  it('a step moved to another phase leaves its own, both are numbered again', () => {
    const phases = [phase('p', 1, step('a', 1), step('b', 2), step('c', 3)), phase('q', 2, step('d', 1)), phase('r', 3)]
    expect(seen(withSteps(phases, 'q', ['a', 'd']))).toEqual(['p1:b1,c2', 'q2:a1,d2', 'r3:'])
  })
  it('the next place is after the last one', () => {
    expect([nextPosition([]), nextPosition([step('a', 4), step('b', 2)])]).toEqual([1, 5])
  })
})
