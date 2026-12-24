// @vitest-environment jsdom
// Pages that the server draws (website, dashboard, rate comparison), and forms and tables: speed, steps of a department,
// boxes of a run, the WhatsApp number, packs, columns of a list, the browser tab, details and files of goods, pictures.
import { act, createElement, useState, type FunctionComponent, type ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({
  db: {} as object,
  me: { tenant_id: 't1' } as object | null,
  cookies: {} as Record<string, string>,
  refresh: vi.fn(),
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.db }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => now.me }))
vi.mock('@/infra/i18n/server', () => ({ getLocale: async () => 'en' }))
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: (k: string) => (k in now.cookies ? { value: now.cookies[k] } : undefined) }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: now.refresh }),
  usePathname: () => '/',
  notFound: () => {
    throw new Error('not found')
  },
}))
import DashboardPage from '@/app/(dashboard)/dashboard/page'
import RateComparisonPage from '@/app/(dashboard)/shipments/[id]/rate-comparison/page'
import Landing from '@/app/page'
import { DEFAULT_CONTENT } from '@/components/landing/content'
import SpeedClient from '@/features/admin/components/SpeedClient'
import { Pic, Sec } from '@/features/documents/components/DocSettingsClientParts'
import TplTop from '@/features/flows/components/TplTop'
import { useFullScreen } from '@/features/flows/components/useFullScreen'
import type { TplEditor } from '@/features/flows/hooks/useTemplateEditor'
import DetailsBasics from '@/features/items/components/setup/DetailsBasics'
import DetailsStock from '@/features/items/components/setup/DetailsStock'
import { FilesSection } from '@/features/items/components/setup/DetailsTabParts'
import { asRow, type Any } from '@/features/items/components/setup/shared'
import type { DetailsM } from '@/features/items/components/setup/useDetailsTab'
import { PackDrawer } from '@/features/items/components/setup/variants/PackDrawer'
import { ColumnsField } from '@/features/master-data/components/designer/ColumnsField'
import type { Tbl } from '@/features/master-data/components/masterTablesShared'
import type { TableDesign } from '@/features/master-data/hooks/useTableDesign'
import type { Draft } from '@/features/master-data/lib/tableDesign'
import { NumberSetup } from '@/features/messaging/components/whatsapp/NumberSetup'
import type { WaSetup } from '@/features/messaging/lib/waScreen'
import { BrowserTab } from '@/features/platform/components/website/editor/BrowserTab'
import type { WebsiteModel } from '@/features/platform/hooks/useWebsiteEditor'
import { BoxTable } from '@/features/shipments/components/run/BoxTable'
import type { RunView } from '@/features/shipments/lib/run'
import { QueueFilters, QueueSteps } from '@/features/work/components/QueueSteps'
import type { Queue } from '@/features/work/components/useQueue'
import type { Db } from '@/infra/supabase/types'

type Page = Awaited<ReturnType<typeof partOf>>
const NO = { error: { message: 'Not allowed' } }
const flash = vi.fn()
let server: ReturnType<typeof fakeDb>
let page: { leave: () => Promise<unknown> } | null
const start = (answers: Record<string, unknown> = {}) => {
  server = fakeDb(answers)
  now.db = server.db
}
const db = () => server.db as unknown as Db
const kept = async <T>(opened: Promise<T & { leave: () => Promise<unknown> }>) => {
  const p = await opened
  page = p
  return p
}
/** A page that the server draws, as the browser shows it. */
const drawn = async (made: Promise<ReactElement>) => {
  const element = await made
  const p = await kept(partOf(() => element, {}))
  await p.unfold()
  return p
}
const wait = (ms: number) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
const give = async (p: Pick<Page, 'at'>, file: File | null, nth = 0) => {
  const box = p.at.querySelectorAll<HTMLInputElement>('input[type=file]')[nth]
  Object.defineProperty(box, 'files', { configurable: true, value: file ? [file] : [] })
  await act(async () => void box.dispatchEvent(new Event('change', { bubbles: true })))
  await wait(20)
}
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(now, { me: { tenant_id: 't1' }, cookies: {} })
  page = null
  start()
})
afterEach(async () => {
  await page?.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the home page', () => {
  const CHOSEN = { byk_lang: 'en', byk_gate: '1' }

  it('asks for a language first, on every new visit', async () => {
    const p = await drawn(Landing())
    expect(p.at.querySelector('.byk-lang-gate')).not.toBeNull()
    await p.leave()
    now.cookies = { byk_lang: 'en' }
    expect((await drawn(Landing())).at.querySelector('.byk-lang-gate')).not.toBeNull()
  })

  it('shows what was published, with or without the assistant', async () => {
    now.cookies = CHOSEN
    const published = { ...DEFAULT_CONTENT, footer: { note: 'Made in Alexandria' } }
    start({
      site_content: [
        { key: 'landing', content: published },
        { key: 'assistant', content: { enabled: false, title: 'Ask us' } },
      ],
    })
    const p = await drawn(Landing())
    expect(p.text()).toContain('Made in Alexandria')
    expect(p.at.innerHTML).not.toContain('Ask us')
    await p.leave()
    server.answers.site_content = [{ key: 'assistant', content: { title: 'Ask us' } }]
    expect((await drawn(Landing())).at.innerHTML).toContain('Ask us')
  })

  it('still opens when the database does not answer', async () => {
    now.cookies = CHOSEN
    now.db = {}
    expect((await drawn(Landing())).text()).toContain(DEFAULT_CONTENT.brand.tagline)
  })
})

