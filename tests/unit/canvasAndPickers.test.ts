// @vitest-environment jsdom
// The workflow drawing (view, folders, notes, bars and arrows), and the pickers: whom to act for, HS codes, new external
// organizations, types of goods, lists of Master Data and the organizations of the portal.
import { act, useState, type PointerEvent, type WheelEvent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ refresh: vi.fn() }) }))
import type { ActAsState } from '@/features/access/components/actAsShared'
import { useActPicker } from '@/features/access/hooks/useActPicker'
import CompaniesClient from '@/features/company/components/CompaniesClient'
import { ArrowLabel, ArrowLines } from '@/features/flows/components/canvas/Arrows'
import { CompareBar, ReplayBar, SelectionBar } from '@/features/flows/components/canvas/Bars'
import type { CanvasIn } from '@/features/flows/components/canvas/canvasIn'
import { useCanvasFolders } from '@/features/flows/components/canvas/useCanvasFolders'
import { useCanvasView } from '@/features/flows/components/canvas/useCanvasView'
import type { Ann, WNode } from '@/features/flows/components/flowShared'
import type { FlowB } from '@/features/flows/components/useFlowBuilder'
import { useFlowNotes } from '@/features/flows/components/useFlowNotes'
import { useFlowView } from '@/features/flows/components/useFlowView'
import { mapFrame } from '@/features/flows/lib/flowGraph'
import type { ItemForm } from '@/features/items/components/item/ItemFields'
import { HsField } from '@/features/items/components/item/HsField'
import { TypeDrawer, TypesTable } from '@/features/items/components/RecipeTypes'
import { asRow, type Meta } from '@/features/items/components/recipesShared'
import type { Me, Tbl } from '@/features/master-data/components/masterTablesShared'
import { TableList } from '@/features/master-data/components/tables/TableList'
import type { MasterTablesM } from '@/features/master-data/hooks/useMasterTables'
import { AddPartner } from '@/features/partners/components/list/AddPartner'
import type { RoleType } from '@/features/partners/components/partnersShared'
import type { Db } from '@/infra/supabase/types'

