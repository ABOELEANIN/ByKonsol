// Two versions of a workflow have different ids: boxes are matched by what they are.
import { describe, expect, it } from 'vitest'
import { boxKeys, compareDraft, matchDraft, matchVersion, runOnDraft } from '@/features/flows/lib/flowCompare'
import type { FlowRow } from '@/features/flows/components/FlowDebug'
import type { Step, WEdge, WNode } from '@/features/flows/components/flowShared'

const box = (id: string, kind: string, more: Partial<WNode> = {}) =>
  ({ id, kind, label: null, step_id: null, config: {}, pos_x: 0, pos_y: 0, ...more }) as WNode
const arrow = (from: string, to: string, branch: 'YES' | 'NO' | null = null) =>
  ({ id: `${from}>${to}`, from_node: from, to_node: to, branch }) as WEdge
const step = (id: string, more: Partial<Step> = {}) =>
  ({ id, name: `Step ${id}`, description: null, sla_hours: null, ...more }) as Step

it('gives each box a key: its step, or its kind and label with a number for the next ones', () => {
  const boxes = [
    box('1', 'TASK', { step_id: 's' }),
    box('2', 'WAIT', { label: ' Two Days ' }),
    box('3', 'WAIT', { label: 'two days' }),
    box('4', 'END'),
  ]
  expect(boxKeys(boxes)).toEqual({ '1': 's:s', '2': 'WAIT:two days', '3': 'WAIT:two days#2', '4': 'END:' })
})

describe('compareDraft', () => {
  const old = {
    nodes: [box('o1', 'START'), box('o2', 'TASK', { step_id: 'a' }), box('o3', 'WAIT', { label: 'Rest' })],
    edges: [arrow('o1', 'o2'), arrow('o2', 'o3')],
    steps: [step('a')],
  }
  const same = {
    nodes: [box('n1', 'START'), box('n2', 'TASK', { step_id: 'a' }), box('n3', 'WAIT', { label: 'Rest' })],
    edges: [arrow('n1', 'n2'), arrow('n2', 'n3')],
    steps: [step('a')],
  }
  it('finds nothing between the same workflow under other ids', () => {
    expect(compareDraft(same, old)).toEqual({ marks: {}, removed: [], arrowsAdded: 0, arrowsRemoved: 0 })
  })
  it('finds new, changed and removed boxes and arrows', () => {
    const now = {
      nodes: [box('n1', 'START', { config: { trigger: 'MANUAL' } }), box('n2', 'TASK', { step_id: 'b' })],
      edges: [arrow('n1', 'n2')],
      steps: [step('b')],
    }
    expect(compareDraft(now, old)).toEqual({
      marks: { n1: 'CHANGED', n2: 'ADDED' },
      removed: ['Step a', 'Rest'],
      ...{ arrowsAdded: 1, arrowsRemoved: 2 },
    })
  })
  it.each([{ name: 'New' }, { sla_hours: 4 }, { description: 'Read this' }])('sees a step with %j', more => {
    expect(compareDraft({ ...same, steps: [step('a', more)] }, old).marks).toEqual({ n2: 'CHANGED' })
  })
  it('sees another branch, and takes everything as new against an empty version', () => {
    const yes = { ...same, edges: [arrow('n1', 'n2', 'YES'), arrow('n2', 'n3')] }
    expect(compareDraft(yes, old)).toMatchObject({ marks: {}, arrowsAdded: 1, arrowsRemoved: 1 })
    expect(compareDraft(same, {})).toMatchObject({ marks: { n1: 'ADDED', n2: 'ADDED', n3: 'ADDED' }, arrowsAdded: 2 })
  })
  it('names a removed box without a label by its kind', () => {
    const nodes = [box('x', 'EMAIL'), box('y', 'OLD_KIND'), box('z', 'TASK', { step_id: 'gone' })]
    expect(compareDraft({ nodes: [], edges: [], steps: [] }, { nodes }).removed).toEqual(['EMAIL', 'OLD_KIND', 'Step'])
  })
})

describe('a run on the draft', () => {
  const row = (node_id: string, status: string) => ({ node_id, status }) as FlowRow
  const draft = { nodes: [box('n1', 'START'), box('n2', 'END')], edges: [arrow('n1', 'n2', 'YES')] }
  it('is put on the boxes of the draft, whatever the ids of its version', () => {
    const version = {
      nodes: [box('v1', 'START'), box('v2', 'END'), box('v3', 'WAIT')],
      edges: [arrow('v1', 'v2', 'YES'), arrow('v1', 'v2', 'NO'), arrow('v1', 'v3')].map((e, i) => ({
        ...e,
        id: `e${i}`,
      })),
    }
    const match = matchVersion(draft, version)
    expect(match).toEqual({ boxes: { v1: 'n1', v2: 'n2' }, arrows: { e0: 'n1>n2' } })
    const rows = [row('v1', 'DONE'), row('v3', 'ACTIVE')]
    const fired = [
      { edge_id: 'e0', fired: true },
      { edge_id: 'e0', fired: false },
      { edge_id: 'e2', fired: true },
    ]
    expect(runOnDraft(rows, fired, match)).toEqual({
      flow: { n1: rows[0] },
      runNode: { n1: 'v1' },
      fired: { 'n1>n2': true },
    })
  })
  it('matches itself when the draft was run', () => {
    expect(matchDraft(draft)).toEqual({ boxes: { n1: 'n1', n2: 'n2' }, arrows: { 'n1>n2': 'n1>n2' } })
  })
})