describe('the dashboard', () => {
  it('shows the totals and the newest shipments', async () => {
    const recent = [
      { id: 'abcdefgh-1', reference: null, module_code: 'FIN', status: 'ACTIVE', created_at: '2026-12-01T00:00:00Z' },
      { id: 's2', reference: 'im-2', module_code: 'XXX', status: 'DONE', created_at: '2026-12-02T00:00:00Z' },
    ]
    start({ 'rpc.fn_dashboard_summary': { total: 12, active: 7, completed: 5, by_module: { FIN: 9 }, recent } })
    const p = await drawn(DashboardPage())
    expect(p.text()).toMatch(/TOTAL SHIPMENTS12ACTIVE7COMPLETED5/)
    expect(p.text()).toContain('Foreign Inbound9')
    expect([...p.at.querySelectorAll('tbody tr')].map(r => r.firstChild?.textContent)).toEqual(['ABCDEFGH', 'IM-2'])
  })

  it('that cannot be read is not shown as 0 shipments', async () => {
    start({ 'rpc.fn_dashboard_summary': NO })
    await expect(DashboardPage()).rejects.toThrow('Not allowed')
    now.me = null
    expect((await drawn(DashboardPage())).text()).toContain('NO SHIPMENTS YET')
  })
})

describe('the comparison of rates', () => {
  const quote = (id: string, total_rate: number | null, more: object = {}) => ({
    ...{ id, lsp_name: `Line ${id}`, lsp_role: 'CARRIER', currency: 'USD', total_rate, status: 'SUBMITTED' },
    ...{ rate_lines: [{ type: 'Freight', amount: total_rate }], ...more },
  })
  const open = (
    quotations: object[],
    v_shipments: object | null = { id: 's1', reference: 'IM-1', module_code: 'FIN' },
  ) => {
    start({ quotations, v_shipments, 'quotations.update': [{ id: 'a' }] })
    return RateComparisonPage({ params: Promise.resolve({ id: 's1' }) })
  }

  it('names the lowest of one currency', async () => {
    const p = await drawn(open([quote('a', 900), quote('b', 1200, { rate_lines: null, status: 'SELECTED' })]))
    expect(p.text().match(/LOWEST/g)).toHaveLength(1)
    expect(p.text()).toMatch(/FreightUSD 900\.00—/)
    expect(p.text()).toMatch(/TOTALUSD 900\.00\s*LOWEST/)
  })

  it('does not call 900 dollars less than 1,200 pounds', async () => {
    const p = await drawn(open([quote('a', 900), quote('b', 1200, { currency: 'EGP' })]))
    expect(p.text()).not.toContain('LOWEST')
  })

  it('none yet, and no such shipment', async () => {
    expect((await drawn(open([]))).text()).toContain('NO QUOTATIONS YET')
    await expect(open([], null)).rejects.toThrow('not found')
  })
})

describe('the speed page', () => {
  it('marks what is over the limit, for screens, jobs and people', async () => {
    const call = {
      day: '2026-12-23',
      kind: 'app',
      name: 'fn_x',
      calls: 1200,
      avg_ms: 1500,
      max_ms: 9000,
      limit_ms: 1000,
    }
    const real = { kind: 'page', name: '/orders', metric: 'LCP', n: 40, within_ms: 3000, good_ms: 2500, good_share: 60 }
    start({
      'rpc.fn_query_speed': [
        { ...call, before_ms: null },
        { ...call, kind: 'job', name: 'job_y', avg_ms: 10, before_ms: 20 },
      ],
      'rpc.fn_real_speed': [real, { ...real, metric: 'ODD', within_ms: 1 }],
    })
    const p = await kept(partOf(SpeedClient, {}))
    await p.unfold()
    expect(p.text()).toContain('MEASURED ON 2026-12-23')
    expect(p.text().match(/OVER THE LIMIT/g)).toHaveLength(2)
    expect(p.text()).toContain('BACKGROUND JOB')
    expect(p.text()).toContain('Main content shown')
    expect(p.text()).toContain('No measurement yet. It starts when people use the app.')
  })

  it('says why there are no numbers', async () => {
    start({ 'rpc.fn_query_speed': NO, 'rpc.fn_real_speed': NO })
    const p = await kept(partOf(SpeedClient, {}))
    expect(p.text().match(/Not allowed/g)).toHaveLength(2)
    await p.leave()
    start({ 'rpc.fn_query_speed': [], 'rpc.fn_real_speed': [] })
    const none = await kept(partOf(SpeedClient, {}))
    await none.unfold()
    expect(none.text()).toContain('It runs every night')
  })
})

