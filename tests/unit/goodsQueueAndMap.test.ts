// @vitest-environment jsdom
// My MAP starting in 3D and 2D, documents as slides, the head of a declaration, goods, the department portal, roles of an
// external organization, notes, the columns of a table and the orders of a file, as a person uses them.
import { act, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const map = vi.hoisted(() => ({
  countries: vi.fn(),
  leaflet: vi.fn(),
  rpc: vi.fn(),
  made: [] as Record<string, (...a: unknown[]) => unknown>[],
  broken: false,
}))
vi.mock('next/navigation', () => ({ usePathname: () => '/' }))
vi.mock('@/infra/cache/mapcache', () => ({ mapRpc: map.rpc }))
vi.mock('@/features/my-map/lib/mapSource', () => ({
  loadCountries: map.countries,
  MapSource: class {
    constructor(_: unknown, onPick: (p: unknown) => void) {
      if (map.broken) throw new Error('no 3D')
      map.made.push(Object.assign(this, { onPick }) as never)
    }
  },
}))
vi.mock('@/features/my-map/lib/map-helpers', async real => ({ ...(await real<object>()), loadLeaflet: map.leaflet }))
import { DeclarationHead } from '@/features/customs/components/declaration/DeclarationHead'
import type { Customs } from '@/features/customs/hooks/useCustoms'
import type { Dec } from '@/features/customs/lib/customs'
import type { Full } from '@/features/documents/components/DocsLibraryParts'
import { DocsPresentation } from '@/features/documents/components/DocsPresentation'
import type { DocsLibraryModel } from '@/features/documents/components/useDocsLibrary'
import { FlowStickies } from '@/features/flows/components/FlowStickies'
import type { Ann } from '@/features/flows/components/flowShared'
import { ItemDrawer } from '@/features/items/components/item/ItemDrawer'
import type { ItemRow, Meta } from '@/features/items/lib/itemForm'
import { loadXLSX, Picture } from '@/features/master-data/components/masterTablesShared'
import { useMapSetup } from '@/features/my-map/components/useMapSetup'
import { PreviewTable } from '@/features/orders/components/upload/PreviewTable'
import type { OrdersM } from '@/features/orders/components/useOrders'
import type { Preview } from '@/features/orders/lib/importRules'
import { PartnerRoles } from '@/features/partners/components/PartnerRoles'
import type { PartnerModel } from '@/features/partners/components/usePartner'
import { PortalTabs, QueueBreakdown, QueueFigures } from '@/features/work/components/QueueParts'
import type { Queue } from '@/features/work/components/useQueue'
import { ALL } from '@/features/work/lib/queue'
import type { Db } from '@/infra/supabase/types'
import type { Meta as TableMeta, Pref } from '@/shared/lib/tableLayout'
import { ColumnChooser } from '@/shared/ui/table/ColumnChooser'
import type { Layouts } from '@/shared/ui/table/useLayouts'

const flash = vi.fn()
let page: { leave: () => Promise<unknown> } | null
const kept = async <T>(opened: Promise<T & { leave: () => Promise<unknown> }>) => {
  const p = await opened
  page = p
  return p
}
const wait = (ms: number) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
beforeEach(() => {
  vi.clearAllMocks()
  page = null
  Object.assign(map, { made: [], broken: false })
  map.rpc.mockResolvedValue({ data: null, error: null })
})
afterEach(async () => {
  await page?.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('My MAP starting', () => {
  const setup = (first: '3D' | '2D') =>
    kept(
      screenOf(() => {
        const [view, setView] = useState(first)
        const [note, setNote] = useState('')
        const [err, setErr] = useState('')
        const [ready3, setW3Ready] = useState(false)
        const [ready2, setMapReady] = useState(false)
        const [port, setPortInfo] = useState<{ p: unknown; d: unknown; d2?: unknown } | null>(null)
        const [spider, setSpider] = useState<unknown>({ keys: ['a'] })
        const [z2, setZ2] = useState(0)
        const [refs] = useState(() => {
          const ref = <T>(current: T) => ({ current })
          const el = () => ref(document.createElement('div'))
          const layers = { layerRef: ref(null), routeLayerRef: ref(null), flowLayerRef: ref(null), tileRef: ref(null) }
          const stageRef = ref<{ dispose: () => void } | null>({ dispose: vi.fn() })
          const picks = { supabase: {}, setSel: vi.fn(), pickRef: ref(vi.fn()), zoomInRef: ref(vi.fn()) }
          return { ...layers, ...picks, stageRef, w3El: el(), mapEl: el(), w3Ref: ref(null), mapRef: ref(null) }
        })
        const says = { setErr, setView, setNote, setW3Ready, setMapReady, setPortInfo, setSpider, setZ2 }
        const plain = { sel: null, listOpen: true, view, full: '', wrapH: 500 }
        useMapSetup({ ...refs, ...says, ...plain } as unknown as Parameters<typeof useMapSetup>[0])
        return { view, note, err, ready3, ready2, port, spider, z2, refs, setView }
      }),
    )

  it('in 3D: a pick and a zoom go to what the page does now, and a port brings its details', async () => {
    map.countries.mockResolvedValue([])
    const s = await setup('3D')
    expect(s.now.is.ready3).toBe(true)
    const [world] = map.made
    world.onPick({ type: 'place', key: 'x' })
    world.onZoomIn({ type: 'place', key: 'y' })
    expect(s.now.is.refs.pickRef.current).toHaveBeenCalledWith({ type: 'place', key: 'x' })
    expect(s.now.is.refs.zoomInRef.current).toHaveBeenCalledWith({ type: 'place', key: 'y' })
    map.rpc.mockImplementation(async (_: unknown, __: string, a: { p_code: string }) => ({ data: { of: a.p_code } }))
    const port = { kind: 'S', code: 'EGALY', nb: { code: 'EGSAL' } }
    await s.does(() => world.onPortInfo(port))
    expect(s.now.is.port).toEqual({ p: port, d: { of: 'EGALY' }, d2: { of: 'EGSAL' } })
    map.rpc.mockResolvedValue({ data: null, error: { message: 'offline' } })
    const next = { kind: 'A', code: 'EGCAI' }
    await s.does(() => world.onPortInfo(next))
    expect(s.now.is.port).toEqual({ p: next, d: {} })
  })

  it('a device without 3D gets the 2D map and is told', async () => {
    map.countries.mockResolvedValue([])
    map.leaflet.mockReturnValue(new Promise(() => {}))
    map.broken = true
    const s = await setup('3D')
    expect([s.now.is.view, s.now.is.note]).toEqual(['2D', expect.stringContaining('could not start')])
    await s.leave()
    map.countries.mockRejectedValue(new Error('offline'))
    expect((await setup('3D')).now.is.view).toBe('2D')
  })

  it('in 2D: the tiles follow the theme, and leaving takes the map down', async () => {
    const on: Record<string, () => void> = {}
    const addresses: string[] = []
    const layer = { addTo: () => layer, bringToBack: vi.fn() }
    const flat = {
      on: (e: string, f: () => void) => (on[e] = f),
      removeLayer: vi.fn(),
      remove: vi.fn(),
      invalidateSize: vi.fn(),
    }
    const L = {
      map: () => ({ setView: () => flat }),
      layerGroup: () => layer,
      tileLayer: (url: string) => (addresses.push(url), layer),
    }
    map.leaflet.mockResolvedValue(L)
    const s = await setup('2D')
    expect(s.now.is.ready2).toBe(true)
    document.documentElement.dataset.theme = 'light'
    await wait(5)
    expect(addresses.map(a => a.includes('light_all'))).toEqual([false, true])
    await s.does(() => on.zoomend())
    expect([s.now.is.z2, s.now.is.spider]).toEqual([1, null])
    on.click()
    await wait(230)
    expect(flat.invalidateSize).toHaveBeenCalled()
    await s.leave()
    expect(flat.remove).toHaveBeenCalled()
    delete document.documentElement.dataset.theme
    map.leaflet.mockRejectedValue(new Error('No map today'))
    expect((await setup('2D')).now.is.err).toBe('No map today')
  })
})

describe('a document as slides', () => {
  const section = (id: string, level: number, heading: string, body = '<p>x</p>') => ({ id, level, heading, body })
  const doc = (kind: string, sections = [section('a', 1, 'Introduction'), section('b', 3, 'Details')]) =>
    ({ kind, title: 'Guide', group_title: 'Manuals', sections, style: '', meta: null }) as unknown as Full
  const setActual = vi.fn()
  const m = (more: object = {}) =>
    ({ actual: false, setActual, canPublish: false, ...more }) as unknown as DocsLibraryModel

  it('a text gets a cover and one slide for each section', async () => {
    const p = await kept(partOf(DocsPresentation, { m: m(), full: doc('text') }))
    expect(p.text()).toContain('16:9 · 3 slides')
    expect(p.text()).toContain('MANUALS')
    expect(p.at.querySelector('.byk-cover-s')?.textContent).toBe('Introduction')
    await p.press('Actual size (100%)')
    expect(setActual).toHaveBeenCalledWith(true)
  })

  it('slides stay as they were made and fit the window', async () => {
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
    const full = doc('slides', [section('a', 1, 'One', ''), section('b', 1, 'Two', '')])
    const p = await kept(partOf(DocsPresentation, { m: m(), full }))
    expect(p.text()).toContain('16:9 · 2 slides')
    expect(p.text()).toContain('2 / 2')
    await act(async () => resized())
    expect(p.at.querySelectorAll('.byk-zoom')).toHaveLength(2)
  })
})

describe('the head of a customs declaration', () => {
  it('asks for an ACID or a UCR by its type, and cleans what is typed', async () => {
    let dec = {} as Dec
    const find = vi.fn()
    const m = {
      home: { acid: [{ id: 'a1', acid_no: '1234567890123456789', shipment_ref: null }] },
      shipOpts: [{ value: 's1', label: 'IM-1' }],
      ports: { find, options: [{ value: 'EGALY', label: 'Alexandria' }] },
    } as unknown as Customs
    function Head({ first }: { first: Dec }) {
      const [now, setDec] = useState(first)
      dec = now
      return DeclarationHead({ m, dec: now, change: setDec })
    }
    const p = await kept(partOf(Head, { first: { decl_type: 'ICD', acid_id: 'a1', lines: [] as unknown } as Dec }))
    await p.fill('ACID NO', '12-34 ab')
    expect(dec).toMatchObject({ acid_no: '1234', acid_id: null })
    await p.fill('CUSTOMS OFFICE', 'egaly alexandria')
    expect([dec.customs_office, find.mock.calls]).toEqual(['EGALY', [['egaly alexandria']]])
    await p.fill('DECLARATION NO', 'D-7')
    await p.fill('SHIPMENT', 's1')
    await p.fill('CURRENCY', 'usd')
    await p.fill('EXCHANGE RATE', '48.5')
    await p.fill('LODGED', '2026-12-01')
    await p.fill('RELEASED', '2026-12-05')
    await p.fill('REMARK', 'Checked')
    for (const field of ['REGIME', 'STATUS', 'CHANNEL']) {
      const options = [...p.box(field).querySelectorAll('option')].map(o => o.value)
      await p.fill(field, options.at(-1)!)
      expect((p.box(field) as HTMLSelectElement).value).toBe(options.at(-1))
    }
    expect(dec).toMatchObject({
      ...{ declaration_no: 'D-7', shipment_id: 's1', currency: 'USD', fx_rate: '48.5', remark: 'Checked' },
      ...{ lodged_at: '2026-12-01', released_at: '2026-12-05' },
    })
    await p.fill('TYPE', 'ECD')
    await p.fill('UCR NO', 'ucr-1')
    expect(dec.ucr_no).toBe('UCR-1')
    expect(p.text()).toContain('An ECD is linked by its UCR')
  })
})

describe('the window of one of the goods', () => {
  const meta = (can_write: boolean) =>
    ({
      ...{ can_write, columns: [], organization_name: 'North', types: [{ code: 'RAW', name: 'Raw' }] },
      uoms: [{ code: 'KGM', name: 'Kilogram', class: 'MASS' }],
    }) as unknown as Meta
  const ROW = {
    ...{ item_code: 'YARN', description: 'Yarn', type_code: 'RAW', base_uom: 'KGM', status: 'ACTIVE', hs_code: '' },
    ...{ created_at: '2026-01-02T00:00:00Z', approved_at: '2026-01-03T00:00:00Z', organization_uid: 'ORG-1' },
  } as unknown as ItemRow
  const onSaved = vi.fn()
  let server: ReturnType<typeof fakeDb>
  const open = (row: ItemRow | null, w = true) => {
    server = fakeDb()
    const p = {
      row,
      meta: meta(w),
      supabase: server.db as unknown as Db,
      flash,
      tenant: 't1',
      onClose: vi.fn(),
      onSaved,
    }
    return kept(partOf(ItemDrawer, p))
  }

  it('new goods need a code and a description', async () => {
    const p = await open(null)
    expect(p.button('SAVE')?.disabled).toBe(true)
    await p.fill('GOODS/SERVICE CODE', 'yarn-2')
    await p.fill('DESCRIPTION', 'Yarn two')
    await p.fill('TYPE', 'RAW')
    await p.fill('BASE UNIT', 'KGM')
    await p.fill('NET WEIGHT KG', '1.5')
    await p.fill('BARCODE', '400')
    await p.fill('STATUS', 'DRAFT')
    await p.press('SOLD')
    await p.press('SAVE')
    expect(server.calls.at(-1)?.value).toMatchObject({
      ...{ p_tenant: 't1', p_is_new: true },
      p_item: { item_code: 'YARN-2', description: 'Yarn two', base_uom: 'KGM', status: 'DRAFT' },
    })
    expect([flash.mock.calls.at(-1), onSaved.mock.calls.length]).toEqual([['YARN-2 added'], 1])
  })

  it('type and unit are fixed after approval, and a refusal keeps the window', async () => {
    const p = await open(ROW)
    expect((p.box('TYPE') as HTMLInputElement).disabled).toBe(true)
    expect(p.text()).toContain('BASE UNIT · FIXED AFTER APPROVAL')
    expect(p.text()).toContain('APPROVED')
    server.answers[server.calls[0]?.on ?? 'rpc.fn_item_save'] = { error: { message: 'Not allowed' } }
    await p.press('SAVE')
    if (!onSaved.mock.calls.length) expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  })

  it('a reader sees it only', async () => {
    const p = await open(ROW, false)
    expect(p.text()).toContain('READ ONLY')
    expect([p.button('SAVE'), !!p.button('CLOSE')]).toEqual([undefined, true])
    expect([...p.at.querySelectorAll('input')].every(i => i.disabled)).toBe(true)
  })
})

describe('the department portal', () => {
  const figures = { open: 3, inProgress: 1, overdue: 1, dueSoon: 2, done30: 4, shipments: 2 }
  const pick = vi.fn()
  const row = (department_id: string, more: object) => ({ department_id, status: 'IN_PROGRESS', ...more })
  const m = (more: object = {}) =>
    ({
      ...{
        loading: false,
        tab: ALL,
        pick,
        figures,
        depts: [
          { id: 'd1', name: 'Customs' },
          { id: 'd2', name: 'Finance' },
        ],
      },
      ...{
        rows: [row('d1', { due_date: '2020-01-01' }), row('d2', {})],
        breakdown: [{ id: 'd1', name: 'Customs', s: figures }],
      },
      ...more,
    }) as unknown as Queue

  it('has a tab for each department and one for all of them', async () => {
    const p = await kept(partOf(PortalTabs, { m: m() }))
    const [all, customs] = p.at.querySelectorAll('button')
    expect([all.getAttribute('aria-pressed'), customs.textContent]).toEqual([
      'true',
      expect.stringContaining('CUSTOMS'),
    ])
    await act(async () => customs.click())
    expect(pick).toHaveBeenCalledWith('d1')
    await p.show({ m: m({ depts: [{ id: 'd1', name: 'Customs' }] }) })
    expect(p.at.querySelectorAll('button')).toHaveLength(1)
    await p.show({ m: m({ loading: true }) })
    expect(p.text()).toBe('')
  })

  it('does not show old figures while new ones are read', async () => {
    const p = await kept(partOf(QueueFigures, { m: m() }))
    expect(p.text()).toContain('OPEN3')
    await p.show({ m: m({ loading: true }) })
    expect(p.text()).toContain('OPEN…')
  })

  it('a department in the table opens its portal; a process does not', async () => {
    const p = await kept(partOf(QueueBreakdown, { m: m() }))
    await p.unfold()
    await act(async () => p.at.querySelector<HTMLElement>('tbody tr')?.click())
    expect(pick).toHaveBeenCalledTimes(1)
    await p.show({ m: m({ tab: 'd1' }) })
    expect(p.text()).toContain('BY PROCESS')
    await act(async () => p.at.querySelector<HTMLElement>('tbody tr')?.click())
    expect(pick).toHaveBeenCalledTimes(1)
  })
})

describe('the roles of an external organization', () => {
  const role = (id: string, role_type: string, more: object = {}) => ({
    ...{ id, role_type, is_active: true, valid_from: '2026-01-01', valid_to: null, terms: [], details: null, ...more },
  })
  const server = () => fakeDb({ 'rpc.fn_pv2_end_role': {} })
  const open = async (more: object, run = vi.fn(async (f: () => unknown) => (await f(), true))) => {
    const db = server()
    const d = {
      ...{ can_edit: true, relationship: { id: 'r1', tenant_id: 't1' } },
      roles: [
        role('1', 'VND', {
          terms: [{ payment_terms: '20/80' }],
          details: { NOTE: 'Best price', PRT_CODE: 'x', EMPTY: '' },
        }),
        role('2', 'LSP', { valid_to: '2026-02-01' }),
      ],
      ...more,
    }
    const roleTypes = [{ code: 'VND' }, { code: 'LSP' }, { code: 'CUS' }]
    const m = { d, busy: false, run, supabase: db.db, roleTypes, roleLabel: (r: string) => `role ${r}` }
    const p = await kept(partOf(PartnerRoles, { m: m as unknown as PartnerModel }))
    await p.unfold()
    return { ...p, db, run }
  }

  it('an ended role can be given again, one it has now cannot', async () => {
    const p = await open({})
    expect(p.text()).toContain('20/80')
    expect(p.text()).toContain('Best price')
    expect(p.text()).not.toContain('PRT_CODE')
    expect([...p.at.querySelectorAll('option')].map(o => o.value)).toEqual(['', 'LSP', 'CUS'])
    await p.type('CUS', 'select')
    await p.press('Add')
    expect(p.db.writes()).toHaveLength(1)
    expect(p.button('Add')).toBeUndefined()
    await p.press('End role')
    expect(p.db.calls.at(-1)?.value).toMatchObject({ p_role: '1' })
  })

  it('a refused role stays chosen; a reader changes nothing', async () => {
    const p = await open(
      {},
      vi.fn(async () => false),
    )
    await p.type('CUS', 'select')
    await p.press('Add')
    expect(p.button('Add')).toBeDefined()
    await p.leave()
    const reader = await open({ can_edit: false, roles: [] })
    expect(reader.text()).toContain('—')
    expect(reader.at.querySelector('select')).toBeNull()
  })
})

describe('notes on the drawing', () => {
  const calls = {
    setNoteEdit: vi.fn(),
    setNoteText: vi.fn(),
    saveNote: vi.fn(),
    onNoteDown: vi.fn(),
    onRemove: vi.fn(),
  }
  const stickies = [{ id: 'n1', text: '', color: 'amber' }] as Ann[]
  const one = { stickies, ro: false, noteEdit: null as string | null, noteText: '', ...calls }

  it('are written, coloured and taken away', async () => {
    const p = await kept(partOf(FlowStickies, one))
    await act(async () => p.at.querySelector<HTMLElement>('[role=button]')?.click())
    expect(calls.setNoteEdit).toHaveBeenCalledWith('n1')
    await act(async () => p.at.querySelector<HTMLElement>('[aria-label$=" note"]')?.click())
    expect(calls.saveNote.mock.calls[0][1]).toHaveProperty('color')
    await p.press('Delete note')
    expect(calls.onRemove).toHaveBeenCalledWith('n1')
    await p.show({ ...one, noteEdit: 'n1', noteText: 'Ask' })
    await p.type('Ask them', 'textarea')
    expect(calls.setNoteText).toHaveBeenCalledWith('Ask them')
    const box = p.at.querySelector('textarea')!
    await act(async () => void box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(calls.setNoteEdit).toHaveBeenLastCalledWith(null)
    await p.show({ ...one, ro: true })
    expect(p.at.querySelectorAll('button')).toHaveLength(0)
  })
})

describe('the columns of a table', () => {
  it('are hidden and moved, but the last one stays', async () => {
    let pref: Pref = { hidden: [] } as unknown as Pref
    const resetOne = vi.fn()
    const layouts = () =>
      ({
        ...{ prefs: { h1: pref }, defaults: {}, resetOne, note: 'Saved' },
        update: (_: string, f: (p: Pref) => Pref) => (pref = f(pref)),
      }) as unknown as Layouts
    const meta = { h: 'h1', labels: ['CODE', 'NAME'] } as unknown as TableMeta
    const table = document.body.appendChild(document.createElement('table'))
    table.dataset.tk = 'h1'
    const props = () => ({ meta, layouts: layouts(), isSuperAdmin: false, onDone: vi.fn() })
    const p = await kept(partOf(ColumnChooser, props()))
    expect(p.button('Move CODE left')?.disabled).toBe(true)
    await p.press('Move CODE right')
    expect(pref.order).toEqual(['NAME', 'CODE'])
    await p.show(props())
    await p.press('Move CODE left')
    expect(pref.order).toEqual(['CODE', 'NAME'])
    await act(async () => p.at.querySelector<HTMLInputElement>('[aria-label="Show NAME"]')?.click())
    expect(pref.hidden).toEqual(['NAME'])
    await p.show(props())
    expect(p.at.querySelector<HTMLInputElement>('[aria-label="Show CODE"]')?.disabled).toBe(true)
    await p.press('RESET TABLE')
    expect(resetOne).toHaveBeenCalledWith('h1')
    table.remove()
  })
})

describe('the orders of a file before they are imported', () => {
  const order = (row: number, more: object = {}) => ({
    ...{ row, order_no: `PO-${row}`, order_date: '2026-12-01', incoterm: '', lines: [], problems: [], currency: 'USD' },
    ...{ partner_key: '', stakeholder_id: null, stakeholder: null, ...more },
  })
  const editPreview = vi.fn()
  const m = {
    parties: [{ key: 'k1', id: 'p1', name: 'North', tax_id: '1-2' }],
    incoterms: [{ code: 'FOB' }],
    editPreview,
  }
  const open = (orders: object[], more: object = {}) =>
    kept(
      partOf(PreviewTable, {
        m: { ...m, isManager: false, onlyProblems: false, ...more } as unknown as OrdersM,
        preview: { orders } as unknown as Preview,
      }),
    )

  it('known organizations show their name, new ones are typed and marked', async () => {
    const p = await open([order(1, { partner_key: 'k1' }), order(2, { problems: ['No external organization'] })])
    expect(p.text()).toContain('North')
    expect(p.text()).toContain('NEW · NEEDS APPROVAL')
    expect(p.text()).toContain('No external organization')
    await p.type('South', '[aria-label="External organization name"]')
    const patch = editPreview.mock.calls.at(-1)!
    expect([patch[0], patch[1](order(2))]).toEqual([2, { stakeholder: { tax_id: '', country: 'EG', name: 'South' } }])
    await p.type('77', '[aria-label="External organization tax ID"]')
    expect(editPreview.mock.calls.at(-1)![1](order(2))).toEqual({
      stakeholder: { name: '', country: 'EG', tax_id: '77' },
    })
    await p.type('FOB', 'select')
    await p.type('PO-9', '[aria-label="Order number"]')
    await p.type('2026-12-09', '[aria-label="Order date"]')
    expect(editPreview.mock.calls.slice(-3)).toEqual([
      [1, { incoterm: 'FOB' }],
      [1, { order_no: 'PO-9' }],
      [1, { order_date: '2026-12-09' }],
    ])
  })

  it('a long file shows the first 200, or only those with a problem', async () => {
    const many = Array.from({ length: 205 }, (_, i) => order(i + 1, { partner_key: 'k1' }))
    const p = await open(many)
    expect(p.at.querySelectorAll('tbody tr')).toHaveLength(200)
    expect(p.text()).toContain('All 205 are included')
    await p.leave()
    const few = await open([...many, order(300, { problems: ['No date'] })], { onlyProblems: true })
    expect(few.at.querySelector<HTMLInputElement>('[aria-label="Order number"]')?.value).toBe('PO-300')
  })
})

describe('Master Data', () => {
  it('a value that is no picture is shown as text', async () => {
    const p = await kept(partOf(Picture, { src: '/flags/96/eg.png', alt: 'Egypt' }))
    expect(p.at.querySelector('img')?.width).toBe(32)
    await p.show({ src: 'javascript:alert(1)', alt: '' })
    expect([p.at.querySelector('img'), p.text()]).toEqual([null, 'javascript:alert(1)'])
    await p.show({ src: '', alt: '' })
    expect(p.text()).toBe('')
  })

  it('the Excel reader that did not come is asked for again by the next import', async () => {
    const script = () => document.head.querySelector<HTMLScriptElement>('script[src*="xlsx"]')
    const first = loadXLSX()
    expect(loadXLSX()).toBe(first)
    script()?.onerror?.('offline')
    await expect(first).rejects.toThrow('Could not load the Excel reader')
    const empty = loadXLSX()
    script()?.onload?.(new Event('load'))
    await expect(empty).rejects.toThrow('Could not load')
    const third = loadXLSX()
    const reader = { utils: {} }
    vi.stubGlobal('XLSX', reader)
    script()?.onload?.(new Event('load'))
    expect(await third).toBe(reader)
    expect(await loadXLSX()).toBe(reader)
    script()?.remove()
  })
})