const NO = { error: { message: 'Not allowed' } }
const flash = vi.fn()
let server: ReturnType<typeof fakeDb>
let page: { leave: () => Promise<unknown> } | null
const db = () => server.db as unknown as Db
const start = (answers: Record<string, unknown> = {}) => {
  server = fakeDb(answers)
  client.db = server.db
}
const kept = async <T>(opened: Promise<T & { leave: () => Promise<unknown> }>) => {
  const p = await opened
  page = p
  return p
}
const wait = (ms: number) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call') as Record<string, unknown> | undefined
const NOTES = 'workflow_annotations'
const node = (id: string, kind: string, pos_x = 0, pos_y = 0) => ({ id, kind, label: id, pos_x, pos_y }) as WNode
const ALL = [node('s', 'START'), node('a', 'STEP', 100, 200), node('b', 'CONDITION', 300, 150)]
const nodeById = (id: string) => ALL.find(n => n.id === id)
beforeEach(() => {
  flash.mockClear()
  start()
  page = null
})
afterEach(async () => {
  await page?.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the view of the workflow drawing', () => {
  const at = () => {
    const el = document.createElement('div')
    el.getBoundingClientRect = () => ({ left: 10, top: 20, width: 800, height: 400 }) as DOMRect
    Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 400 } })
    return el
  }
  const view = (more: object = {}) =>
    kept(
      screenOf(() => {
        const [zoom, setZoom] = useState(1)
        const [pan, setPan] = useState({ x: 0, y: 0 })
        const [boxRef] = useState({ current: at() as HTMLDivElement | null })
        const p = { zoom, setZoom, pan, setPan, boxRef, box: { w: 800, h: 400 }, visible: ALL, gnodes: {}, ...more }
        return { zoom, pan, el: boxRef.current, ...useCanvasView(p as object as CanvasIn) }
      }),
    )
  const wheel = (more: object) => ({ deltaX: 5, deltaY: 30, clientX: 410, clientY: 220, ...more }) as WheelEvent

  it('the wheel moves it, with Ctrl it zooms and keeps the place under the mouse', async () => {
    const s = await view()
    await s.does(h => h.onWheel(wheel({})))
    expect(s.now.is.pan).toEqual({ x: -5, y: -30 })
    const before = s.now.is.toWorld(410, 220)
    await s.does(h => h.onWheel(wheel({ ctrlKey: true, deltaY: -1 })))
    expect(s.now.is.zoom).toBeCloseTo(1.1)
    expect(s.now.is.toWorld(410, 220).x).toBeCloseTo(before.x)
    await s.does(h => h.onWheel(wheel({ metaKey: true })))
    await s.does(h => h.zoomAt(9))
    expect(s.now.is.zoom).toBe(1.6)
    await s.does(h => h.zoomAt(0))
    expect(s.now.is.zoom).toBe(0.2)
  })

  it('the page behind it does not move with the wheel', async () => {
    const s = await view()
    const turn = new Event('wheel', { cancelable: true })
    s.now.is.el?.dispatchEvent(turn)
    expect(turn.defaultPrevented).toBe(true)
  })

  it('shows the whole workflow, and gives a new box the middle of the window', async () => {
    const s = await view()
    expect(s.now.is.centreSlot()).toMatchObject({ after: null, x: 400, y: 200 })
    await s.does(h => h.fit())
    expect(s.now.is.zoom).toBeLessThanOrEqual(1.2)
    expect(s.now.is.pan).not.toEqual({ x: 0, y: 0 })
    await s.leave()
    const empty = await view({ visible: [] })
    await empty.does(h => h.fit())
    expect(empty.now.is.zoom).toBe(1)
    await empty.leave()
    expect((await view({ boxRef: { current: null } })).now.is.centreSlot()).toMatchObject({ x: 0, y: 0 })
  })

  it('opens with the first boxes in the middle, once, and follows the size of the window', async () => {
    let resized = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(f: () => void) {
          resized = f
        }
        observe() {}
        disconnect() {}
      },
    )
    const s = await kept(
      screenOf(() => {
        const [loading, setLoading] = useState(true)
        const [nodes, setNodes] = useState(ALL)
        const v = useFlowView(nodes, loading)
        if (!v.boxRef.current) v.boxRef.current = at() as HTMLDivElement
        return { ...v, setLoading, setNodes }
      }),
    )
    expect(s.now.is.pan).toEqual({ x: 0, y: 40 })
    await s.does(h => h.setLoading(false))
    expect(s.now.is.pan).toEqual({ x: 250, y: 40 })
    await s.does(h => h.setNodes([node('x', 'STEP', 900, 900)]))
    expect(s.now.is.pan).toEqual({ x: 250, y: 40 })
    await s.does(h => {
      h.recentre()
      h.setNodes([node('x', 'STEP', 900, 900)])
    })
    expect(s.now.is.pan).toEqual({ x: -500, y: -860 })
    await s.does(() => resized())
    expect(s.now.is.box).toEqual({ w: 800, h: 400 })
    expect(s.now.is.centre()).toEqual({ x: 900, y: 1060 })
    const frame = mapFrame([{ x: 0, y: 0, w: 100, h: 100 } as Parameters<typeof mapFrame>[0][number]])
    const click = { currentTarget: at(), clientX: 10, clientY: 20 } as unknown as PointerEvent<SVGSVGElement>
    await s.does(h => h.jump(click, frame))
    expect(s.now.is.pan).toEqual({ x: 480, y: 280 })
    await s.does(h => h.jump(click, null))
    expect(s.now.is.pan).toEqual({ x: 480, y: 280 })
  })
})