describe('the steps of a department', () => {
  const step = {
    ...{
      shipment_step_id: 'x1',
      department_id: 'd1',
      step_name: 'Book',
      function_name: 'Booking',
      process_name: 'Import',
    },
    ...{ phase_name: 'Start', shipment_reference: 'IM-1', department_name: 'Customs', status: 'IN_PROGRESS' },
    ...{ due_at: '2020-01-01T00:00:00Z', has_form: true, record_count: 2 },
  }
  const queue = (more: object = {}) =>
    ({
      ...{
        loading: false,
        depts: [{}],
        inTab: [step],
        showDepartment: true,
        actingAs: 'u9',
        companies: [['c1', 'North']],
      },
      ...{ groups: [{ id: 'c1', name: 'North', items: [step] }], q: '', company: '', status: 'OPEN' },
      ...{ setQ: vi.fn(), setCompany: vi.fn(), setStatus: vi.fn(), ...more },
    }) as unknown as Queue

  it('are opened as the person one acts for', async () => {
    const p = await kept(partOf(QueueSteps as FunctionComponent<{ m: Queue }>, { m: queue() }))
    await p.unfold()
    expect(p.at.querySelector('a')?.getAttribute('href')).toBe('/portal/x1?as=u9')
    expect(p.text()).toContain('IN PROGRESS')
    const plain = { ...step, due_at: null, has_form: false, function_name: null }
    await p.show({
      m: queue({ actingAs: '', showDepartment: false, groups: [{ id: 'c1', name: 'N', items: [plain] }] }),
    })
    expect(p.at.querySelector('a')?.getAttribute('href')).toBe('/portal/x1')
    expect(p.text()).not.toContain('DEPARTMENT')
  })

  it.each([
    [{ loading: true }, 'LOADING'],
    [{ depts: [] }, 'YOU ARE NOT IN A DEPARTMENT YET'],
    [{ inTab: [] }, 'NOTHING ASSIGNED'],
    [{ groups: [] }, 'NO STEPS MATCH'],
  ])('empty because %o', async (more, words) => {
    const p = await kept(partOf(QueueSteps as FunctionComponent<{ m: Queue }>, { m: queue(more) }))
    expect(p.text()).toContain(words)
  })

  it('are filtered by words, organization and status', async () => {
    const m = queue()
    const p = await kept(partOf(QueueFilters, { m }))
    await p.type('book', 'input')
    const [company, status] = p.at.querySelectorAll('select')
    company.id = 'company'
    status.id = 'status'
    await p.type('c1', '#company')
    await p.type('ALL', '#status')
    expect([m.setQ, m.setCompany, m.setStatus].map(f => vi.mocked(f).mock.calls)).toEqual([
      [['book']],
      [['c1']],
      [['ALL']],
    ])
  })
})

describe('the boxes of a run', () => {
  const box = (node_id: string, status: string, more: object = {}) => ({
    ...{ node_id, status, entered_at: '2026-12-01T10:00:00Z', done_at: null, outcome: null, last_error: null, ...more },
  })
  const view = (flow: object[], flow_status = 'RUNNING') =>
    ({
      run: { flow_status },
      nodes: [
        { id: 'a', kind: 'APPROVAL', label: 'Manager' },
        { id: 'c', kind: 'CONDITION', label: 'Big?' },
        { id: 's', kind: 'START' },
      ],
      ...{ names: {}, events: [], people: {}, flow },
    }) as unknown as RunView
  const act2 = vi.fn()

  it('say what happened, and offer only what can be done', async () => {
    const flow = [
      box('s', 'DONE', { done_at: '2026-12-01T10:00:01Z' }),
      box('a', 'DONE', { done_at: '2026-12-01T12:00:00Z', outcome: 'NO' }),
      box('c', 'FAILED', { last_error: 'No answer', attempts: 3, outcome: 'YES' }),
      box('w', 'WAITING', { wait_until: '2026-12-02T10:00:00Z' }),
      box('k', 'SKIPPED'),
    ]
    const p = await kept(partOf(BoxTable, { view: view(flow), busy: false, act: act2 }))
    for (const words of ['REJECTED', 'No answer · attempt 3', 'Continues', 'SLOWEST']) expect(p.text()).toContain(words)
    await p.press('RETRY')
    await p.press('SKIP')
    await p.press('⟲ REWIND HERE')
    expect(act2.mock.calls.map(c => [c[0], c[1].p_node])).toEqual([
      ...[
        ['fn_run_retry', 'c'],
        ['fn_run_skip', 'c'],
        ['fn_run_rewind', 'a'],
      ],
    ])
    await p.show({ view: view([box('a', 'DONE', { outcome: 'YES' })], 'CANCELLED'), busy: false, act: act2 })
    expect(p.text()).toContain('APPROVED')
    expect(p.at.querySelectorAll('button')).toHaveLength(0)
  })
})

