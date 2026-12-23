// @vitest-environment jsdom
// Parts that only show and pass on: the page settings of a document type, the pictures of the legal registry, the form canvas.
import { act } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import DsDocPage from '@/features/documents/components/DsDocPage'
import { FbCanvas } from '@/features/flows/components/FbCanvas'
import FlowEmpty from '@/features/flows/components/FlowEmpty'
import { Growth, Heatmap, daysTo } from '@/features/platform/components/legal/legal-shared'
import { partOf } from './support/part'

vi.mock('next/navigation', () => ({ usePathname: () => '/x', useRouter: () => ({}) }))
vi.mock('@/features/flows/components/FlowAI', () => ({
  GalleryDrawer: ({ onDone }: { onDone: () => void }) => {
    onDone()
    return null
  },
  DescribeDrawer: () => null,
}))
afterEach(() => vi.unstubAllGlobals())

type Doc = Parameters<typeof DsDocPage>[0]['m']
const settings = (more = {}) => {
  const calls = { ...{ setCur: vi.fn(), setTEdit: vi.fn(), setType: vi.fn(), resetType: vi.fn() } }
  const more2 = { setTop: vi.fn(), applyTEdit: vi.fn(), removeType: vi.fn() }
  const m = {
    ...{ cur: '', tEdit: null, tlist: [{ key: 'PL', label: 'Packing list' }], tcfg: null, canEdit: true, lang: 'en' },
    ...{ v: { paper: 'A4', orient: 'portrait', dir: 'ltr', accent: '#000000' }, trType: () => 'Packing list' },
    ...calls,
    ...more2,
    ...more,
  }
  return { ...calls, ...more2, m: m as unknown as Doc }
}
const choose = async (part: { at: HTMLElement }, nth: number, value: string) => {
  const list = part.at.querySelectorAll('select')[nth]
  await act(async () => {
    list.value = value
    list.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

it('page of all documents: paper, direction, colour and what stands at the bottom', async () => {
  const { m, setTop, setCur, setTEdit } = settings()
  const part = await partOf(DsDocPage, { m })
  await choose(part, 0, 'PL')
  expect(setCur).toHaveBeenCalledWith('PL')
  await choose(part, 2, 'landscape')
  await choose(part, 3, 'rtl')
  await part.type('#ff0000', '[type=color]')
  await part.press('Page numbers at the bottom')
  await part.press('Print date and time')
  await part.press('Name of the person who printed')
  expect(setTop.mock.calls.map(([change]) => change)).toEqual([
    ...[{ orient: 'landscape' }, { dir: 'rtl' }, { accent: '#ff0000' }],
    ...[{ pageNo: false }, { printDate: true }, { printedBy: false }],
  ])
  await part.press('+ ADD DOCUMENT TYPE')
  expect(setTEdit).toHaveBeenCalledWith({ mode: 'add', text: '' })
  await part.leave()
})

it('page of one document type: its own title and size, renamed and taken away', async () => {
  const { m, setType, setTEdit, removeType, resetType } = settings({ cur: 'PL', tcfg: { title: 'LIST' } })
  const part = await partOf(DsDocPage, { m })
  await choose(part, 2, 'landscape')
  await part.type('OUR LIST', 'input')
  expect(setType.mock.calls).toEqual([[{ orient: 'landscape' }], [{ title: 'OUR LIST' }]])
  await part.press('RENAME')
  expect(setTEdit).toHaveBeenCalledWith({ mode: 'rename', text: 'Packing list' })
  await part.press('REMOVE')
  await part.press('RESET TO ORGANIZATION DEFAULT')
  expect([removeType, resetType].map(f => f.mock.calls.length)).toEqual([1, 1])
  await part.leave()
})

it('the name of a document type: ENTER keeps it, ESC leaves it; who may not change it sees no buttons', async () => {
  const { m, setTEdit, applyTEdit } = settings({ tEdit: { mode: 'add', text: 'Waybill' } })
  const part = await partOf(DsDocPage, { m })
  await part.type('Air waybill', 'input')
  expect(setTEdit).toHaveBeenCalledWith({ mode: 'add', text: 'Air waybill' })
  const key = (k: string) =>
    act(
      async () =>
        void part.at.querySelector('input')?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })),
    )
  await key('Enter')
  expect(applyTEdit).toHaveBeenCalledTimes(1)
  await key('Escape')
  await part.press('CANCEL')
  expect(setTEdit.mock.calls.slice(1)).toEqual([[null], [null]])
  await part.show({ m: settings({ canEdit: false }).m })
  expect(part.text()).toContain('You can see these settings but not change them.')
  expect(part.button('+ ADD DOCUMENT TYPE')).toBeUndefined()
  await part.leave()
})

