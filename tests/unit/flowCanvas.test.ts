import { describe, expect, it } from 'vitest'
import {
  arrowColor,
  arrowMiddle,
  arrowPath,
  arrowText,
  boxesIn,
  fitView,
  inPt,
  outPt,
  placesOf,
  snap,
  withFollowers,
} from '@/features/flows/lib/canvas'
import { H, KIND, W, type FField, type Kind, type WEdge, type WNode } from '@/features/flows/components/flowShared'
import { C } from '@/shared/ui/kit'

const box = (id: string, x = 0, y = 0, kind: Kind = 'TASK') => ({ id, kind, pos_x: x, pos_y: y }) as WNode
const arrow = (more: object = {}) => ({ id: 'e', from_node: 'a', to_node: 'b', branch: null, ...more }) as WEdge

describe('places on the workflow canvas', () => {
  it('stands boxes on a grid', () => expect([snap(14), snap(15), snap(-6)]).toEqual([10, 20, -10]))

  it('remembers where the taken boxes stood', () => {
    expect(placesOf([box('a', 10, 20), box('b')], ['a', 'gone'])).toEqual({ a: { x: 10, y: 20 } })
  })

  it('chooses the boxes a rectangle touches, in every direction it is drawn, never the start', () => {
    const all = [box('s', 0, 0, 'START'), box('a', 0, 0), box('b', 1000, 0), box('c', 0, 1000)]
    expect(boxesIn(all, { x: -10, y: -10 }, { x: 10, y: 10 })).toEqual(['a'])
    expect(boxesIn(all, { x: 1000 - W / 2 + 1, y: H - 1 }, { x: -W / 2, y: -5 })).toEqual(['a', 'b'])
    expect(boxesIn(all, { x: W / 2, y: 0 }, { x: 1000 - W / 2, y: 50 })).toEqual([])
    expect(boxesIn(all, { x: 0, y: H }, { x: 5, y: 1000 })).toEqual([])
  })

  it('follows the arrows, also in a circle', () => {
    const edges = [
      { from_node: 'a', to_node: 'b' },
      { from_node: 'b', to_node: 'c' },
      { from_node: 'c', to_node: 'a' },
      { from_node: 'x', to_node: 'a' },
    ]
    expect([...withFollowers(edges, ['b'])].sort()).toEqual(['a', 'b', 'c'])
  })

  it('shows everything, not closer than 1.2 and not farther than 0.2', () => {
    const one = fitView([box('a', 100, 50)], 1000, 600)
    expect(one.zoom).toBe(1.2)
    expect(one.pan).toEqual({ x: 500 - 100 * 1.2, y: 30 - 40 * 1.2 })
    expect(fitView([box('a'), box('b', 99999)], 1000, 600).zoom).toBe(0.2)
    const two = fitView([box('a'), box('b', 1640)], 1000, 600)
    expect(two.zoom).toBeCloseTo(0.5)
  })
})

describe('arrows of a workflow', () => {
  it('leave YES on the left, NO on the right, and other boxes in the middle', () => {
    expect(outPt(box('a', 0, 0, 'CONDITION'), 'YES')).toEqual({ x: -60, y: H })
    expect(outPt(box('a', 0, 0, 'CONDITION'), 'NO')).toEqual({ x: 60, y: H })
    expect(outPt(box('a', 5), null)).toEqual({ x: 5, y: H })
    expect(inPt(box('a', 5, 6))).toEqual({ x: 5, y: 6 })
  })

  it('go straight down, or around the side when they go back up', () => {
    expect(arrowPath({ x: 0, y: 0 }, { x: 0, y: 200 })).toBe('M 0 0 C 0 100, 0 100, 0 200')
    expect(arrowPath({ x: 0, y: 200 }, { x: 10, y: 0 })).toContain(`, ${W / 2 + 60} 100 S`)
    expect(arrowPath({ x: 0, y: 200 }, { x: -10, y: 0 })).toContain(`, ${-(W / 2 + 60)} 100 S`)
    expect(arrowMiddle({ x: 0, y: 0 }, { x: 100, y: 100 })).toEqual({ x: 50, y: 50 })
    expect(arrowMiddle({ x: 0, y: 100 }, { x: 100, y: 0 })).toEqual({ x: 50 + W / 2 + 60, y: 50 })
    expect(arrowMiddle({ x: 100, y: 100 }, { x: 0, y: 0 })).toEqual({ x: 50 - W / 2 - 60, y: 50 })
  })

  const rules = [{ step_id: 's', field_key: 'weight', op: 'gt', value: '5' }]
  it.each([
    [{ branch: 'YES' }, C.green, 'YES'],
    [{ branch: 'NO' }, C.red, 'NO'],
    [{ config: { fallback: true } }, C.amber, 'FALLBACK'],
    [{ config: { category: 'Late' } }, KIND.AI_ROUTER.color, 'Late'],
    [{ config: { is_else: true } }, 'plain', 'ELSE'],
    [{}, 'plain', ''],
  ])('%j has its colour and words', (more, color, text) => {
    expect(arrowColor(arrow(more), 'plain')).toBe(color)
    expect(arrowText(arrow(more), box('a'), [])).toBe(text)
  })

  it('tells the rule with the name of the field, and asks for a missing category', () => {
    const fields = [{ step_id: 's', field_key: 'weight', label: 'Weight' }] as FField[]
    const e = arrow({ config: { rules } })
    expect(arrowColor(e, 'plain')).toBe(C.orange)
    expect(arrowText(e, box('a'), fields)).toMatch(/^if Weight .*5$/)
    expect(arrowText(arrow(), box('a', 0, 0, 'AI_ROUTER'), [])).toBe('CHOOSE CATEGORY')
    expect(arrowText(arrow({ branch: 'NO' }), box('a', 0, 0, 'APPROVAL'), [])).toBe('REJECTED')
  })
})