describe('the WhatsApp number', () => {
  const setup = { phone_id: '', account_id: '', verify_token: '', webhook: 'https://x/hook' } as unknown as WaSetup
  const onSaved = vi.fn()

  it('is tested with the keys before it is saved, and the keys are not kept on the screen', async () => {
    const answer = vi.fn(async () => ({ ok: false, json: async () => ({}) }) as object)
    vi.stubGlobal('fetch', answer)
    const p = await kept(partOf(NumberSetup, { ready: false, number: null, setup, onSaved }))
    await p.unfold()
    await p.fill('PHONE NUMBER ID', '12345')
    await p.fill('WHATSAPP BUSINESS ACCOUNT ID', '67890')
    expect(p.button('TEST AND SAVE')?.disabled).toBe(true)
    await p.fill('ACCESS TOKEN', 'made-up')
    await p.fill('APP SECRET', 'made-up-too')
    await p.fill('6-DIGIT PIN', '12a34')
    await p.press('TEST AND SAVE')
    expect(p.text()).toContain('Not saved')
    const checks = [
      { key: 'number', ok: true },
      { key: 'secret', ok: false, error: 'Wrong secret' },
    ]
    answer.mockResolvedValue({ ok: true, json: async () => ({ saved: false, checks }) })
    await p.press('TEST AND SAVE')
    expect(p.text()).toContain('Wrong secret')
    expect(onSaved).not.toHaveBeenCalled()
    answer.mockResolvedValue({ ok: true, json: async () => ({ saved: true, checks: [] }) })
    await p.press('TEST AND SAVE')
    expect(JSON.parse((answer.mock.calls.at(-1) as unknown as [string, { body: string }])[1].body).pin).toBe('1234')
    expect(p.text()).toContain('WhatsApp is on for the portal')
    expect([onSaved.mock.calls.length, (p.box('ACCESS TOKEN') as HTMLInputElement).value]).toEqual([1, ''])
    answer.mockRejectedValue(new Error('No connection'))
    await p.fill('ACCESS TOKEN', 'made-up')
    await p.fill('APP SECRET', 'made-up-too')
    await p.press('TEST AND SAVE')
    expect(p.text()).toContain('No connection')
  })

  it('that works already is folded; its keys may stay empty', async () => {
    const saved = { ...setup, phone_id: '12345', account_id: '67890', verify_token: 'abc' } as unknown as WaSetup
    const p = await kept(partOf(NumberSetup, { ready: true, number: '201001234567', setup: saved, onSaved }))
    await p.unfold()
    expect(p.text()).not.toContain('CALLBACK URL')
    await p.press('CHANGE')
    expect(p.text()).toContain('LEAVE EMPTY TO KEEP THE SAVED ONE')
    expect([...p.at.querySelectorAll('input')].some(i => i.value === 'https://x/hook')).toBe(true)
    expect(p.button('TEST AND SAVE')?.disabled).toBe(false)
  })
})

