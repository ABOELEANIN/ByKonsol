// @vitest-environment jsdom
// The replay of My MAP, the boxes of a workflow, and the saved side menu.
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import FlowNodes from '@/features/flows/components/FlowNodes'
import type { Kind, NodeConfig, Step, WNode } from '@/features/flows/components/flowShared'
import type { FlowB } from '@/features/flows/components/useFlowBuilder'
import { boxText, type BoxWorld } from '@/features/flows/lib/boxText'
import { ReplayBar, snapshotAt, trackUntil, type ReplayData } from '@/features/my-map/components/Replay'
import type { MapData } from '@/features/my-map/lib/mapLib'
import { buildTree, storeNavLayout, useNavLayout, type LayoutRow } from '@/features/navigation/components/NavLayout'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  localStorage.clear()
})

const from = '2026-12-20T00:00:00Z'
const at = (hours: number) => Date.parse(from) + hours * 3600e3
const replay = {
  ...{ from, to: '2026-12-20T03:00:00Z', step_min: 60, steps: 4 },
  carriers: {
    v1: [
      [10, 20, 90, 'UNDERWAY', 'A', 0.2],
      [12, 24, 90, 'UNDERWAY', 'A', 0.4],
      [12, 24, null, 'PORT', 'A', null],
      null,
    ],
    v2: [[0, 179, null, 'UNDERWAY', 'B', 0.1], [0, -179, null, 'UNDERWAY', 'B', 0.3], null, null],
  },
  ships: {
    s1: [
      ['IN_TRANSIT', null],
      ['IN_TRANSIT', null],
      ['AT_PORT', 'ALY'],
      ['AT_PORT', 'XXX'],
    ],
    s2: [
      ['AT_PORT', 'ALY'],
      ['IN_TRANSIT', null],
      ['IN_TRANSIT', null],
      ['IN_TRANSIT', null],
    ],
  },
  places: { ALY: [31, 29, 'Alexandria', 'PORT'] },
} as unknown as ReplayData
const live = () =>
  ({
    carriers: [
      { key: 'v1', lat: 50, lon: 50, heading: 1, state: 'PORT', leg: 'A', from_code: 'X', to_code: 'Y', speed_kmh: 30 },
      {
        key: 'v2',
        lat: 51,
        lon: 51,
        heading: 2,
        state: 'PORT',
        leg: 'A',
        from_code: 'X',
        to_code: 'Y',
        from: 'Ex',
        to: 'Why',
      },
      { key: 'v3', lat: 52, lon: 52 },
    ],
    shipments: [
      { id: 's1', status: 'IN_TRANSIT', place_code: null, carrier_key: 'v1', lat: 50, lon: 50 },
      {
        id: 's2',
        status: 'DELIVERED',
        place_code: 'CAI',
        place: 'Cairo',
        carrier_key: null,
        lat: 30,
        lon: 31,
        cx: { hold: true },
      },
      { id: 's3', status: 'DELIVERED', place_code: 'CAI', carrier_key: null, lat: 30, lon: 31 },
    ],
  }) as unknown as MapData

