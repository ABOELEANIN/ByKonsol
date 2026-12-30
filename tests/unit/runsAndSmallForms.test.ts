// @vitest-environment jsdom
// A run on the canvas, editing a phase, the one editor of a workflow, and the small forms for goods, sites and messages.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RealSpeed from '@/features/admin/components/RealSpeed'
import { AiSettingsDrawer, DescribeDrawer } from '@/features/flows/components/FlowAI'
import type { RunRow } from '@/features/flows/components/FlowDebug'
import type { WEdge, WNode } from '@/features/flows/components/flowShared'
import type { Phase, Template } from '@/features/flows/components/TemplateEditorParts'
import { useFlowLock } from '@/features/flows/components/useFlowLock'
import { useFlowReplay } from '@/features/flows/components/useFlowReplay'
import { usePhaseEdit } from '@/features/flows/hooks/usePhaseEdit'
import type { TplPhases } from '@/features/flows/hooks/useTplPhases'
import { useTplSaving } from '@/features/flows/hooks/useTplSaving'
import { ScaleDrawer } from '@/features/items/components/setup/variants/ScaleDrawer'
import type { Any, P } from '@/features/items/components/setup/shared'
import { NewItemForm } from '@/features/orders/components/item/NewItemForm'
import { PartnerSites } from '@/features/partners/components/PartnerSites'
import type { PartnerModel } from '@/features/partners/components/usePartner'
import { useNewPartner } from '@/features/partners/hooks/useNewPartner'
import ShipmentWhatsApp from '@/features/shipments/components/ShipmentWhatsApp'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: {} as object, vital: (_: { name: string; value: number }) => {} }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/home' }))
vi.mock('next/web-vitals', () => ({ useReportWebVitals: (to: typeof backend.vital) => (backend.vital = to) }))