describe('a process template', () => {
  it('its head is changed, and CANCEL brings the saved words back', async () => {
    const calls = {
      setEditingTemplate: vi.fn(),
      setTName: vi.fn(),
      setTDesc: vi.fn(),
      setTab: vi.fn(),
      deleteTemplate: vi.fn(),
    }
    const m = (more: object) =>
      ({
        ...{
          template: { name: 'Import', description: null, is_default: false },
          phases: [{ steps: [1, 2] }],
          tab: 'FLOW',
        },
        ...{
          moduleCode: 'FIN',
          msg: null,
          editingTemplate: false,
          tName: 'Import',
          tDesc: '',
          formFor: null,
          ...calls,
          ...more,
        },
      }) as unknown as TplEditor
    const p = await kept(partOf(TplTop, { m: m({ msg: { ok: false, text: 'Not saved' } }) }))
    expect(p.at.querySelector('[role=alert]')?.textContent).toBe('Not saved')
    expect(p.text()).toContain('1 PHASES · 2 STEPS')
    await p.press('✏ EDIT')
    await p.press('PHASES & STEPS')
    expect([calls.setEditingTemplate.mock.calls, calls.setTab.mock.calls]).toEqual([[[true]], [['STEPS']]])
    await p.show({ m: m({ editingTemplate: true, tName: ' ' }) })
    expect(p.button('SAVE')?.disabled).toBe(true)
    await p.type('Import 2', '[placeholder="Template name"]')
    await p.type('New', '[placeholder^="Description"]')
    expect([calls.setTName.mock.calls, calls.setTDesc.mock.calls]).toEqual([[['Import 2']], [['New']]])
    await p.press('CANCEL')
    expect(calls.setTName).toHaveBeenLastCalledWith('Import')
    await p.press('DELETE TEMPLATE')
    const template = { name: 'Import', description: 'For all', is_default: true }
    await p.show({ m: m({ editingTemplate: true, template }) })
    expect(p.button('DELETE TEMPLATE')).toBeUndefined()
    await p.show({ m: m({ template, msg: { ok: true, text: 'Saved' } }) })
    expect(p.text()).toContain('DEFAULT')
  })

  it('takes the whole page where the browser has no full screen, until Escape', async () => {
    const s = await kept(screenOf(() => useFullScreen()))
    await s.does(h => h.toggleFs())
    expect([s.now.is.fs, s.now.is.fsPage]).toEqual([true, true])
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(s.now.is.fs).toBe(false)
    await s.does(h => h.toggleFs())
    await s.does(h => h.toggleFs())
    expect(s.now.is.fs).toBe(false)
    const el = document.createElement('div')
    const ask = vi.fn(async () => Promise.reject(new Error('refused')))
    s.now.is.rootRef.current = Object.assign(el, { requestFullscreen: ask })
    await s.does(h => h.toggleFs())
    expect(s.now.is.fsPage).toBe(true)
    const exit = vi.fn()
    Object.defineProperties(document, {
      fullscreenElement: { configurable: true, value: el },
      exitFullscreen: { configurable: true, value: exit },
    })
    await act(async () => void document.dispatchEvent(new Event('fullscreenchange')))
    await s.does(h => h.toggleFs())
    expect(exit).toHaveBeenCalled()
    Reflect.deleteProperty(document, 'fullscreenElement')
  })
})

describe('a pack of sizes', () => {
  const onSaved = vi.fn()
  const variants = [asRow({ code: 'TEE-RED-M' }), asRow({ code: 'TEE-RED-L' })]
  const open = (row: object) =>
    kept(
      partOf(PackDrawer, { row: asRow(row), variants, supabase: db(), tenant: 't1', flash, onClose: vi.fn(), onSaved }),
    )

  it('holds units of each variant', async () => {
    const p = await open({ parent: 'TEE' })
    await p.fill('PACK CODE', 'tee pp6')
    await p.fill('NAME', 'Pack of six')
    expect(p.button('SAVE')?.disabled).toBe(true)
    await p.type('4', 'input[type=number]')
    expect(p.text()).toContain('TOTAL 4')
    await p.press('SAVE')
    expect(server.calls.at(-1)?.value).toMatchObject({ p_is_new: true, p_pack: { name: 'Pack of six', parent: 'TEE' } })
    expect(JSON.stringify(server.calls.at(-1)?.value)).toContain('TEE-RED-M')
    expect(onSaved).toHaveBeenCalled()
  })

  it('is removed, or stays when that is refused', async () => {
    start({ 'rpc.fn_itemx_pack_remove': NO })
    const p = await open({ parent: 'TEE', code: 'TEE-PP2', name: 'Two', lines: [{ code: 'TEE-RED-L', qty: 2 }] })
    expect(p.text()).toContain('TOTAL 2')
    await p.press('REMOVE')
    expect([flash.mock.calls.at(-1), onSaved.mock.calls]).toEqual([['Not allowed', false], []])
  })
})

