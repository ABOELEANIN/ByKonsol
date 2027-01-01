// @vitest-environment jsdom
// SYSTEM TOOLS, the messages above the work queue, the port days of a shipment, a new organization, support programmes and
// the sizes of a style, as a person uses them.
import { createElement, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, router } = vi.hoisted(() => ({ client: { db: {} as object }, router: { refresh: vi.fn() } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }))
import ToolsClient from '@/features/admin/components/ToolsClient'
import { ProgrammesTab } from '@/features/claims/components/Programmes'
import type { Claims } from '@/features/claims/hooks/useClaims'
import type { Home } from '@/features/claims/lib/claims'
import { programmeForm, type Programme } from '@/features/claims/lib/programmes'
import { CompanyNew } from '@/features/company/components/CompanyNew'
import type { Any } from '@/features/items/components/setup/shared'
import { MakeStyle, StyleAxes } from '@/features/items/components/setup/variants/StyleAxes'
import type { StyleState } from '@/features/items/components/setup/variants/useStyle'
import type { Axis } from '@/features/items/lib/variants'
import PortDaysCard from '@/features/shipments/components/detail/PortDaysCard'
import type { PortDays } from '@/features/shipments/lib/portDays'
import NotificationsPanel from '@/features/work/components/NotificationsPanel'