const NO = { error: { message: 'Not allowed' } }
const flash = vi.fn()
let server: ReturnType<typeof fakeDb>
let db: Db
let shown: { leave: () => Promise<unknown> } | undefined
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  db = server.db as unknown as Db
  flash.mockClear()
})
afterEach(async () => {
  await shown?.leave()
  shown = undefined
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
const kept = async <T>(opened: Promise<T & { leave: () => Promise<unknown> }>) => {
  const s = await opened
  shown = s
  return s
}
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call')
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('a run on the canvas', () => {
  const run = { id: 'r1', flow_status: 'RUNNING', reference: 'TEST-1', flow_version: 0, done: 0, total: 0 } as RunRow
  const nodes = [{ id: 'n1' }, { id: 'n2' }] as WNode[]
  const edges = [{ id: 'a1' }] as WEdge[]
  const replay = () => kept(screenOf(() => useFlowReplay({ supabase: db, templateId: 't', nodes, edges, flash })))

  it('is followed until it is done; what cannot be read leaves the last picture', async () => {
    vi.useFakeTimers()
    server.answers.shipment_flow = [
      { node_id: 'n1', status: 'DONE' },
      { node_id: 'n2', status: 'ACTIVE' },
    ]
    server.answers.workflow_run_edges = [{ edge_id: 'a1', fired: true }]
    const s = await replay()
    await s.does(h => h.loadReplay(run))
    expect([s.now.is.replay?.done, s.now.is.replay?.total]).toEqual([1, 2])
    server.answers.shipment_flow = NO
    await pass(2600)
    expect([s.now.is.replay?.done, Object.keys(s.now.is.rmap.flow)]).toEqual([1, ['n1', 'n2']])
    server.answers.shipment_flow = [
      { node_id: 'n1', status: 'DONE' },
      { node_id: 'n2', status: 'SKIPPED' },
    ]
    server.answers.shipments = { flow_status: 'DONE', reference: 'TEST-1' }
    await pass(2600)
    expect([s.now.is.replay?.done, s.now.is.replay?.flow_status]).toEqual([2, 'DONE'])
    const asked = server.calls.length
    await pass(6000)
    expect(server.calls).toHaveLength(asked)
    await s.does(h => h.exitReplay())
    expect(s.now.is.replay).toBeNull()
  })

  it('that cannot be read is not opened as an empty one, and says why', async () => {
    server.answers['workflow_version_nodes'] = []
    server.answers.shipment_flow = NO
    const s = await replay()
    await s.does(h => h.loadReplay({ ...run, flow_version: 3 }))
    expect(s.now.is.replay).toBeNull()
    expect(flash).toHaveBeenCalledWith('Not allowed', false)
  })
})

it('one person edits a workflow: asked every 30 seconds, taken over after a yes, given back at the end', async () => {
  vi.useFakeTimers()
  const load = vi.fn(async () => {})
  server.answers['rpc.fn_flow_lock'] = { mine: false, by: 'Mona' }
  const s = await screenOf(() => useFlowLock({ supabase: db, templateId: 't', load, flash }))
  await s.does(() => {})
  expect([s.now.is.ro, load.mock.calls.length]).toEqual([true, 1])
  server.answers['rpc.fn_flow_lock'] = NO
  await pass(30000)
  expect([flash.mock.lastCall, s.now.is.lock?.by]).toEqual([['Not allowed', false], 'Mona'])
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await s.does(h => h.takeOver())
  expect(sent('fn_flow_lock')).toMatchObject({ p_action: 'take' })
  ask.mockReturnValue(true)
  await s.does(h => h.takeOver())
  expect(s.now.is.ro).toBe(true)
  server.answers['rpc.fn_flow_lock'] = { mine: true }
  await s.does(h => h.takeOver())
  expect([s.now.is.ro, sent('fn_flow_lock')]).toEqual([false, { p_template: 't', p_action: 'force' }])
  await pass(30000)
  await s.leave()
  expect(sent('fn_flow_lock')).toEqual({ p_template: 't', p_action: 'release' })
})

describe('a phase of a template', () => {
  const phases = [
    { id: 'p1', name: 'Plan', description: null, position: 1, steps: [{ id: 's1' }] },
    { id: 'p2', name: 'Ship', description: 'Sea', position: 2, steps: [] },
  ] as unknown as Phase[]
  const setPhases = vi.fn()
  const edit = (counts: object = {}) => {
    const template = { id: 't1', tenant_id: 'o1' } as Template
    const list = { phases, setPhases, counts } as unknown as TplPhases
    return kept(
      screenOf(() => {
        const saving = useTplSaving()
        return { ...usePhaseEdit(template, saving, list), msg: saving.msg }
      }),
    )
  }
  const now = () => setPhases.mock.lastCall?.[0](phases) as Phase[]
  beforeEach(() => setPhases.mockClear())

  it('is changed, and stays open when that is refused', async () => {
    const s = await edit()
    await s.does(h => h.startEditPhase(phases[1]))
    expect(s.now.is.phaseDraft).toEqual({ name: 'Ship', description: 'Sea' })
    await s.does(h => h.setPhaseDraft({ name: ' Sail ', description: '' }))
    server.answers['workflow_phases.update'] = NO
    server.answers['phases.update'] = NO
    await s.does(h => h.savePhase('p2'))
    expect([s.now.is.editingPhaseId, setPhases.mock.calls.length]).toEqual(['p2', 0])
    server.answers['workflow_phases.update'] = [{ id: 'p2' }]
    server.answers['phases.update'] = [{ id: 'p2' }]
    await s.does(h => h.savePhase('p2'))
    expect(s.now.is.editingPhaseId).toBeNull()
    expect(now()[1]).toMatchObject({ name: 'Sail', description: null })
  })

  it('is deleted with its steps after a yes, never while somebody is assigned', async () => {
    const s = await edit({ s1: { departments: 2 } })
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await s.does(h => h.deletePhase('p1'))
    expect(s.now.is.msg?.text).toContain('2 active assignment(s)')
    expect(ask).not.toHaveBeenCalled()
    await s.does(h => h.deletePhase('p2'))
    expect(server.writes()).toEqual([])
    ask.mockReturnValue(true)
    server.answers['workflow_phases.delete'] = [{ id: 'p2' }]
    server.answers['phases.delete'] = [{ id: 'p2' }]
    await s.does(h => h.deletePhase('p2'))
    expect(now().map(p => p.id)).toEqual(['p1'])
  })

  it('is added at the end; without a name nothing happens', async () => {
    const s = await edit()
    await s.does(h => h.addPhase())
    expect(server.writes()).toEqual([])
    await s.does(h => h.setAddingPhase(true))
    await s.does(h => h.setNewPhase({ name: 'Close', description: '' }))
    await s.does(h => h.addPhase())
    expect(s.now.is.addingPhase).toBe(true)
    const made = { id: 'p3', name: 'Close', description: null, position: 3 }
    server.answers['workflow_phases.insert'] = made
    server.answers['phases.insert'] = made
    await s.does(h => h.addPhase())
    expect([s.now.is.addingPhase, s.now.is.newPhase.name]).toEqual([false, ''])
    expect(now().at(-1)).toEqual({ ...made, steps: [] })
  })
})

describe('the AI of the workflows', () => {
  it('a description that could not be drafted says why, and is drafted again', async () => {
    const answers = [{ ok: false }, { ok: true, spec: { nodes: [{ kind: 'START' }, { kind: 'odd', label: 'Check' }] } }]
    vi.stubGlobal('fetch', async () => ({ json: async () => answers.shift() }))
    const onBuilt = vi.fn()
    const given = { templateId: 't', hasBoxes: true, connected: true, onClose: vi.fn(), onBuilt }
    const s = await kept(partOf(DescribeDrawer, given))
    await s.type('Ask the manager first', 'textarea')
    await s.press('DRAFT IT')
    expect(s.text()).toContain('Could not draft the workflow')
    await s.press('DRAFT IT')
    expect(s.text()).toContain('2 BOXES')
    server.answers['rpc.fn_flow_save_point'] = NO
    await s.press('REPLACE MY BOXES')
    expect(sent('fn_flow_build')).toBeUndefined()
    server.answers['rpc.fn_flow_build'] = NO
    await s.press('ADD BELOW MY BOXES')
    expect([sent('fn_flow_build'), onBuilt.mock.calls.length]).toMatchObject([{ p_replace: false }, 0])
  })

  it('documents are read from a file, changed and deleted; a key is removed after a yes', async () => {
    server.answers['rpc.fn_flow_ai_status'] = { connected: true, model: 'm1', can_set: true }
    server.answers.workflow_knowledge = [{ id: 'k1', title: 'Prices', content: 'x'.repeat(3000), updated_at: '' }]
    const s = await kept(partOf(AiSettingsDrawer, { company: 'o1', onClose: vi.fn(), onChanged: vi.fn() }))
    const file = (name: string, text: string) =>
      act(async () => {
        const box = s.at.querySelector<HTMLInputElement>('input[type=file]') as HTMLInputElement
        const given = new File([text], name)
        given.text = async () => text
        Object.defineProperty(box, 'files', { value: [given], configurable: true })
        box.dispatchEvent(new Event('change', { bubbles: true }))
      })
    await file('a.pdf', 'x')
    expect(s.text()).toContain('Upload a .txt')
    await file('faq.txt', 'y'.repeat(200001))
    expect(s.text()).toContain('only the first 200,000 characters were taken')
    server.answers['workflow_knowledge.insert'] = NO
    await s.press('SAVE DOCUMENT')
    expect(s.button('SAVE DOCUMENT')).toBeDefined()
    delete server.answers['workflow_knowledge.insert']
    await s.press('SAVE DOCUMENT')
    expect(server.last('workflow_knowledge', 'insert')).toMatchObject({ tenant_id: 'o1', title: 'faq' })
    await s.press('EDIT')
    server.answers['workflow_knowledge.update'] = [{ id: 'k1' }]
    await s.type('New prices', 'textarea')
    await s.press('SAVE DOCUMENT')
    expect(server.last('workflow_knowledge', 'update')).toMatchObject({ content: 'New prices', title: 'Prices' })
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await s.press('DELETE')
    await s.press('REMOVE KEY')
    expect([server.last('workflow_knowledge', 'delete'), sent('fn_set_ai_key')]).toEqual([undefined, undefined])
    ask.mockReturnValue(true)
    server.answers['workflow_knowledge.delete'] = []
    await s.press('DELETE')
    expect(server.writes().at(-1)).toBe('workflow_knowledge.delete')
    server.answers['rpc.fn_set_ai_key'] = NO
    await s.press('REMOVE KEY')
    expect(sent('fn_set_ai_key')).toMatchObject({ p_key: '' })
    expect(s.text()).toContain('Not allowed')
  })

  it('settings that cannot be read say so; who may not set the key sees no box for it', async () => {
    server.answers['rpc.fn_flow_ai_status'] = NO
    const s = await kept(partOf(AiSettingsDrawer, { company: 'o1', onClose: vi.fn(), onChanged: vi.fn() }))
    expect(s.text()).toContain('Not allowed')
    server.answers['rpc.fn_flow_ai_status'] = { connected: false, model: '', can_set: false }
    await s.press('TRY AGAIN')
    expect(s.text()).toContain('Only the Portal Super Admin can add or change the AI key.')
    expect(s.text()).toContain('No documents yet.')
  })
})

it('a list of colours keeps its order, and leaves out what was taken away', async () => {
  const row = {
    ...{ code: 'COL', kind: 'COLOUR', name: 'Colours' },
    values: [
      { value_code: 'RED', label_en: 'Red', color_hex: '#FF0000', active: true },
      { value_code: 'OLD', label_en: 'Old', active: false },
      { value_code: 'BLU', label_en: 'Blue', active: true },
    ],
  } as unknown as Any
  const onSaved = vi.fn()
  const given = { row, meta: { can_write: true }, supabase: db, tenant: 't1', flash, onClose: vi.fn(), onSaved }
  const s = await kept(partOf(ScaleDrawer, given as unknown as { row: Any; onClose(): void; onSaved(): void } & P))
  await s.press('↓')
  await s.press('+ ADD VALUE')
  await s.type('gre en', 'tbody tr:nth-child(3) td:nth-child(1) input')
  await s.type('Green', 'tbody tr:nth-child(3) td:nth-child(2) input')
  await s.type('#00ff00', 'tbody tr:nth-child(3) input[type=color]')
  await s.type('355 C', 'tbody tr:nth-child(3) td:nth-child(4) input')
  await s.fill('NAME', 'Our colours')
  await s.press('SAVE')
  expect(sent('fn_itemx_scale_save')).toMatchObject({
    ...{ p_tenant: 't1', p_is_new: false },
    p_s: {
      name: 'Our colours',
      values: [
        { value_code: 'BLU', sort_order: 1 },
        { value_code: 'RED', sort_order: 2 },
        { label_en: 'Green', color_hex: '#00FF00', pantone: '355 C', sort_order: 3 },
      ],
    },
  })
  await act(async () => {
    const remove = [...s.at.querySelectorAll('button')].filter(b => b.textContent === 'REMOVE' && !b.closest('table'))
    remove[0].click()
  })
  expect(sent('fn_itemx_scale_remove')).toEqual({ p_tenant: 't1', p_code: 'COL' })
  expect(onSaved).toHaveBeenCalledTimes(2)
})

it('a new goods/service is saved with the type that is shown', async () => {
  const start = { item_code: '', type_code: 'UNSORTED', description: '', description_ar: '', uom: 'EA', hs_code: '' }
  const [onCreated, onClose] = [vi.fn(), vi.fn()]
  server.answers['rpc.fn_item_meta'] = NO
  const uoms = [{ code: 'KGM' }]
  const given = { supabase: db, kind: 'PO' as const, company: 'o1', start, uoms, style: {}, onCreated, onClose }
  const s = await kept(partOf(NewItemForm, given))
  expect(s.text()).toContain('Not allowed')
  server.answers['rpc.fn_item_meta'] = { types: [{ code: 'RAW', name: 'Raw material' }] }
  await s.press('TRY AGAIN')
  const shownIn = (what: string) =>
    s.at.querySelector<HTMLSelectElement>(`[aria-label="${what}"]`)?.selectedOptions[0].text
  expect([shownIn('Goods/service type'), shownIn('UOM')]).toEqual(['UNSORTED', 'EA'])
  await s.press('CREATE GOODS/SERVICE')
  expect(s.text()).toContain('Goods/service code and a description are required')
  await s.type('yarn', '[aria-label="Goods/service code"]')
  await s.type('Yarn', '[aria-label="Description"]')
  await s.type('RAW', '[aria-label="Goods/service type"]')
  await s.type('KGM', '[aria-label="UOM"]')
  await s.type('5205', '[aria-label="HS code"]')
  server.answers['rpc.fn_order_item_create'] = NO
  await s.press('CREATE GOODS/SERVICE')
  expect([s.text().includes('Not allowed'), onCreated.mock.calls.length]).toEqual([true, 0])
  server.answers['rpc.fn_order_item_create'] = { item_code: 'YARN' }
  await s.press('CREATE GOODS/SERVICE')
  expect(sent('fn_order_item_create')).toMatchObject({ p_item: { type_code: 'RAW', uom: 'KGM', hs_code: '5205' } })
  expect(onCreated).toHaveBeenCalledWith({ item_code: 'YARN', exact: true })
  await act(async () => void s.at.firstElementChild?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
  expect(onClose).toHaveBeenCalled()
})

it('a site is saved; a city that is not in the list is told', async () => {
  const site = {
    id: 'x1',
    name: 'Store',
    site_type: 'WHS',
    country_code: 'EG',
    city: 'Cairo',
    address: 'Road 1',
    place: 'UNL:EGCAI',
    place_name: 'EGCAI · Cairo',
  }
  const setConfirm = vi.fn()
  let ok = false
  const m = {
    d: {
      relationship: { id: 'rel' },
      org: { country_code: 'EG' },
      can_edit_org: true,
      sites: [{ ...site, is_hq: true }],
    },
    ...{ busy: false, supabase: db, cname: () => 'Egypt', flash, setConfirm },
    run: async (fn: () => Promise<unknown>) => {
      await fn()
      return ok
    },
  } as unknown as PartnerModel
  const s = await kept(partOf(PartnerSites, { m }))
  expect(s.text()).toContain('WHS · Cairo · Egypt · Road 1')
  expect(s.text()).toContain('EGCAI · Cairo')
  await s.press('Edit')
  await s.fill('Site name', 'Main store')
  await s.fill('Site type', 'hq')
  await s.fill('Country', 'eg')
  await s.fill('City', 'Kairo')
  await s.fill('Address', 'Road 2')
  await s.press('Head office')
  await s.press('Save')
  expect(sent('fn_pv2_save_site')).toMatchObject({
    p: {
      id: 'x1',
      name: 'Main store',
      site_type: 'HQ',
      country: 'EG',
      city: 'Kairo',
      address: 'Road 2',
      place: 'UNL:EGCAI',
      is_hq: false,
    },
  })
  expect(s.button('Save')).toBeDefined() // refused: what was typed stays
  ok = true
  server.answers['rpc.fn_pv2_save_site'] = { city_found: false }
  await s.press('Save')
  expect(flash).toHaveBeenCalledWith('This city is not in the city list, so it was not saved', false)
  await s.press('+ Add site')
  await s.press('Cancel')
  await s.press('Delete')
  await act(() => setConfirm.mock.calls[0][0].run())
  expect(sent('fn_pv2_delete_site')).toEqual({ p_rel: 'rel', p_site: 'x1' })
})

it('a tax ID finds the organization that is there already; a search that fails is told', async () => {
  vi.useFakeTimers()
  const [onSaved, onError] = [vi.fn(), vi.fn()]
  const s = await kept(screenOf(() => useNewPartner({ tenant: 'o1', onSaved, onError })))
  server.answers['rpc.fn_org_lookup_by_identifier'] = NO
  const look = async (tax: string) => {
    await s.does(h => h.set({ tax }))
    await pass(450)
  }
  await look('123456789')
  const asked = server.calls.at(-1)?.on as string
  server.answers[asked] = NO
  await look('123456780')
  expect(onError).toHaveBeenCalledWith('Not allowed')
  server.answers[asked] = [{ name: 'Mill', type: 'MFG' }]
  await look('223456789')
  expect([s.now.is.f.name, s.now.is.found?.name]).toEqual(['Mill', 'Mill'])
  await s.does(h => h.set({ tax: '323456789' }))
  expect([s.now.is.f.name, s.now.is.found]).toEqual(['', null])
  await s.does(h => h.set({ name: 'My own' }))
  await pass(450)
  expect(s.now.is.f.name).toBe('My own')
  await s.does(h => h.save())
  expect(server.last('rpc.fn_pv2_save_partner', 'call')).toMatchObject({ p: { name: 'My own', org_type: null } })
  expect(onSaved).toHaveBeenCalled()
  server.answers['rpc.fn_pv2_save_partner'] = NO
  await s.does(h => h.save())
  expect(onError).toHaveBeenLastCalledWith('Not allowed')
})

it('messages of a shipment stand in a card for each app, with who wrote them', async () => {
  const opened = vi.fn()
  vi.stubGlobal('open', opened)
  const base = { channel: 'whatsapp', direction: 'in', created_at: '2026-12-01T00:00:00Z', body: 'Hello', event: null }
  const all = [
    { ...base, id: '1', users: { full_name: 'Mona' }, event: 'help' },
    { ...base, id: '2', phone: '2010', direction: 'out', media_path: 'p/a.jpg', media_name: 'a.jpg' },
    { ...base, id: '3', channel: 'wecom', wecom_contacts: { nickname: 'Li', display_name: null } },
    { ...base, id: '4', channel: 'wecom', wecom_contacts: null },
  ]
  server.db.from = (() => new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : () => query) })) as never
  let given: unknown = { data: null, error: { message: 'Not allowed' } }
  const query: object = new Proxy(
    {},
    {
      get: (_, k) => (k === 'then' ? (done: (x: unknown) => void) => Promise.resolve(given).then(done) : () => query),
    },
  )
  const s = await kept(partOf(ShipmentWhatsApp, { shipmentId: 's1' }))
  expect(s.text()).toContain('Not allowed')
  given = { data: all, error: null }
  await s.press('TRY AGAIN')
  await s.unfold()
  for (const said of ['WHATSAPP · 2', 'WECOM · 2', 'NEEDS HELP', 'Mona ·', '+2010 ·', 'Li ·', 'WeChat ·'])
    expect(s.text()).toContain(said)
  server.answers['storage.createSignedUrl'] = NO
  await s.press('a.jpg')
  expect(opened).not.toHaveBeenCalled()
  server.answers['storage.createSignedUrl'] = { signedUrl: 'https://files/a' }
  await s.press('a.jpg')
  expect(opened).toHaveBeenCalledWith('https://files/a', '_blank', 'noopener')
})