describe('the replay', () => {
  it('moves carriers between two steps, also over the date line, and swaps the ends on the way back', () => {
    const then = snapshotAt(live(), replay, at(0.5))
    expect(then.carriers[0]).toMatchObject({ lat: 11, lon: 22, state: 'UNDERWAY', speed_kmh: 30, from_code: 'X' })
    expect(then.carriers[0].progress).toBeCloseTo(0.3)
    expect(Math.abs(then.carriers[1].lon)).toBe(180)
    expect(then.carriers[1]).toMatchObject({ from_code: 'Y', to_code: 'X', from: 'Why', to: 'Ex', heading: 2 })
    expect(then.carriers[2]).toMatchObject({ lat: 52 })
    expect(snapshotAt(live(), replay, at(2)).carriers[0]).toMatchObject({ nav: 'Moored', speed_kmh: 0, progress: null })
  })

  it('leaves the live shipments where they are', () => {
    const now = live()
    const then = snapshotAt(now, replay, at(0))
    expect(then.shipments[0]).toMatchObject({ lat: 10, lon: 20 })
    expect(now).toEqual(live()) // back to live shows the live places again
  })

  it('shows a shipment in the state and at the place of that time', () => {
    const then = (hours: number) => snapshotAt(live(), replay, at(hours)).shipments
    expect(then(0)[1]).toMatchObject({ status: 'AT_PORT', place: 'Alexandria', lat: 31, cx: { hold: false } })
    expect(then(1)[1]).toMatchObject({ status: 'IN_TRANSIT', place: null, lat: 30 })
    expect(then(2)[0]).toMatchObject({ status: 'AT_PORT', place: 'Alexandria', lat: 31, lon: 29 })
    expect(then(3)[0]).toMatchObject({ place_code: 'XXX', lat: 50 })
    expect(then(3)[2]).toMatchObject({ status: 'DELIVERED', place_code: 'CAI' })
  })

  it('draws the way made so far, and nothing for a carrier without a history', () => {
    expect(trackUntil(replay, 'v1', at(9))).toEqual([
      { lat: 10, lon: 20, f: 0.2 },
      { lat: 12, lon: 24, f: 0.4 },
    ])
    expect(trackUntil(replay, 'v2', at(0))).toEqual([{ lat: 0, lon: 179, f: 0.9 }])
    expect(trackUntil(replay, 'v9', at(0))).toBeNull()
  })

  it('is stopped by moving the time, and says why there is no history', async () => {
    const does = { onT: vi.fn(), onPlay: vi.fn(), onHours: vi.fn(), onSpeed: vi.fn(), onClose: vi.fn() }
    const bar = {
      rp: replay,
      t: at(1),
      playing: true,
      hours: 24,
      speed: 1,
      loading: false,
      err: '',
      narrow: false,
      ...does,
    }
    const none = null as unknown as ReplayData
    const part = await partOf(ReplayBar, bar)
    await part.press('Pause')
    expect(does.onPlay).toHaveBeenLastCalledWith(false)
    await part.type(String(at(2)), 'input[type=range]')
    expect(does.onT).toHaveBeenCalledWith(at(2))
    await part.type('72', '[aria-label=Period]')
    await part.type('12', '[aria-label=Speed]')
    expect([does.onHours.mock.lastCall, does.onSpeed.mock.lastCall]).toEqual([[72], [12]])
    await part.press('Back to live')
    expect(does.onClose).toHaveBeenCalledTimes(1)
    await part.show({ ...bar, rp: none, playing: false, err: 'Down', narrow: true })
    expect(part.text()).toContain('Down')
    expect(part.text()).not.toContain('Planned route')
    expect(part.button('Play')?.disabled).toBe(true)
    await part.show({ ...bar, rp: none, loading: true })
    expect(part.text()).toContain('Loading the history…')
    await part.leave()
  })
})

const world: BoxWorld = {
  phases: [{ id: 'p', name: 'Port' }],
  fields: [],
  depts: [{ id: 'd', name: 'Customs' }],
  fns: [{ id: 'f', name: 'Broker' }],
  assigned: new Set(['s1']),
  tplList: [{ id: 't', name: 'Import' }],
}
const box = (kind: Kind, config: NodeConfig = {}, more: Partial<WNode> = {}): WNode => ({
  ...{ id: 'b', kind, label: null, step_id: null, config, pos_x: 0, pos_y: 0 },
  ...more,
})
const step = (id: string, sla_hours: number | null = null) => ({ id, name: 'Step', phase_id: 'p', sla_hours }) as Step