type Page = Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
let page: Page
const start = (answers: Record<string, unknown>, user = { id: 'u1' }) => {
  server = fakeDb(answers, user)
  client.db = server.db
}
const args = (fn: string) => (server.last(`rpc.${fn}`, 'call') ?? {}) as Record<string, unknown>
const labelled = (label: string, value: string, nth = 0) => {
  const box = page.at.querySelectorAll(`[aria-label="${label}"]`)[nth]
  box.id = 'typed-now'
  return page.type(value, '#typed-now').then(() => box.removeAttribute('id'))
}
beforeEach(() => {
  router.refresh.mockClear()
  start({})
})
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('SYSTEM TOOLS', () => {
  const TOOL = {
    ...{
      id: 't1',
      code: 'VGM',
      name: 'VGM check',
      description: 'Weight of a container',
      kind: 'FORM',
      status: 'ACTIVE',
    },
    ...{ icon: '◎', color: '#129AF1', route: null, url: null, instructions: '', sort: 100, show_on_shipment: true },
    ...{ fields: [], checks: [], modules: ['FOU'], is_system: false },
  }
  const TRACK = {
    ...TOOL,
    id: 't2',
    code: 'TRACK',
    name: 'Tracking',
    kind: 'LINK',
    status: 'OFF',
    url: 'https://t.example',
  }
  const tools = async (answers: Record<string, unknown> = {}) => {
    start({
      system_tools: [TOOL, TRACK],
      'system_tools.update': [{ id: 't1' }],
      'system_tools.delete': [{ id: 't1' }],
      'rpc.fn_tool_usage': [{ code: 'VGM', steps: 3, templates: 1, runs: 5 }],
      ...answers,
    })
    page = await partOf(ToolsClient, {})
  }
  const saved = () => server.last('system_tools', 'insert')

  it('are found by a word and by status', async () => {
    await tools()
    expect(page.text()).toContain('used by 3 steps in 1 workflow · 5 results')
    await page.type('track', '[placeholder="Search tools"]')
    expect([page.text().includes('VGM check'), page.text().includes('Tracking')]).toEqual([false, true])
    await page.type('nothing', '[placeholder="Search tools"]')
    expect(page.text()).toContain('NO TOOL MATCHES')
  })

  it('that cannot be read do not look like none, and are asked for again', async () => {
    await tools({ 'rpc.fn_tool_usage': NO })
    expect(page.text()).toContain('Not allowed')
    expect(page.text()).not.toContain('NO TOOLS YET')
    server.answers['rpc.fn_tool_usage'] = []
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('VGM check')
  })

  it('switched off in the list stay as they were when that is refused', async () => {
    await tools()
    page.at.querySelectorAll('select')[1].id = 'first-tool'
    await page.type('OFF', '#first-tool')
    expect(server.last('system_tools', 'update')).toEqual({ status: 'OFF' })
    server.answers['system_tools.update'] = NO
    await page.type('COMING_SOON', '#first-tool')
    expect(page.text()).toContain('Not allowed')
  })

  it('that are used say so before they are deleted', async () => {
    const asked = vi.fn((_: string) => false)
    vi.stubGlobal('confirm', asked)
    await tools()
    await page.press('DELETE')
    expect(asked.mock.calls[0][0]).toContain('used by 3 step(s) in 1 workflow(s)')
    expect(server.writes()).toEqual([])
    asked.mockReturnValue(true)
    await page.press('DELETE')
    expect(server.writes()).toHaveLength(1)
    expect(page.text()).toContain('Tool deleted')
    server.answers['system_tools.delete'] = []
    await page.press('DELETE')
    expect(page.text()).not.toContain('Tool deleted')
  })

  it('a new one gets its code from its name, and its kind decides what is asked', async () => {
    await tools()
    await page.press('+ NEW TOOL')
    await page.press('SAVE')
    expect(page.text()).toContain('A name and a code are needed')
    await page.fill('NAME', 'Port tracking')
    expect((page.box('CODE') as HTMLInputElement).value).toBe('PORT_TRACKING')
    await page.fill('CODE', 'port_track')
    await page.fill('WHAT IT DOES', 'Opens the page of the port')
    await page.fill('TYPE', 'BUILT_IN')
    await page.press('SAVE')
    expect(page.text()).toContain('A built-in screen needs its route')
    await page.fill('SCREEN', 'bl-check')
    await page.fill('TYPE', 'LINK')
    await page.fill('WEB ADDRESS', 'https://port.example')
    await page.fill('STATUS', 'COMING_SOON')
    await page.fill('ICON', '⚓')
    await page.type('#112233', 'input[type=color]')
    await page.fill('ORDER', '7')
    await page.press('FIN')
    await page.press('LIN')
    await page.press('FIN')
    await page.press("In the shipment's tools bar")
    await page.press('SAVE')
    expect(saved()).toMatchObject({
      ...{ code: 'PORT_TRACK', name: 'Port tracking', kind: 'LINK', url: 'https://port.example', route: null },
      ...{ status: 'COMING_SOON', icon: '⚓', color: '#112233', sort: 7, modules: ['LIN'], show_on_shipment: false },
    })
    expect(page.text()).toContain('Tool saved')
  })

  it('a new code of a used tool is told, and a code that is taken is refused in words', async () => {
    await tools({ 'system_tools.update': { error: { message: 'duplicate key', code: '23505' } } })
    await page.press('EDIT')
    await page.fill('CODE', 'VGM2')
    expect(page.text()).toContain('The 3 step(s) using this tool move to the new code automatically')
    await page.press('SAVE')
    expect(page.text()).toContain('Another tool already has this code')
    await page.press('CANCEL')
    await page.press('DUPLICATE')
    expect((page.box('CODE') as HTMLInputElement).value).toBe('VGM_COPY')
  })

  it('the AI drafts one, says when it cannot, and improves an open one', async () => {
    const answer = vi.fn(async () => ({ json: async () => ({ ok: false, error: 'The AI is busy' }) as object }))
    vi.stubGlobal('fetch', answer)
    await tools()
    await page.press('✦ CREATE WITH AI')
    await page.type('A check of the certificate of origin', 'textarea')
    await page.press('DRAFT IT')
    expect(page.text()).toContain('The AI is busy')
    const spec = { name: 'Origin check', kind: 'CHECKLIST', checks: [{ category: 'Form', rule: 'It is stamped' }] }
    answer.mockResolvedValue({ json: async () => ({ ok: true, spec }) })
    await page.press('DRAFT IT')
    expect((page.box('NAME') as HTMLInputElement).value).toBe('Origin check')
    answer.mockResolvedValue({ json: async () => ({ ok: true, spec: { description: 'For exports to the EU' } }) })
    await page.type('Say what it is for', '[placeholder^="Ask the AI"]')
    await page.press('✦ IMPROVE')
    expect((page.box('WHAT IT DOES') as HTMLInputElement).value).toBe('For exports to the EU')
    answer.mockRejectedValue(new Error('No connection'))
    await page.type('Once more', '[placeholder^="Ask the AI"]')
    await page.press('✦ IMPROVE')
    expect(page.text()).toContain('No connection')
  })
})