it('the speed of pages and calls is sent once, when the page is left', async () => {
  let give = (_: object) => {}
  const stop = vi.fn()
  vi.stubGlobal(
    'PerformanceObserver',
    class {
      constructor(to: typeof give) {
        give = to
      }
      observe() {}
      disconnect = stop
    },
  )
  const beacon = vi.fn()
  Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
  const s = await partOf(RealSpeed, {})
  window.dispatchEvent(new Event('pagehide'))
  expect(beacon).not.toHaveBeenCalled()
  backend.vital({ name: 'LCP', value: 1200.4 })
  backend.vital({ name: 'CLS', value: 0.1 })
  backend.vital({ name: 'FID', value: 3 })
  const call = (initiatorType: string, name: string) => ({ initiatorType, name, duration: 80 })
  give({
    getEntries: () => [
      call('fetch', `${location.origin}/api/search?q=secret`),
      call('img', `${location.origin}/api/search`),
      call('fetch', 'https://elsewhere.example/api/x'),
    ],
  })
  window.dispatchEvent(new Event('pagehide'))
  const { samples } = JSON.parse(beacon.mock.calls[0][1])
  expect(samples.map((x: { metric: string; value: number }) => [x.metric, x.value])).toEqual([
    ['LCP', 1200],
    ['CLS', 100],
    ['TIME', 80],
  ])
  expect(beacon.mock.calls[0][1]).not.toContain('secret')
  window.dispatchEvent(new Event('pagehide'))
  expect(beacon).toHaveBeenCalledTimes(1)
  await s.leave()
  expect(stop).toHaveBeenCalled()
})