describe('the small line of a box', () => {
  it.each<[Kind, NodeConfig, string]>([
    ['START', {}, 'Trigger'],
    ['END', {}, ''],
    ['TASK', {}, ''],
    ['APPROVAL', { approver: 'ASSIGNMENTS' }, 'Approver: assigned departments'],
    ['APPROVAL', {}, "Approver: starter's manager"],
    ['WAIT', { amount: 3, unit: 'hours' }, 'Wait 3 hours'],
    ['WAIT', {}, 'Wait ? days'],
    ['CONDITION', {}, 'No rule yet'],
    ['EMAIL', { to: ['a@example.com'], department_ids: ['d', 'gone'] }, 'To: a@example.com, Customs'],
    ['EMAIL', {}, 'To: nobody yet'],
    ['WEBHOOK', { url: 'https://example.com' }, 'POST https://example.com'],
    ['WEBHOOK', {}, 'No web address yet'],
    ['NOTIFY', { department_ids: ['d'], function_ids: ['f'] }, 'To: Customs, Broker'],
    ['NOTIFY', {}, 'To: everyone'],
    ['AI_AGENT', { goal: 'Book', tools: [{}, {}] }, 'Goal: Book · 2 tools'],
    ['AI_AGENT', {}, 'No goal yet'],
    ['AI_ROUTER', { categories: [{ name: 'A' }, { name: 'B' }] }, 'A / B'],
    ['AI_ROUTER', { categories: [] }, 'No categories yet'],
    ['AI_EXTRACT', { fields: [{ label: 'Date' }, { key: 'no' }] }, 'Finds: Date, no'],
    ['AI_EXTRACT', {}, 'No fields yet'],
    ['AI_WRITE', { instruction: 'Thank them' }, 'free: Thank them'],
    ['AI_WRITE', {}, 'No instruction yet'],
    ['AI_GUARD', { text: '{answer}' }, 'Checks {answer}'],
    ['AI_GUARD', {}, 'No text to check yet'],
    ['SUBFLOW', { template_id: 't' }, 'Runs “Import”'],
    ['SUBFLOW', { template_id: 'gone' }, 'Runs “another workflow”'],
    ['SUBFLOW', {}, 'No workflow chosen yet'],
  ])('%s %j', (kind, config, text) => expect(boxText(box(kind, config), undefined, world)).toBe(text))

  it('of a step: its phase, its limit, and that nobody has it', () => {
    expect(boxText(box('TASK'), step('s1', 4), world)).toBe('Port · SLA 4h')
    expect(boxText(box('DECISION'), step('s2'), world)).toBe('Port · NOT ASSIGNED')
  })
  it('of a condition: its rule', () => {
    const rules = [{ field: 'total', op: 'eq', value: '5' }] as unknown as NodeConfig['rules']
    expect(boxText(box('CONDITION', { rules }), undefined, world)).not.toBe('No rule yet')
  })
})

it('the boxes show their faults, their changes and what a run did', async () => {
  const boxes = [
    box('START', {}, { id: 'a' }),
    box('CONDITION', { pin: { outcome: 'YES' } }, { id: 'b' }),
    box('WAIT', {}, { id: 'c' }),
    box('END', {}, { id: 'd' }),
  ]
  const issues: Record<string, object[]> = {
    b: [
      { severity: 'ERROR', message: 'No rule' },
      { severity: 'WARNING', message: 'Odd' },
    ],
    c: [{ severity: 'WARNING', message: 'No time' }],
  }
  const onDown = vi.fn()
  const m = (more: object = {}) =>
    ({
      ...{ ...world, accent: '#fff', speed: null, hover: 'd', sel: new Set(['a']), ro: false, diff: null },
      ...{ replay: null, rmap: { flow: {} }, stepOf: () => undefined, issueFor: (id: string) => issues[id] || [] },
      ...{ title: (n: WNode) => `Box ${n.id}`, visible: boxes, onDown, slowest: 'c', ...more },
    }) as unknown as FlowB
  const part = await partOf(FlowNodes, { m: m() })
  const node = (id: string) => part.at.querySelector<HTMLElement>(`[data-node=${id}]`)!
  expect(node('b').querySelector('[role=img]')?.getAttribute('aria-label')).toBe('No rule. Odd')
  expect(node('b').textContent).toContain('!2')
  expect(node('c').textContent).toContain('?')
  expect(node('b').querySelectorAll('[title^="Drag to draw"]')).toHaveLength(2)
  expect(node('d').querySelector('[title^="Drag to draw"]')).toBeNull()
  const drag = node('b').querySelectorAll('[title^="Drag to draw"]')[1]
  await act(async () => drag.dispatchEvent(new Event('pointerdown', { bubbles: true })))
  expect(onDown.mock.calls[0].slice(1)).toEqual(['link', 'b', 'NO'])

  await part.show({ m: m({ ro: true, diff: { marks: { a: 'ADDED', c: 'CHANGED' } } }) })
  expect(node('a').textContent).toContain('NEW')
  expect(node('c').textContent).toContain('CHANGED')
  expect(part.at.querySelector('[title^="Drag to draw"]')).toBeNull()

  const entered_at = '2026-12-24T00:00:00Z'
  const flow = {
    a: { status: 'DONE', entered_at, done_at: entered_at },
    b: { status: 'DONE', outcome: 'YES', entered_at, done_at: entered_at },
    c: { status: 'SKIPPED', entered_at, done_at: null },
  }
  await part.show({ m: m({ replay: { id: 'r' }, rmap: { flow } }) })
  expect([node('a'), node('c'), node('d')].map(n => n.style.opacity)).toEqual(['1', '0.5', '0.35'])
  await part.leave()
})