describe('the columns of a list of Master Data', () => {
  it('are named, typed, linked, moved and made the key', async () => {
    let table = {} as Draft
    const first = { code: 'OWN', cols: [{ id: 0, n: 'CODE', t: 'text', choices: '' }], keys: [] } as unknown as Draft
    function Field() {
      const [t, setT] = useState(first)
      table = t
      const m = { t, setT, isNew: false } as unknown as TableDesign
      return createElement(ColumnsField, { m, tables: [{ code: 'CUR' }, { code: 'OWN' }] as Tbl[] })
    }
    const p = await kept(partOf(Field, {}))
    await p.press('+ COLUMN')
    expect(table.cols).toHaveLength(2)
    const titled = (title: string, nth = 0) =>
      act(async () => p.at.querySelectorAll<HTMLElement>(`[title="${title}"]`)[nth].click())
    await p.type('my size', '[placeholder="COLUMN_NAME"]')
    expect(table.cols[0].n).toBe('MY_SIZE')
    const [type, link] = p.at.querySelectorAll('select')
    expect([...link.options].map(o => o.value)).toEqual(['', 'CUR'])
    type.id = 'type'
    link.id = 'link'
    await p.type('list', '#type')
    await p.type('S, M', '[placeholder^="Choices"]')
    await p.type('CUR', '#link')
    await titled('Required')
    expect(table.cols[0]).toMatchObject({ t: 'list', choices: 'S, M', ref: 'CUR', req: true })
    await act(async () => p.at.querySelector<HTMLElement>('input[type=checkbox]')?.click())
    expect(table.keys).toEqual([0])
    await titled('Move down')
    expect(table.cols[1].id).toBe(0)
    await titled('Move up', 1)
    await titled('Remove column', 1)
    expect(table.cols.map(c => c.id)).toEqual([0])
  })
})

describe('the browser tab of the website', () => {
  it('has a title and a small icon; a large file is refused', async () => {
    let c = { tab: { title: '', icon: '' } }
    const m = () => ({ c, set: (f: (x: typeof c) => typeof c) => (c = f(c)), flash }) as unknown as WebsiteModel
    const p = await kept(partOf(BrowserTab, { m: m() }))
    await p.type('North Port', 'input[type=text]')
    await give(p, null)
    await give(p, new File(['x'.repeat(101 * 1024)], 'big.png'))
    expect(flash.mock.calls[0][0]).toContain('100 KB or smaller')
    await give(p, new File(['x'], 'small.png', { type: 'image/png' }))
    expect(c.tab).toEqual({ title: 'North Port', icon: 'data:image/png;base64,eA==' })
    await p.show({ m: m() })
    await p.press('Use the ByK mark')
    expect(c.tab.icon).toBe('')
  })
})

