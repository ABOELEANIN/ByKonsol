// What the workflow editor shows, worked out from a draft: names, folders, arrows, speed, the small map and the keys.
import { describe, expect, it } from 'vitest'
import {
  boxTitle,
  closedFolders,
  countIssues,
  drawnArrows,
  folderFrame,
  foldersByBox,
  mapFrame,
  mapItems,
  middle,
  publishState,
  slowestBox,
  speedOf,
} from '@/features/flows/lib/flowGraph'
import { flowKey } from '@/features/flows/components/useFlowKeys'
import type { Ann, Step, WEdge, WNode } from '@/features/flows/components/flowShared'

const box = (id: string, more: Partial<WNode> = {}): WNode => ({
  ...{ id, kind: 'WAIT', label: null, step_id: null, config: {}, pos_x: 0, pos_y: 0 },
  ...more,
})
const arrow = (from: string, to: string, branch: 'YES' | 'NO' | null = null): WEdge => ({
  ...{ id: `${from}-${to}-${branch}`, from_node: from, to_node: to, branch, config: {}, created_at: '' },
})
const folder = (id: string, node_ids: string[], collapsed = true): Ann => ({
  ...{ id, kind: 'GROUP', text: `Folder ${id}`, color: 'blue', pos_x: 0, pos_y: 0, width: 200, node_ids, collapsed },
})

describe('boxTitle', () => {
  const steps = [{ id: 's1', name: 'Pay' }] as Step[]
  it.each([
    [undefined, '?'],
    [box('a', { kind: 'TASK', step_id: 's1', label: 'Other' }), 'Pay'],
    [box('a', { kind: 'TASK', step_id: 'gone' }), 'Step'],
    [box('a', { label: 'Two days' }), 'Two days'],
    [box('a'), 'WAIT'],
    [box('a', { kind: 'END' }), 'End'],
    [box('a', { kind: 'START' }), 'A shipment form is submitted'],
    [box('a', { kind: 'START', config: { trigger: 'MANUAL' } }), 'Started by a button'],
    [box('a', { kind: 'START', config: { trigger: 'WEBHOOK' } }), 'A message arrives (web link)'],
    [box('a', { kind: 'START', config: { trigger: 'SCHEDULE' } }), 'On a schedule'],
    [box('a', { kind: 'START', config: { trigger: 'SCHEDULE', schedule: { every: 'hour' } } }), 'Every hour'],
    [box('a', { kind: 'START', config: { trigger: 'SCHEDULE', schedule: { every: 'day' } } }), 'Every day at 08:00'],
    [
      box('a', { kind: 'START', config: { trigger: 'SCHEDULE', schedule: { every: 'week', at: '10:30' } } }),
      'Every week at 10:30',
    ],
  ])('%j is %s', (n, name) => expect(boxTitle(n, steps)).toBe(name))
})

it('says whether the workflow is published, and whether the draft is ahead', () => {
  expect(publishState(null).t).toBe('DRAFT · NOT PUBLISHED')
  expect(publishState({ flow_version: 0, flow_dirty: true }).t).toBe('DRAFT · NOT PUBLISHED')
  expect(publishState({ flow_version: 3, flow_dirty: true }).t).toBe('PUBLISHED v3 · UNPUBLISHED CHANGES')
  expect(publishState({ flow_version: 3, flow_dirty: false }).t).toBe('PUBLISHED v3 · LIVE')
})

it('counts mistakes and warnings apart', () => {
  const issues = (['ERROR', 'WARNING', 'ERROR'] as const).map(severity => ({ severity, node_id: null, message: '' }))
  expect([countIssues(issues, 'ERROR'), countIssues(issues, 'WARNING')]).toEqual([2, 1])
})

describe('the slowest box', () => {
  const nodes = [
    box('start', { kind: 'START' }),
    box('step', { kind: 'TASK', step_id: 's1' }),
    box('wait', { label: 'Two days' }),
    box('end', { kind: 'END' }),
  ]
  const row = (step_key: string, avg_hours: number | null) => ({ step_key, avg_hours, runs: 2, running: 0 })
  it('is where the work waits longest, not the start or the end', () => {
    const speed = speedOf([row('START:', 99), row('END:', 99), row('s1', 4), row('WAIT:Two days', 48)])
    expect(slowestBox(nodes, speed)).toBe('wait')
    expect(speed.s1).toEqual({ avg: 4, runs: 2, running: 0 })
  })
  it('is none without a speed', () => {
    expect(slowestBox(nodes, null)).toBeNull()
    expect(slowestBox(nodes, speedOf([row('s1', null)]))).toBeNull()
  })
  it('is the first of two that are equal', () => {
    expect(slowestBox(nodes, speedOf([row('s1', 5), row('WAIT:Two days', 5)]))).toBe('step')
  })
})