describe('folders of boxes', () => {
  const GROUP = { id: 'g1', kind: 'GROUP', text: 'Customs', collapsed: true, node_ids: ['a', 'b'] } as Ann
  const setSel = vi.fn()
  const folders = async (more: object = {}) => {
    let notes = [GROUP]
    const setNotes = (f: (as: Ann[]) => Ann[]) => (notes = f(notes))
    const run = async (fn: () => PromiseLike<{ error: unknown }>, ok: string) => {
      const { error } = await fn()
      if (!error) flash(ok)
      return !error
    }
    const p = { templateId: 't1', supabase: db(), flash, sel: new Set(['s', 'a', 'b']), setSel, setNotes, ro: false }
    const s = await kept(
      screenOf(() => useCanvasFolders({ ...p, nodeById, run, memberOf: {}, ...more } as object as CanvasIn)),
    )
    return { ...s, open: () => !notes[0].collapsed }
  }

  it('need two boxes that are in no folder yet, and a name', async () => {
    const few = await folders({ sel: new Set(['s', 'a']) })
    await few.does(h => h.groupSel())
    expect(flash.mock.calls[0][0]).toContain('at least two boxes')
    const taken = await folders({ memberOf: { b: GROUP } })
    await taken.does(h => h.groupSel())
    expect(flash.mock.calls[1][0]).toContain('already in a folder')
    vi.stubGlobal('prompt', () => ' ')
    await (await folders()).does(h => h.groupSel())
    expect(server.writes()).toEqual([])
    vi.stubGlobal('prompt', () => ' Papers ')
    await (await folders()).does(h => h.groupSel())
    expect(server.last(NOTES, 'insert')).toMatchObject({
      ...{ kind: 'GROUP', text: 'Papers', node_ids: ['a', 'b'] },
    })
    expect(setSel).toHaveBeenCalledWith(new Set())
  })

  it('open and close at once, and go back when that is refused; a reader only sees it', async () => {
    start({ [`${NOTES}.update`]: [{ id: 'g1' }] })
    const s = await folders()
    await s.does(h => h.toggleGroup(GROUP))
    expect(s.open()).toBe(true)
    server.answers[`${NOTES}.update`] = NO
    const refused = await folders()
    await refused.does(h => h.toggleGroup(GROUP))
    expect([refused.open(), flash.mock.calls.at(-1)]).toEqual([false, ['Not allowed', false]])
    const asked = server.calls.length
    const reader = await folders({ ro: true })
    await reader.does(h => h.toggleGroup(GROUP))
    expect([reader.open(), server.calls.length]).toEqual([true, asked])
  })

  it('get another name and are taken apart', async () => {
    const s = await folders()
    vi.stubGlobal('prompt', () => 'Customs')
    await s.does(h => h.renameGroup(GROUP))
    expect(server.calls).toEqual([])
    vi.stubGlobal('prompt', () => 'Port')
    await s.does(h => h.renameGroup(GROUP))
    expect(server.calls.at(-1)?.value).toEqual({ text: 'Port' })
    await s.does(h => h.ungroup(GROUP))
    expect(server.calls.at(-1)?.verb).toBe('delete')
  })
})