const row = (id: string, more: Partial<LayoutRow> = {}): LayoutRow => ({
  ...{ id, parent_id: null, kind: 'link', href: null, group_key: null, label: null, color: null, sort_order: 1 },
  ...{ hidden: false, ...more },
})
const link = (href: string) => ({ href, label: href, icon: 'x', roles: [] })
const shape = (nodes: ReturnType<typeof buildTree>): unknown[] =>
  nodes.map(n => (n.type === 'link' ? n.item.href : [n.label, ...shape(n.children)]))

describe('the saved side menu', () => {
  const groups = [
    {
      key: 'OPS',
      label: 'Betrieb',
      color: '#1',
      items: [link('/orders'), link('/admin/goods&services'), link('/new')],
    },
    { key: 'ADM', label: 'Admin', color: '#2', items: [link('/people'), link('/home')] },
  ]
  const builtIn = [{ key: 'OPS', label: 'Operations' }]

  it('keeps its order, finds moved pages, hides what is hidden, and places new pages in their own group', () => {
    const rows = [
      row('g', { kind: 'group', group_key: 'OPS', label: 'Operations', sort_order: 2 }),
      row('own', { kind: 'group', label: 'Mine', sort_order: 1 }),
      row('empty', { kind: 'group', label: 'Empty', sort_order: 3 }),
      row('1', { parent_id: 'g', href: '/admin/items', sort_order: 2 }),
      row('2', { parent_id: 'own', href: '/orders' }),
      row('3', { parent_id: 'g', href: '/not-allowed' }),
      row('4', { parent_id: 'g' }),
      row('5', { parent_id: 'gone', href: '/people' }),
      row('6', { href: '/hidden', hidden: true }),
    ]
    expect(shape(buildTree(rows, [link('/home'), link('/hidden')], groups, builtIn))).toEqual([
      '/home',
      ['Mine', '/orders'],
      ['Betrieb', '/admin/goods&services', '/new'], // a group that kept its name is shown in the language of the reader
      ['Admin', '/people'],
    ])
  })

  it('is shown from the browser first, then from the database, and is read again when it was changed', async () => {
    localStorage.setItem('byk-nav-layout', JSON.stringify([row('old')]))
    server.answers['rpc.fn_nav_menu_get'] = { error: { message: 'Down' } }
    const { now, leave } = await screenOf(useNavLayout)
    expect(now.is).toMatchObject([{ id: 'old' }])
    await act(async () => storeNavLayout([row('new')]))
    expect(localStorage.getItem('byk-nav-layout')).toContain('"new"')
    server.answers['rpc.fn_nav_menu_get'] = [row('saved')]
    await act(async () => storeNavLayout([row('new')]))
    expect(now.is).toMatchObject([{ id: 'saved' }])
    server.answers['rpc.fn_nav_menu_get'] = []
    await act(async () => storeNavLayout(null))
    expect(now.is).toBeNull()
    expect(localStorage.getItem('byk-nav-layout')).toBeNull()
    await leave()
    localStorage.setItem('byk-nav-layout', '{odd')
    const second = await screenOf(useNavLayout)
    expect(second.now.is).toBeNull()
    await second.leave()
  })
})