describe('folders', () => {
  const nodes = [box('a'), box('b', { pos_x: 400, pos_y: 300 }), box('c')]
  it('frames its boxes', () => {
    expect(folderFrame(folder('f', ['a', 'b']), nodes)).toEqual({
      ...{ x0: -144, y0: -44, x1: 544, y1: 426, cx: 200, cy: 145, count: 2 },
    })
    expect(folderFrame(folder('f', ['gone']), nodes)).toBeNull()
  })
  it('is one box when it is closed', () => {
    const shown = closedFolders([folder('f', ['a', 'b']), folder('open', ['c'], false), folder('empty', [])], nodes)
    expect(Object.keys(shown)).toEqual(['g:f'])
    expect(shown['g:f']).toMatchObject({ label: 'Folder f', pos_x: 200, pos_y: 145, count: 2 })
  })
  it('takes over the arrows of the boxes inside, once for each branch', () => {
    const notes = [folder('f', ['a', 'b'])]
    const closed = closedFolders(notes, nodes)
    const boxOf = (id: string) => closed[id] || nodes.find(n => n.id === id)
    const edges = [arrow('a', 'b'), arrow('a', 'c'), arrow('b', 'c'), arrow('c', 'a', 'YES'), arrow('c', 'b', 'NO')]
    const drawn = drawnArrows([...edges, arrow('c', 'gone')], foldersByBox(notes), boxOf)
    expect(drawn.map(d => [d.a.id, d.b.id, d.e.branch, d.redirected])).toEqual([
      ['g:f', 'c', null, true],
      ['c', 'g:f', 'YES', true],
      ['c', 'g:f', 'NO', true],
    ])
  })
  it('leaves arrows alone while it is open', () => {
    const notes = [folder('f', ['a', 'b'], false)]
    const drawn = drawnArrows([arrow('a', 'b')], foldersByBox(notes), id => nodes.find(n => n.id === id))
    expect(drawn).toMatchObject([{ redirected: false }])
  })
})

describe('the small map', () => {
  it('fits everything in 190 by 120', () => {
    const items = mapItems([box('a'), box('b', { pos_x: 1000 })], [], [], new Set(['b']))
    expect(items.map(i => i.s)).toEqual([false, true])
    const m = mapFrame(items)!
    expect(m.w).toBeCloseTo(190)
    expect(m.h).toBeLessThan(120)
    expect([m.x0, m.y0]).toEqual([-200, -80])
    expect(mapFrame([])).toBeNull()
  })
  it('shows notes in their colour, an unknown one in amber', () => {
    const note = (color: string) => ({ ...folder('n', []), kind: 'NOTE' as const, color })
    const [blue, odd, amber] = mapItems([], [], [note('blue'), note('odd'), note('amber')], new Set())
    expect(blue.c).not.toBe(amber.c)
    expect(odd.h).toBe(70)
  })
  it('opens with the boxes in the middle', () => {
    expect(middle([box('a', { pos_x: 100, pos_y: 60 }), box('b', { pos_x: 300, pos_y: 90 })], 900)).toEqual({
      ...{ x: 250, y: -20 },
    })
  })
})

describe('the keys', () => {
  const pressed = (key: string, more: { ctrl?: boolean; shift?: boolean; ro?: boolean; selected?: boolean } = {}) => {
    const { ctrl = false, shift = false, ro = false, selected = true } = more
    let done: string | number | undefined
    const does = (what: string) => () => void (done = what)
    flowKey(
      { key, ctrlKey: ctrl, metaKey: false, shiftKey: shift },
      {
        ...{ on: true, ro, selected, undo: does('undo'), redo: does('redo'), copy: does('copy') },
        ...{ paste: does('paste'), duplicate: does('duplicate'), selectAll: does('selectAll'), group: does('group') },
        ...{ remove: does('remove'), escape: does('escape'), fit: does('fit'), zoomBy: f => void (done = f) },
      },
    )?.()
    return done
  }
  it.each([
    ['z', { ctrl: true }, 'undo'],
    ['Z', { ctrl: true, shift: true }, 'redo'],
    ['y', { ctrl: true }, 'redo'],
    ['c', { ctrl: true }, 'copy'],
    ['c', { ctrl: true, selected: false }, undefined],
    ['c', { ctrl: true, ro: true }, 'copy'],
    ['v', { ctrl: true }, 'paste'],
    ['v', { ctrl: true, ro: true }, undefined],
    ['d', { ctrl: true }, 'duplicate'],
    ['d', { ctrl: true, ro: true }, undefined],
    ['a', { ctrl: true, selected: false }, 'selectAll'],
    ['g', { ctrl: true }, 'group'],
    ['g', { ctrl: true, selected: false }, undefined],
    ['Delete', {}, 'remove'],
    ['Backspace', {}, 'remove'],
    ['Delete', { ro: true }, undefined],
    ['Delete', { selected: false }, undefined],
    ['Escape', {}, 'escape'],
    ['0', {}, 'fit'],
    ['0', { ctrl: true }, undefined],
    ['+', {}, 1.15],
    ['=', {}, 1.15],
    ['-', {}, 0.87],
    ['-', { ctrl: true }, undefined],
    ['z', {}, undefined],
  ])('%s with %j does %s', (key, more, act) => expect(pressed(key, more)).toBe(act))
})