it('the legal registry by year and kind, and how it grew', async () => {
  const year = new Date().getFullYear()
  const grid = await partOf(Heatmap, { cells: [{ type: 'LAW', year, n: 4 }] as never })
  expect(grid.at.querySelector(`[title="LAW ${year}: 4"]`)).not.toBeNull()
  expect(grid.at.querySelector('[title="LAW 1952: 0"]')).not.toBeNull()
  await grid.show({ cells: [] as never })
  expect(grid.text()).toContain('NOTHING REGISTERED YET')
  await grid.leave()

  const points = [
    { at: '2026-12-01', registered: 50, depth2: 0 },
    { at: '2026-12-02', registered: 100, depth2: 25 },
  ]
  const line = await partOf(Growth, { points: points as never })
  expect([...line.at.querySelectorAll('polyline')].map(l => l.getAttribute('points'))).toEqual([
    '0,60 640,0',
    '0,120 640,90',
  ])
  await line.show({ points: [] as never })
  expect(line.text()).toContain('AFTER THE SECOND RUN')
  await line.leave()
  expect(daysTo(new Date(Date.now() + 2.5 * 86400000).toISOString())).toBe(3)
})

type Canvas = Parameters<typeof FbCanvas>[0]
const drop = (type: string) => Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer })
const dataTransfer = { effectAllowed: '', setData: vi.fn() }

it('the fields of a form are dragged, moved with the arrows, chosen and removed', async () => {
  const field = (uid: string) => ({
    uid,
    label: uid,
    field_type: 'TEXT',
    field_key: uid,
    section_name: '',
    options: {},
  })
  const did = { startDrag: vi.fn(), setDropAt: vi.fn(), onDrop: vi.fn(), setSelected: vi.fn(), move: vi.fn() }
  const props = {
    ...{ fields: [field('a'), field('b')], targets: [], selected: null, accent: '#000', dragFrom: null, dropAt: null },
    ...{ endDrag: vi.fn(), remove: vi.fn(), ...did },
  } as unknown as Canvas
  const part = await partOf(FbCanvas, props)
  const card = part.at.querySelector<HTMLElement>('[draggable]')!
  await act(async () => void card.dispatchEvent(drop('dragstart')))
  expect(did.startDrag).toHaveBeenCalledWith({ kind: 'field', uid: 'a' })
  const place = card.previousElementSibling!
  await act(async () => void place.dispatchEvent(drop('dragover')))
  expect(did.setDropAt).toHaveBeenCalledWith(0)
  await act(async () => void place.dispatchEvent(drop('drop')))
  expect(did.onDrop).toHaveBeenCalledWith(0)
  await act(async () => card.click())
  expect(did.setSelected).toHaveBeenCalledWith('a')
  await part.press('Move down')
  expect(did.move).toHaveBeenCalledWith('a', 2)
  await part.press('Remove field')
  expect(props.remove).toHaveBeenCalledWith('a')
  expect(did.setSelected).toHaveBeenCalledTimes(1) // a button on the card does not choose the card

  await part.show({ ...props, fields: [], dragFrom: { kind: 'field', uid: 'a' } })
  const empty = part.at.firstElementChild!
  await act(async () => void empty.dispatchEvent(drop('dragover')))
  await act(async () => void empty.dispatchEvent(drop('drop')))
  expect(did.setDropAt).toHaveBeenLastCalledWith(0)
  expect(did.onDrop).toHaveBeenCalledTimes(2)
  await part.leave()
})

it('a template without a workflow: create it, start from a ready-made one, or describe it', async () => {
  const did = { setShowGallery: vi.fn(), setShowDescribe: vi.fn(), run: vi.fn(async (ask: () => unknown) => ask()) }
  const rpc = vi.fn()
  const m = {
    ...{ templateId: 'tpl', supabase: { rpc }, toast: null, loading: false, steps: [1, 2], busy: false, ro: false },
    ...{
      showGallery: false,
      showDescribe: false,
      ai: null,
      start: undefined,
      load: vi.fn(),
      recentre: vi.fn(),
      ...did,
    },
  } as unknown as Parameters<typeof FlowEmpty>[0]['m']
  const part = await partOf(FlowEmpty, { m })
  expect(part.text()).toContain('The 2 existing steps are placed one after another')
  await part.press('CREATE WORKFLOW')
  expect(rpc).toHaveBeenCalledWith('fn_flow_init', { p_template: 'tpl' })
  await part.press('START FROM A READY-MADE ONE')
  await part.press('✨ DESCRIBE IT IN WORDS')
  expect(did.setShowGallery).toHaveBeenCalledWith(true)
  expect(did.setShowDescribe).toHaveBeenCalledWith(true)
  await part.show({ m: { ...m, loading: true } })
  expect(part.text()).toContain('LOADING THE WORKFLOW…')
  await part.leave()
})