describe('details of goods', () => {
  type Part = FunctionComponent<{ m: DetailsM }>
  let last: { it: Any; packs: Any[]; mf: Any | null; tr: Any | null }
  /** The part with its record kept as the page keeps it. */
  const open = async (part: Part, first: object = {}, w = true, item: object = {}) => {
    function Kept() {
      const [it, setIt] = useState(asRow({ einvoice_code: 'X1', ...first }))
      const [packs, setPacks] = useState<Any[]>([])
      const [mf, setMf] = useState<Any | null>(null)
      const [tr, setTr] = useState<Any | null>(null)
      last = { it, packs, mf, tr }
      const m = {
        ...{
          supabase: db(),
          tenant: 't1',
          w,
          i: asRow({ status: 'ACTIVE', is_sellable: true, ...item }),
          kind: '',
          it,
          packs,
          mf,
          tr,
        },
        ...{ setPacks, setMf, setTr, up: (x: object) => setIt(v => asRow({ ...v, ...x })) },
        upPack: (n: number, x: object) => setPacks(ps => ps.map((p, j) => (j === n ? asRow({ ...p, ...x }) : p))),
        ...{ taxOpts: [{ value: 'V14', label: 'V14' }], catOpts: [], ctyOpts: [], plOpts: [], rtOpts: [] },
        num: (label: string, o: Any | null, set: (f: (v: Any | null) => Any) => void, k: string) =>
          createElement('input', {
            ...{ key: k, 'aria-label': label, value: String(o?.[k] ?? '') },
            onChange: (e: { target: HTMLInputElement }) => {
              const { value } = e.target
              set(v => asRow({ ...v, [k]: value }))
            },
          }),
      }
      return createElement(part, { m: m as unknown as DetailsM })
    }
    const p = await kept(partOf(Kept, {}))
    await p.unfold()
    return p
  }

  it('what is not dangerous any more loses its number, class and group', async () => {
    const p = await open(DetailsBasics as Part, { dg_class: '' })
    expect((p.box('UN NUMBER') as HTMLInputElement).disabled).toBe(true)
    await p.press('DANGEROUS GOODS')
    await p.fill('UN NUMBER', 'UN 19934')
    await p.fill('PACKING GROUP', 'II')
    expect(last.it).toMatchObject({ is_hazardous: true, un_number: '1993', packing_group: 'II' })
    await p.press('DANGEROUS GOODS')
    expect(last.it).toMatchObject({ is_hazardous: false, un_number: '', packing_group: '' })
    await p.press('STACKABLE')
    await p.fill('MAX STACK', '5')
    await p.press('STACKABLE')
    expect(last.it).toMatchObject({ stackable: false, max_stack: '' })
    expect((p.box('WIDTH (M)') as HTMLInputElement).disabled).toBe(true)
  })

  it('codes are written in capitals, and a service has no size', async () => {
    const p = await open(DetailsBasics as Part)
    await p.fill('E-INVOICE CODE TYPE', 'EGS')
    await p.fill('E-INVOICE GOODS/SERVICE CODE', 'eg-1')
    await p.fill('EXPORT CONTROL CLASS', 'ear99')
    await p.fill('SALES TAX', 'V14')
    await p.fill('PURCHASE TAX', 'V14')
    for (const [field, value] of Object.entries({
      BRAND: 'North',
      'MANUFACTURER PART NO.': 'P1',
      'LENGTH (M)': '2',
      'HEIGHT (M)': '3',
    }))
      await p.fill(field, value)
    await p.press('DUAL-USE GOODS')
    await p.press('EXPORT LICENCE REQUIRED')
    expect(last.it).toMatchObject({
      ...{ einvoice_code_type: 'EGS', einvoice_code: 'EG-1', export_control_class: 'EAR99', tax_code: 'V14' },
      ...{ brand: 'North', length_m: '2', height_m: '3', is_dual_use: true, export_licence_required: true },
    })
    await p.fill('E-INVOICE CODE TYPE', '')
    expect(last.it.einvoice_code).toBe('')
    await p.press('THIS IS A SERVICE (NO STOCK)')
    expect(p.text()).not.toContain('DANGEROUS GOODS')
  })

  it('packs, manufacturing and stock levels are filled in where they are used', async () => {
    const p = await open(DetailsStock as Part, {}, true, { base_uom: 'KGM' })
    expect(p.text()).toContain('NOT USED FOR THIS GOODS/SERVICE')
    await p.press('+ ADD')
    expect(p.text()).toContain('QTY IN KGM')
    const boxes = [...p.at.querySelectorAll<HTMLInputElement>('tbody input')]
    const values = ['ctn 1', '12', '40 06', '1', '2', '3', '4', '', '', '9']
    for (const [i, box] of boxes.entries()) {
      box.id = `pack-${i}`
      if (box.type !== 'checkbox') await p.type(values[i], `#pack-${i}`)
    }
    expect(last.packs[0]).toMatchObject({
      pack_code: 'CTN1',
      qty_in_base: '12',
      barcode: '4006',
      gross_weight_kg: '4',
      max_stack: '9',
    })
    await act(async () => boxes[7].click())
    await act(async () => boxes[8].click())
    expect(last.packs[0]).toMatchObject({ is_purchase: true, stackable: false, max_stack: '' })
    await p.press('REMOVE')
    expect(last.packs).toEqual([])
    for (const use of [0, 0]) {
      const ticks = [...p.at.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].filter(t => !t.checked)
      await act(async () => ticks[use].click())
    }
    await p.type('30', '[aria-label="SHELF LIFE (DAYS)"]')
    await p.type('100', '[aria-label="REORDER POINT"]')
    await p.fill('DEFAULT BIN', 'A-1')
    expect([last.mf, last.tr]).toEqual([{ shelf_life_days: '30' }, { reorder_point: '100', default_bin: 'A-1' }])
  })
})