describe('messages above the work queue', () => {
  const note = (more: object) => ({
    ...{ id: 'n1', title: 'Approval needed: B/L', message: 'Please look', created_at: '2026-12-24T08:00:00Z' },
    ...{ shipment_id: 's1', link_ss: null, user_ids: ['u1'], ...more },
  })

  it('show what waits for this person and lead to the step or the shipment', async () => {
    start({
      workflow_notifications: [
        note({}),
        note({ id: 'n2', title: 'Sent', link_ss: 'step9', message: null }),
        note({ id: 'n3', title: 'Rates changed', shipment_id: null, user_ids: null }),
      ],
    })
    page = await partOf(NotificationsPanel, {})
    await page.unfold()
    expect(page.text()).toContain('NOTIFICATIONS · 3')
    expect(page.text().match(/for you/g)).toHaveLength(1)
    expect([...page.at.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual([
      '/shipments/s1',
      '/portal/step9',
    ])
    page.at.querySelector<HTMLElement>('[title=Collapse]')!.click()
    await vi.waitFor(() => expect(page.text()).not.toContain('Please look'))
  })

  it('that cannot be read are not passed over in silence', async () => {
    start({ workflow_notifications: NO })
    page = await partOf(NotificationsPanel, {})
    expect(page.text()).toContain('Not allowed')
    server.answers.workflow_notifications = []
    await page.press('TRY AGAIN')
    expect(page.text()).toBe('')
  })
})

describe('demurrage and storage of a shipment', () => {
  const DAYS: PortDays = {
    ...{ at: null, out: null, back: null, free: 7, day: 50, cur: 'USD', store_free: null, store_day: null },
    ...{ store_cur: null, contract: 'k1', size: '40', count: 2 },
  }
  const contracts = [
    { id: 'k1', party_name: 'First Line', contract_no: 'C-1', lines: [{ svc: 'DDEM' }] },
    { id: 'k2', party_name: 'Port', contract_no: null, lines: [{ svc: 'DSTG' }] },
  ]
  const open = async (days: PortDays | null = DAYS) => {
    page = await partOf(PortDaysCard, { shipmentId: 's1', days, contracts })
    if (days) await page.unfold()
  }
  const box = (label: string) =>
    [...page.at.querySelectorAll('label')].find(l => l.textContent?.startsWith(label))?.querySelector('input,select')

  it('shows nothing for a shipment that has none', async () => {
    await open(null)
    expect(page.text()).toBe('')
  })

  it('shows names, not codes, and saves the changed boxes', async () => {
    start({ 'rpc.fn_shipment_port_days_save': { ...DAYS, free: 10, contract: null } })
    await open()
    expect(page.text()).toContain('First Line C-1')
    expect(page.text()).toContain('40 ft')
    await page.press('EDIT')
    const free = box('FREE DAYS OF THE CONTAINER')!
    free.id = 'free'
    await page.type('10', '#free')
    const left = box('LEFT THE PORT')!
    left.id = 'left'
    await page.type('2026-12-20T10:00', '#left')
    await page.press('SAVE')
    expect(args('fn_shipment_port_days_save')).toMatchObject({
      p_shipment: 's1',
      p_data: { free: '10', size: '40', out: new Date('2026-12-20T10:00').toISOString(), back: '' },
    })
    expect(router.refresh).toHaveBeenCalled()
    expect(page.text()).not.toContain('First Line')
  })

  it('an export takes the day it entered the port instead of the return of the empty containers', async () => {
    start({ 'rpc.fn_shipment_port_days_save': { ...DAYS, export: true } })
    await open({ ...DAYS, export: true })
    expect(page.text()).toContain('until they are loaded on the vessel')
    expect(page.text()).not.toContain('EMPTY CONTAINER RETURNED')
    await page.press('EDIT')
    const entered = box('CONTAINERS ENTERED THE PORT')!
    entered.id = 'entered'
    await page.type('2026-12-18T10:00', '#entered')
    expect(box('LOADED ON THE VESSEL')).toBeDefined()
    const taken = box('EMPTY CONTAINERS PICKED UP')!
    taken.id = 'taken'
    await page.type('2026-12-15T10:00', '#taken')
    await page.press('SAVE')
    expect(args('fn_shipment_port_days_save')).toMatchObject({
      p_data: {
        ...{ at: new Date('2026-12-18T10:00').toISOString(), out: '' },
        taken: new Date('2026-12-15T10:00').toISOString(),
      },
    })
  })

  it('a refusal keeps what was typed', async () => {
    start({ 'rpc.fn_shipment_port_days_save': { error: { message: 'x', code: '42501' } } })
    await open()
    await page.press('EDIT')
    await page.press('SAVE')
    expect(page.text()).toContain('You cannot change this shipment')
    server.answers['rpc.fn_shipment_port_days_save'] = { error: { message: 'Free days are too many' } }
    await page.press('SAVE')
    expect(page.text()).toContain('Free days are too many')
    await page.press('CANCEL')
    expect(page.button('EDIT')).toBeDefined()
  })
})

describe('a new organization', () => {
  const flash = vi.fn()
  const onCreated = vi.fn()
  beforeEach(() => [flash, onCreated].forEach(f => f.mockClear()))
  const open = async (answers: Record<string, unknown>) => {
    start({ 'rpc.fn_org_types': [{ code: 'MFG', name: 'Manufacturer' }], 'rpc.fn_company_create': 'o9', ...answers })
    page = await partOf(CompanyNew, { open: true, onClose: vi.fn(), onCreated, flash })
    await page.fill('ORGANIZATION NAME', ' North Mills ')
    await page.fill('TAX ID', '100-200-300')
  }

  it('is created with its type and country', async () => {
    await open({})
    await page.fill('TYPE', 'stakeholder')
    await page.fill('COUNTRY', 'sa')
    await page.press('CREATE')
    expect(args('fn_company_create')).toEqual({
      ...{ p_name: 'North Mills', p_tax: '100-200-300', p_country: 'SA', p_type: 'partner' },
    })
    expect(flash).toHaveBeenCalledWith('Organization created', true)
    expect(onCreated).toHaveBeenCalled()
  })

  it('with a tax ID that is taken is refused in words, and the form stays', async () => {
    await open({ 'rpc.fn_company_create': { error: { message: 'duplicate', code: '23505' } } })
    await page.press('CREATE')
    expect(flash).toHaveBeenCalledWith('An organization with this Tax ID already exists', false)
    server.answers['rpc.fn_company_create'] = NO
    await page.press('CREATE')
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    expect(onCreated).not.toHaveBeenCalled()
  })
})

describe('support programmes', () => {
  const FAIRS: Programme = {
    ...{ id: 'p1', name: 'Fairs', source_id: 's1', exports_from: '2026-01-01', exports_to: null, apply_by: null },
    ...{ ceiling: null, currency: null, without_zones: true, conditions: 'Only once', regulation: 'Decree 5' },
    ...{ article: 'Art. 2', verified_on: null, rates: [{ sector: 'Textile', hs_prefix: '52', rate_pct: 8 }] },
    ...{ council: 'Textile council', markets: ['KE', 'ZA'], collected_pct: 80, local_pct: 40 },
  }
  const PLAIN: Programme = {
    ...FAIRS,
    ...{
      id: 'p2',
      name: 'Transport',
      exports_to: '2026-12-31',
      apply_by: '2027-03-01',
      ceiling: 5000,
      currency: 'EGP',
    },
    ...{ without_zones: false, conditions: null, article: null, verified_on: '2026-12-01' },
    rates: [{ sector: 'All', hs_prefix: null, rate_pct: 5 }],
  }
  const sources = [
    { id: 's1', module: 'EDF', regulation: 'Decree 5', article: 'Art. 2' },
    { id: 's2', module: 'EDF', regulation: 'Decree 9', article: null },
    { id: 's3', module: 'TAD', regulation: 'Customs law', article: null },
  ]
  const home = (more: object) =>
    ({
      ...{ is_admin: true, programmes: [FAIRS, PLAIN], sources, trademarks: [], trademark_rates: [], ...more },
    }) as unknown as Home
  const saveProgramme = vi.fn()
  /** The list and its window, with the row that is open kept as the page keeps it. */
  function Both({ home }: { home: Home }) {
    const [row, setRow] = useState<ReturnType<typeof programmeForm> | null>(null)
    const programme = { row, open: setRow, change: setRow, close: () => setRow(null) }
    const none = { row: null }
    const m = { programme, trademark: none, trademarkRates: none, busy: false, saveProgramme } as unknown as Claims
    return createElement('div', null, createElement(ProgrammesTab, { m, home }))
  }

  it('show rates, days and what is not confirmed yet; only an admin may edit', async () => {
    page = await partOf(Both, { home: home({ is_admin: false }) })
    await page.unfold()
    expect(page.text()).toContain('Textile (HS 52): 8 %')
    expect(page.text()).toContain('2026-01-01 – …')
    expect(page.text().match(/Not confirmed/g)).toHaveLength(1)
    expect(page.button('EDIT')).toBeUndefined()
  })

  it('none yet says who enters them', async () => {
    page = await partOf(Both, { home: home({ programmes: [] }) })
    await page.unfold()
    expect(page.text()).toContain('No support programmes yet')
  })

  it('a new one is filled in and saved as typed', async () => {
    page = await partOf(Both, { home: home({}) })
    await page.unfold()
    await page.press('+ NEW PROGRAMME')
    await page.fill('SUPPORT PROGRAMME', 'Branding')
    expect([...page.box('LEGAL SOURCE').querySelectorAll('option')].map(o => o.textContent)).toEqual([
      ...['Choose', 'Decree 5 · Art. 2', 'Decree 9'],
    ])
    await page.fill('LEGAL SOURCE', 's2')
    await page.fill('EXPORTS RELEASED FROM', '2026-02-01')
    await page.fill('EXPORTS RELEASED UNTIL', '2026-11-30')
    await page.fill('APPLY BY', '2027-01-31')
    await page.fill('LIMIT PER ORGANIZATION', '900')
    await page.fill('CONDITIONS', 'With a trade mark')
    await page.press('The programme leaves out exports from a zone')
    await labelled('Sector', 'Food')
    await labelled('HS code starts with', '20')
    await labelled('Rate %', '6')
    await page.press('+ RATE')
    await labelled('Sector', 'Leather', 1)
    await page.press('REMOVE')
    await page.press('SAVE')
    expect(saveProgramme.mock.calls.at(-1)?.[0]).toMatchObject({
      ...{ id: '', name: 'Branding', source_id: 's2', exports_from: '2026-02-01', exports_to: '2026-11-30' },
      ...{ apply_by: '2027-01-31', ceiling: '900', conditions: 'With a trade mark', without_zones: true },
      rates: [{ sector: 'Leather' }],
    })
  })
})

describe('the sizes and colours of a style', () => {
  const scales = [
    { code: 'EU', name: 'Shoes', kind: 'SIZE', active: true, values: [{ value_code: '40', active: true }] },
    { code: 'OLD', name: 'Old', kind: 'SIZE', active: false, values: [] },
  ]
  const calls = { save: vi.fn(), createVariants: vi.fn(), makeStyle: vi.fn() }
  let axes: Axis[]
  function Axes({ first, w }: { first: Axis[]; w: boolean }) {
    const [now, setAxes] = useState(first)
    axes = now
    const m = { ...calls, style: 'TEE', axes: now, setAxes, busy: false } as unknown as StyleState
    return createElement(StyleAxes, { m, w, scales: scales as Any[] })
  }

  it('an axis takes its name from the list and starts without values', async () => {
    page = await partOf(Axes, { first: [], w: true })
    await page.unfold()
    expect(page.button('CREATE ALL VARIANTS')?.disabled).toBe(true)
    await page.press('+ ADD AXIS')
    await page.type('EU', 'select')
    await page.press('40')
    expect(axes).toEqual([{ axis: 'SIZE', scale: 'EU', label: '', values: ['40'] }])
    expect([...page.at.querySelectorAll('option')].map(o => o.textContent)).toEqual(['—', 'EU · Shoes'])
    await page.type('shoe size', '[placeholder="SIZE"]')
    expect(axes[0].axis).not.toContain(' ')
    await page.press('REMOVE')
    expect(axes).toEqual([])
  })

  it('without the right to write nothing can be changed', async () => {
    page = await partOf(Axes, { first: [{ axis: 'SIZE', scale: 'EU', label: '', values: [] }], w: false })
    await page.unfold()
    expect([page.button('SAVE'), page.button('REMOVE')]).toEqual([undefined, undefined])
    expect(page.at.querySelector('select')?.disabled).toBe(true)
  })

  it.each([
    [{ status: 'DRAFT', parent_code: 'POLO' }, 'THIS IS A VARIANT OF POLO'],
    [{ status: 'ACTIVE' }, 'ONLY A DRAFT CAN BECOME A STYLE'],
    [{ status: 'DRAFT' }, 'MAKE IT A STYLE'],
  ])('goods %o: %s', async (i, words) => {
    page = await partOf(MakeStyle, { m: { ...calls, busy: false } as unknown as StyleState, w: true, i: i as Any })
    await page.unfold()
    expect(page.text()).toContain(words)
  })
})