describe('notes on the drawing', () => {
  const NOTE = { id: 'n1', text: 'Ask the bank', color: 'amber' } as Ann
  const load = vi.fn(async () => {})
  const notes = (ro = false) =>
    kept(
      screenOf(() => {
        const [list, setNotes] = useState([NOTE])
        const p = { supabase: db(), templateId: 't1', ro, flash, load, checkpoint: async () => {} }
        return { list, ...useFlowNotes({ ...p, setNotes, centre: () => ({ x: 500, y: 300 }) }) }
      }),
    )
  beforeEach(() => load.mockClear())

  it('a new one stands in the middle and is open for writing', async () => {
    const s = await notes()
    await s.does(h => h.addNote())
    expect(server.last(NOTES, 'insert')).toMatchObject({ kind: 'NOTE', pos_x: 390, pos_y: 260 })
    server.answers[`${NOTES}.insert`] = { id: 'n9' }
    await s.does(h => h.addNote(1, 2))
    expect(server.calls[1].value).toMatchObject({ pos_x: 1, pos_y: 2 })
    expect(s.now.is.noteEdit).toBe('n9')
    server.answers[`${NOTES}.insert`] = NO
    await s.does(h => h.addNote())
    expect(flash).toHaveBeenCalledWith('Not allowed', false)
  })

  it('a change that is refused shows again what is saved', async () => {
    start({ [`${NOTES}.update`]: [{ id: 'n1' }] })
    const s = await notes()
    await s.does(h => h.saveNote(NOTE, { text: 'Ask the bank' }))
    expect(server.calls).toEqual([])
    await s.does(h => h.saveNote(NOTE, { text: 'Done' }))
    expect([s.now.is.list[0].text, load.mock.calls.length]).toEqual(['Done', 0])
    server.answers[`${NOTES}.update`] = NO
    await s.does(h => h.saveNote(NOTE, { color: 'blue' }))
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('a reader changes nothing', async () => {
    const s = await notes(true)
    await s.does(h => h.addNote())
    await s.does(h => h.saveNote(NOTE, { text: 'x' }))
    expect(server.calls).toEqual([])
    expect(flash).toHaveBeenCalledWith('View only', false)
  })
})

describe('the bars and arrows of the drawing', () => {
  const calls = { setEdgeEdit: vi.fn(), setAdding: vi.fn(), exitReplay: vi.fn(), setInspect: vi.fn(), setSel: vi.fn() }
  const m = (more: object) => ({ accent: '#129AF1', nodeById, ro: false, ...calls, ...more }) as object as FlowB
  const arrow = (id: string, config: object = {}, more: object = {}) => ({
    e: { id, from_node: 'a', to_node: 'b', branch: null, config, label: '' },
    ...{ a: ALL[1], b: ALL[2], redirected: false, ...more },
  })

  it('one chosen box cannot go into a folder, and a reader may only copy', async () => {
    const p = await kept(partOf(SelectionBar, { m: m({ sel: new Set(['a']) }) }))
    expect([p.button('PUT IN FOLDER')?.disabled, p.button('DELETE')?.disabled]).toEqual([true, false])
    await p.press('CLEAR')
    expect(calls.setSel).toHaveBeenCalledWith(new Set())
    await p.show({ m: m({ sel: new Set(['a', 'b']), ro: true }) })
    expect([p.button('PUT IN FOLDER')?.disabled, p.button('COPY')?.disabled]).toEqual([true, false])
  })

  it('a replayed test run says what it waits for', async () => {
    const replay = { is_test: true, reference: 'T-1', flow_status: 'RUNNING', done: 1, total: 3 } as never
    const rmap = { flow: { a: { status: 'ACTIVE' } }, fired: {} }
    const p = await kept(partOf(ReplayBar, { m: m({ rmap, setPicker: vi.fn() }), replay }))
    expect(p.text()).toContain('1 of 3 boxes reached are finished · updating live')
    await p.press('EXIT REPLAY')
    expect([calls.exitReplay.mock.calls.length, calls.setInspect.mock.calls.at(-1)]).toEqual([1, [null]])
    const done = { reference: 'R-2', flow_status: 'COMPLETED', done: 3, total: 3 } as never
    await p.show({ m: m({ rmap: { flow: {}, fired: {} }, setPicker: vi.fn() }), replay: done })
    expect(p.text()).toContain('Run R-2')
    expect(p.text()).not.toContain('click the blue box')
  })

  it('a comparison names the first three that are gone', async () => {
    const marks = { a: 'ADDED', b: 'CHANGED', c: 'ADDED' } as const
    const diff = { label: 'version 2', marks, removed: ['K', 'L', 'M', 'N'], arrowsAdded: 1, arrowsRemoved: 0 }
    const p = await kept(partOf(CompareBar, { diff, onClose: vi.fn() }))
    expect(p.text()).toContain('2 new')
    expect(p.text()).toContain('4 removed (K, L, M…)')
    await p.show({ diff: { ...diff, removed: [] }, onClose: vi.fn() })
    expect(p.text()).toContain('0 removed·')
  })

  it('arrows: broken lines for "else", in a replay by whether they were taken', async () => {
    const drawn = [arrow('e1'), arrow('e2', { is_else: true }), arrow('e3', {}, { redirected: true })]
    const p = await kept(partOf(ArrowLines, { m: m({ drawn, rmap: { fired: {} }, linkTo: null }) }))
    const dashes = () =>
      [...p.at.querySelectorAll('svg > path')].map(x => [x.getAttribute('stroke-dasharray'), x.getAttribute('opacity')])
    expect(dashes().map(d => d[0])).toEqual([null, '5 4', '5 4'])
    await p.show({
      m: m({
        ...{ drawn, replay: {}, rmap: { fired: { e1: true, e2: false } } },
        ...{ linking: { id: 'b', branch: 'NO' }, linkTo: { x: 9, y: 9 } },
      }),
    })
    expect(dashes()).toEqual([
      [null, '1'],
      ['5 4', '0.45'],
      [null, '0.2'],
      ['4 4', null],
    ])
  })

  it('the words on an arrow open its rules, and the + puts a box in it', async () => {
    const one = { arrow: arrow('e1') as never, m: m({ allFields: [] }) }
    const p = await kept(partOf(ArrowLabel, one))
    const [words, plus] = p.at.querySelectorAll('button')
    await act(async () => words.click())
    expect(calls.setEdgeEdit.mock.calls.at(-1)?.[0]).toMatchObject({ id: 'e1' })
    await act(async () => plus.click())
    expect(calls.setAdding.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'TASK', slot: { after: 'a', before: 'b' } })
    await p.show({ ...one, m: m({ allFields: [], ro: true }) })
    expect(p.at.querySelectorAll('button')).toHaveLength(1)
  })
})

describe('whom to act for', () => {
  const picker = (st: Partial<ActAsState> | null) => kept(screenOf(() => useActPicker(st as ActAsState | null)))

  it('the portal team chooses a customer first; the lists are asked for when the window opens', async () => {
    start({ 'rpc.fn_act_as_customers': [{ customer_id: 'c1' }], 'rpc.fn_act_as_parties_for_v2': [{ id: 'p1' }] })
    const s = await picker({ platform: true, types: ['CUS', 'VND'], active: false })
    expect(server.calls).toEqual([])
    await s.does(h => h.show())
    await wait(10) // the customers first
    await wait(300)
    expect(sent('fn_act_as_parties_for_v2')).toEqual({ p_customer: 'c1', p_type: 'CUS', p_q: null })
    await s.does(h => h.setQ('mill'))
    await wait(300)
    expect(sent('fn_act_as_parties_for_v2')).toMatchObject({ p_q: 'mill' })
    await s.does(h => h.pickType('VND'))
    expect([s.now.is.type, s.now.is.q, s.now.is.parties.rows]).toEqual(['VND', '', null])
    await s.does(h => h.pickCustomer('c2'))
    await wait(300)
    expect(sent('fn_act_as_parties_for_v2')).toEqual({ p_customer: 'c2', p_type: 'VND', p_q: null })
  })

  it('a manager is asked for organizations of the own list; internal people have a list of their own', async () => {
    start({ 'rpc.fn_act_as_parties_v2': NO })
    const s = await picker({ types: [], active: false, internal_ok: true })
    await act(async () =>
      window.dispatchEvent(new Event((await import('@/features/access/components/actAsShared')).ACT_OPEN)),
    )
    await wait(300)
    expect([s.now.is.open, s.now.is.type, server.calls.length]).toEqual([true, 'INT', 0])
    await s.does(h => h.pickType('LSP'))
    await wait(300)
    expect(s.now.is.parties.why).toBe('Not allowed')
    await s.does(h => h.close())
    expect(s.now.is.open).toBe(false)
  })
})

describe('the HS code of goods', () => {
  const up = vi.fn()
  const open = (w = true) => {
    start({ 'rpc.fn_hs_search': [{ code: '520100', description: 'Cotton' }] })
    const f = { hs_code: '5201' }
    const row = { hs_code: '5201', hs_desc: 'Cotton, not carded' }
    return kept(partOf(HsField, { f, row, w, up, supabase: db(), meta: {} } as unknown as ItemForm & { supabase: Db }))
  }

  it('is found by words, and choosing one closes the list', async () => {
    const p = await open()
    expect(p.text()).toContain('Cotton, not carded')
    const words = '[placeholder^="…or search"]'
    await p.type('co', words)
    await wait(320)
    expect(server.calls).toEqual([])
    await p.type('cotton', words)
    await wait(320)
    await act(async () => p.at.querySelector<HTMLElement>('[role=button]')?.click())
    expect(up).toHaveBeenLastCalledWith({ hs_code: '520100' })
    expect(p.at.querySelector('[role=button]')).toBeNull()
    await p.type('9999', '[placeholder="10 digits"]')
    expect(up).toHaveBeenLastCalledWith({ hs_code: '9999' })
  })

  it('a reader has no search', async () => {
    const p = await open(false)
    expect(p.at.querySelectorAll('input')).toHaveLength(1)
  })
})

describe('a new external organization', () => {
  const roleTypes = [{ code: 'VND' }, { code: 'BNK', portal_only: true }] as unknown as RoleType[]
  const open = (canEdit: boolean, onDone = vi.fn()) =>
    kept(
      partOf(AddPartner, {
        tenant: 't1',
        canEdit,
        roleTypes,
        roleLabel: r => `role ${r}`,
        flash,
        onClose: vi.fn(),
        onDone,
      }),
    )

  it('that is known by its tax ID is linked, not made twice', async () => {
    start({
      'rpc.fn_org_lookup_by_identifier': [{ org_id: 'o1', name: 'North Mills', is_tenant: false }],
      'rpc.fn_pv2_save_partner': 'p9',
    })
    const onDone = vi.fn()
    const p = await open(true, onDone)
    await p.fill('Country', 'eg')
    await p.fill('Tax ID', '100200300')
    await wait(420)
    expect(p.text()).toContain('Found on MyLogistics: North Mills')
    expect((p.box('Legal name') as HTMLInputElement).disabled).toBe(true)
    await p.fill('Alias', 'North')
    await p.fill('MAINLAND OR ZONE', 'DOMESTIC')
    await p.press('role BNK · Portal Team only')
    await p.press('Save')
    // the database finds the organization by its tax ID; its type is not changed from here
    expect(sent('fn_pv2_save_partner')).toMatchObject({
      p: { tax: '100200300', org_type: null, roles: ['VND', 'BNK'] },
    })
    expect([onDone.mock.calls, flash.mock.calls.at(-1)?.[0]]).toEqual([[['p9']], 'Saved'])
  })

  it('without a tax ID can be asked for by a person who may not add it', async () => {
    const p = await open(false)
    await p.fill('Legal name', 'South Bank')
    const ask = () => p.button('Request external organization')
    expect(ask()?.disabled).toBe(true)
    await act(async () => p.at.querySelector<HTMLInputElement>('input[type=checkbox]')?.click())
    expect((p.box('Tax ID') as HTMLInputElement).disabled).toBe(true)
    await p.fill('Local legal name', 'بنك الجنوب')
    await p.fill('External organization code', 'SB')
    await p.fill('MAINLAND OR ZONE', 'DOMESTIC')
    await p.press('Request external organization')
    expect(flash).toHaveBeenLastCalledWith('Request sent for approval')
  })
})

describe('types of goods and services', () => {
  const type = { code: 'YARN', name: 'Yarn', name_ar: 'غزل', kind: 'RAW', items: 0, is_stocked: true, prefix: null }
  const meta = (can_write: boolean) =>
    ({
      can_write,
      kinds: ['RAW', 'SEMI'],
      types: [type, { ...type, code: 'WORK', is_stocked: false }],
    }) as unknown as Meta
  const onSaved = vi.fn()
  const open = (row: object, w = true) =>
    kept(
      partOf(TypeDrawer, {
        ...{ row: asRow(row), meta: meta(w), supabase: db(), flash, tenant: 't1', onClose: vi.fn(), onSaved },
      }),
    )

  it('are opened from the list', async () => {
    const onOpen = vi.fn()
    const p = await kept(partOf(TypesTable, { meta: meta(true), onOpen }))
    await p.unfold()
    await act(async () => p.at.querySelector<HTMLElement>('tbody tr')?.click())
    expect(onOpen.mock.calls[0][0]).toMatchObject({ code: 'YARN' })
  })

  it('a new one needs a code and a name; what is not a letter, a digit or _ is left out of the code', async () => {
    const p = await open({})
    expect(p.button('SAVE')?.disabled).toBe(true)
    await p.fill('TYPE CODE', 'sub-asm 1')
    await p.fill('NAME', 'Sub-assembly')
    await p.fill('KIND', 'RAW')
    await p.fill('CODE PREFIX', 'sa-')
    await p.press('KEPT IN STOCK')
    await p.press('SAVE')
    expect(server.calls.at(-1)?.value).toMatchObject({
      p_is_new: true,
      p_type: { code: 'SUBASM1', name: 'Sub-assembly', kind: 'RAW', prefix: 'SA-', is_stocked: false },
    })
    expect(onSaved).toHaveBeenCalled()
  })

  it('one that no goods use can be removed; a reader sees it only', async () => {
    const p = await open(type)
    await p.press('REMOVE')
    expect(server.calls.at(-1)?.value).toEqual({ p_tenant: 't1', p_code: 'YARN' })
    await p.leave()
    expect((await open({ ...type, items: 4 })).button('REMOVE')).toBeUndefined()
    const reader = await open(type, false)
    expect([reader.button('SAVE'), reader.button('REMOVE')]).toEqual([undefined, undefined])
  })
})

describe('the lists of Master Data', () => {
  const tbl = (id: string, grp: string, scope = 'portal') => ({ id, code: id, title: `List ${id}`, grp, scope }) as Tbl
  const calls = { choose: vi.fn(), setImportOpen: vi.fn(), loadTables: vi.fn(), design: { open: vi.fn() } }
  const list = (more: object, me: object = { isSuperAdmin: true }) => {
    const tables = [tbl('CUR', 'Finance'), tbl('UNL', 'Places'), tbl('OWN', 'Places', 'company')]
    const m = { tables, counts: { CUR: 1550 }, sel: tables[0], failed: '', asked: true, ...calls, ...more }
    return kept(partOf(TableList, { m: m as object as MasterTablesM, me: me as Me }))
  }

  it('stand in groups, are found by a word and show how many rows they have', async () => {
    const p = await list({})
    await p.unfold()
    expect(p.text()).toContain('ORGANIZATION · PLACES')
    expect(p.text()).toContain((1550).toLocaleString())
    await p.type('places')
    expect(p.text()).not.toContain('FINANCE')
    await act(async () => [...p.at.querySelectorAll('button')].find(b => b.textContent?.startsWith('UNL'))?.click())
    expect(calls.choose).toHaveBeenCalledWith('UNL')
    await p.press('+ NEW TABLE')
    expect(calls.design.open.mock.calls[0][0]).toMatchObject({ source: 'custom', key_cols: ['CODE'] })
    await p.press('⇪ IMPORT EXCEL')
    expect(calls.setImportOpen).toHaveBeenCalledWith(true)
  })

  it('none yet, not read, and for a person who may not add one', async () => {
    const p = await list({ tables: [], counts: null })
    expect(p.text()).toContain('IMPORT THE MASTER DATA EXCEL')
    await p.leave()
    const failed = await list({ tables: [], failed: 'Not allowed' }, {})
    expect(failed.text()).not.toContain('NO TABLES YET')
    await failed.press('TRY AGAIN')
    expect(calls.loadTables).toHaveBeenCalled()
    expect(failed.button('+ NEW TABLE')).toBeUndefined()
  })
})

describe('the organizations of the portal', () => {
  const org = (id: string, company_type: string) => ({
    id,
    name: `Org ${id}`,
    tax_id: `9-${id}`,
    company_type,
    country_code: 'EG',
  })

  it('one is chosen from the list, and an external one can become a Portal Customer', async () => {
    const all = [org('c1', 'customer'), org('x1', 'stakeholder')]
    start({ 'rpc.fn_companies': all })
    const p = await kept(partOf(CompaniesClient, { viewerId: 'u1', viewerRole: 'super_admin' as const }))
    expect(p.text()).toContain('1 PORTAL CUSTOMERS · 1 EXTERNAL ORGANIZATIONS')
    expect(p.text()).toContain('SELECT AN ORGANIZATION')
    await p.unfold()
    await act(async () => [...p.at.querySelectorAll('button')].find(b => b.textContent?.includes('Org x1'))?.click())
    expect(p.text()).toContain('ORG X1')
    await p.press('UPGRADE TO PORTAL CUSTOMER')
    await act(() => vi.waitFor(() => expect(p.button('CANCEL')).toBeDefined(), 5000)) // the window is read when it is opened
    expect(p.text()).toContain('LOGISTICS MANAGER')
    await p.press('CANCEL')
    await p.press('+ NEW ORGANIZATION')
    expect(p.text()).toContain('NEW ORGANIZATION')
  })
})