describe('files of goods', () => {
  const FILE = {
    id: 'f1',
    file_kind: 'PHOTO',
    file_name: 'yarn.png',
    storage_path: 't1/items/YARN/1',
    size_bytes: 2048,
  }
  const onChanged = vi.fn()
  const open = async (files: object[], can_write = true) => {
    const meta = asRow({ can_write, tenant_id: 't1' })
    const p = await kept(
      partOf(FilesSection, { d: asRow({ files }), meta, supabase: db(), tenant: 't1', flash, code: 'YARN', onChanged }),
    )
    await p.unfold()
    return p
  }
  const storage = () => server.calls.filter(c => c.on.startsWith('storage')).map(c => c.verb)

  it('the first photo becomes the main one; an unusual name is cleaned for its place', async () => {
    const p = await open([])
    await give(p, new File(['x'], 'صورة yarn.png', { type: 'image/png' }))
    const sent = server.last('rpc.fn_itemx_file_add', 'call') as { p_file: Record<string, unknown> }
    expect(sent.p_file).toMatchObject({ kind: 'PHOTO', file_name: 'صورة yarn.png', is_primary: true })
    expect(sent.p_file.storage_path).toMatch(/^t1\/items\/YARN\/\d+_[A-Za-z0-9._-]+$/)
    expect(flash).toHaveBeenCalledWith('File added')
  })

  it('that the list refuses is taken out of the storage again', async () => {
    start({ 'rpc.fn_itemx_file_add': NO })
    const p = await open([])
    await give(p, new File(['x'], 'a.pdf'))
    expect(storage()).toEqual(['upload', 'remove'])
    expect([flash.mock.calls, onChanged.mock.calls]).toEqual([[['Not allowed', false]], []])
    server.answers['storage.upload'] = { error: { message: 'Too large' } }
    await give(p, new File(['x'], 'a.pdf'))
    expect(flash).toHaveBeenLastCalledWith('Too large', false)
  })

  it('are opened by a short link, and removed after a question', async () => {
    const opened = vi.fn()
    const sure = vi.fn(() => false)
    vi.stubGlobal('open', opened)
    vi.stubGlobal('confirm', sure)
    start({ 'storage.createSignedUrl': { signedUrl: 'https://files/x' } })
    const p = await open([{ ...FILE, uploaded_at: '2026-12-01T00:00:00Z', uploaded_by: 'Mona' }])
    expect(p.text()).toContain('2 KB')
    const name = () => act(async () => p.at.querySelector<HTMLElement>('td [role=button]')?.click())
    await name()
    expect(opened).toHaveBeenCalledWith('https://files/x', '_blank')
    server.answers['storage.createSignedUrl'] = NO
    await name()
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    await p.press('REMOVE')
    expect(server.last('rpc.fn_itemx_file_remove', 'call')).toBeUndefined()
    sure.mockReturnValue(true)
    await p.press('REMOVE')
    expect([storage().at(-1), onChanged.mock.calls.length]).toEqual(['remove', 1])
    server.answers['rpc.fn_itemx_file_remove'] = NO
    await p.press('REMOVE')
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  })
})

describe('pictures of the document settings', () => {
  const onChange = vi.fn()
  const onError = vi.fn()

  it('are made small, and a file that is no picture is refused', async () => {
    let good = true
    vi.stubGlobal(
      'Image',
      class {
        width = 1800
        height = 900
        onload = () => {}
        onerror = () => {}
        set src(_: string) {
          setTimeout(() => (good ? this.onload() : this.onerror()))
        }
      },
    )
    const drawImage = vi.fn()
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as never)
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(t => `data:${t}`)
    const p = await kept(partOf(Pic, { label: 'LOGO', value: '', onChange, onError }))
    await give(p, null)
    await give(p, new File(['x'], 'a.png', { type: 'image/png' }))
    expect(drawImage.mock.calls[0].slice(3)).toEqual([900, 450])
    expect(onChange).toHaveBeenLastCalledWith('data:image/png')
    toDataURL.mockImplementation(t => `data:${t}`.padEnd(t === 'image/png' ? 500000 : 0))
    await give(p, new File(['x'], 'a.jpg', { type: 'image/jpeg' }))
    expect(onChange).toHaveBeenLastCalledWith('data:image/jpeg')
    context.mockReturnValue(null)
    await give(p, new File(['x'], 'a.png', { type: 'image/png' }))
    expect(onChange).toHaveBeenLastCalledWith('data:image/png;base64,eA==')
    await give(p, new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }))
    expect(onChange.mock.calls.at(-1)?.[0]).toMatch(/^data:image\/svg/)
    await give(p, new File(['x'], 'a.pdf', { type: 'application/pdf' }))
    await give(p, new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'a.png', { type: 'image/png' }))
    good = false
    await give(p, new File(['x'], 'a.png', { type: 'image/png' }))
    expect(onError.mock.calls.flat()).toEqual([
      ...['Use a PNG, JPG, WEBP, GIF or SVG picture', 'The picture is larger than 8 MB', 'This file cannot be read'],
    ])
    await p.show({ label: 'LOGO', value: 'data:x', onChange, onError })
    await p.press('REMOVE')
    expect(onChange).toHaveBeenLastCalledWith('')
  })

  it('a part of the design is hidden, or belongs to the default of the organization', async () => {
    const setOn = vi.fn()
    const p = await kept(partOf(Sec, { title: 'Stamp', children: 'boxes', on: false, locked: false, setOn }))
    expect(p.text()).not.toContain('boxes')
    await p.press('Show')
    expect(setOn).toHaveBeenCalledWith(true)
    await p.show({ title: 'Stamp', children: 'boxes', on: true, locked: true, setOn })
    expect(p.text()).toContain('uses the organization default')
  })
})
