// @vitest-environment jsdom
// The search of the whole portal, the AI boxes with little to go on, a box of a run, a commercial invoice, the switches of
// an organization and its module badges, and the folders of the inbox.
import { act, type FunctionComponent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: {} as object, me: null as object | null }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.db }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => now.me }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useSearchParams: () => null,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
import { POST as aiBox } from '@/app/api/flow/ai/route'
import { GET as search } from '@/app/api/search/route'
import { featureAllows, FeatureGate, useModuleBadgeSplit } from '@/features/company/components/Features'
import FeatureSettings from '@/features/company/components/FeatureSettings'
import InvoiceDrawer from '@/features/customs/components/InvoiceDrawer'
import { InspectDrawer, RunPicker } from '@/features/flows/components/FlowDebug'
import { useInboxFolders } from '@/features/messaging/components/useInboxFolders'

const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
let page: { leave: () => Promise<unknown> } | null
const start = (answers: Record<string, unknown> = {}) => {
  server = fakeDb(answers)
  now.db = server.db
}
const wait = (ms: number) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
/** A part drawn with only the values that it reads. */
const draw = async (Part: unknown, props: object = {}) => {
  const p = await partOf(Part as FunctionComponent<object>, props)
  page = p
  await p.unfold()
  return p
}
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click())
beforeEach(() => {
  page = null
  now.me = { isPlatformAdmin: true }
  start()
})
afterEach(async () => {
  await page?.leave()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the search of the portal', () => {
  const find = async (q: string) => {
    const r = await search(new Request(`https://x.example/api/search?q=${encodeURIComponent(q)}`))
    return {
      status: r.status,
      ...((await r.json()) as { hits?: { type: string; title: string; sub?: string; href: string }[] }),
    }
  }

  it('is for administrators, from two letters on', async () => {
    now.me = null
    expect((await find('nile')).status).toBe(401)
    now.me = { isPlatformAdmin: false }
    expect((await find('nile')).status).toBe(403)
    now.me = { isPlatformAdmin: true }
    expect(await find('n(')).toEqual({ status: 200, hits: [] })
    expect(server.calls).toHaveLength(0)
  })

  it('finds in every list, with the organization beside it', async () => {
    const order = { id: 'o', order_no: 'PO-1', tenant_id: 'c1', party_organization_id: null, order_date: '2026-01-01' }
    start({
      'rpc.fn_companies': [
        { id: 'c1', name: 'Nile', tax_id: '9', company_type: 'customer' },
        { id: null, name: null, is_platform: true },
      ],
      users: [
        { id: 'u1', full_name: 'Mona', portal_role: 'LM', tenant_id: 'c1', email: 'm@x.example', removed_at: 'yes' },
        { id: 'u2', full_name: null, portal_role: null, username: 'omar' },
      ],
      portal_invites: [{ id: 'i1', full_name: 'Sara', portal_role: 'ODD', organization_id: 'c1' }],
      shipments: [{ id: 's1', reference: null, status: 'OPEN', tenant_id: 'c1' }],
      mdx_tables: [{ id: 'T', code: 'PRT' }],
      mdx_rows: [
        {
          row_key: 'K1',
          tenant_id: 'c1',
          data: { PRT_NAME: 'Mill', LOC_NAME: 'Cairo', ITM_DESC: 'Yarn', HSC_CODE: 5205 },
        },
        { row_key: null, tenant_id: null, data: null },
      ],
      templates: [{ id: 't1', name: 'Import', description: null }],
      departments: [{ id: 'd1', name: 'Customs', organization_id: 'c1' }],
      email_threads: [{ id: 'e1', subject: null, from_address: null }],
      purchase_orders: [order],
      sales_orders: [{ ...order, order_no: 'SO-1' }],
    })
    const { hits = [] } = await find('nile, "x"')
    const of = (type: string) => hits.filter(h => h.type === type).map(h => [h.title, h.sub])
    expect(of('Organization')).toHaveLength(2)
    expect(of('Person')[0][1]).toMatch(/Nile · m@x.example · REMOVED$/)
    expect(of('Person').slice(1)).toEqual([
      ['', 'omar'],
      ['Sara', 'ODD · Nile · AWAITING LOGIN'],
    ])
    expect(of('Shipment')).toEqual([['Shipment', 'Nile · OPEN']])
    expect(of('External organization')).toEqual([
      ['Mill', 'K1 · Nile'],
      ['', ''],
    ])
    expect(of('Goods/service')[0]).toEqual(['Yarn', 'K1 · HS 5205'])
    expect(of('Email')).toEqual([['(no subject)', undefined]])
    expect(hits.find(h => h.title === 'SO-1')?.href).toBe('/orders/sales?q=SO-1')
  })

  it('does not say "nothing found" when a list could not be read', async () => {
    start({ users: NO })
    expect((await find('nile')).status).toBe(503)
    start({ users: NO, departments: [{ id: 'd1', name: 'Nile' }] })
    expect((await find('nile')).hits).toHaveLength(1)
  })
})

describe('AI boxes that get little', () => {
  const job = {
    api_key: 'k',
    model: 'claude-sonnet',
    tenant_id: 't',
    config: {},
    text: 'Text',
    instruction: 'Do',
    goal: 'Goal',
  }
  const ask = async (more: object, content?: object[]) => {
    vi.stubGlobal('fetch', async () => Response.json(content ? { content } : {}))
    start({ 'rpc.fn_flow_ai_job': { ...job, ...more } })
    const init = { method: 'POST', headers: { 'x-flow-secret': 's' }, body: '{"ship":"S","node":"N"}' }
    const r = await aiBox(new Request('https://x.example', init) as never)
    return { status: r.status, result: (server.last('rpc.fn_flow_ai_done', 'call') as { p_result: object })?.p_result }
  }

  it.each([
    ['AI_ROUTER', {}, { outcome: 'FALLBACK', note: 'Unsure (undefined); sent to the fallback path' }],
    ['AI_EXTRACT', { config: { fields: [{ key: 'ok', type: 'boolean' }] } }, { outcome: 'FALLBACK' }],
    ['AI_WRITE', {}, { outcome: 'FALLBACK', note: '0 characters written' }],
    [
      'AI_GUARD',
      { config: { checks: { made_up: false, tone: false, personal: true, custom: 'No prices' } } },
      { outcome: 'NO', note: 'Blocked: ' },
    ],
    ['AI_AGENT', {}, { outcome: 'FALLBACK', note: 'The AI stopped without finishing' }],
    ['AI_AGENT', { api_key: '' }, { outcome: 'FALLBACK', error: 'No AI service key is saved' }],
  ])('%s %j', async (kind, more, wanted) => {
    expect((await ask({ kind, ...more })).result).toMatchObject(wanted)
  })

  it('an agent names its tools once, and takes up what was used before', async () => {
    const tools = [
      { type: 'webhook', url: 'https://x.example' },
      { type: 'notify' },
      { type: 'notify' },
      { type: 'knowledge' },
      { type: 'odd' },
    ]
    const content = [{ type: 'tool_use', id: '1', name: 'finish', input: {} }]
    const a = await ask(
      { kind: 'AI_AGENT', config: { tools }, state: { usage: {}, steps: [{ note: 'before' }] } },
      content,
    )
    expect(a.result).toMatchObject({
      outcome: 'FALLBACK',
      note: 'Unsure (0); sent to the fallback path',
      output: { answer: '' },
    })
    expect(a.result).toMatchObject({ ai: { steps: [{ note: 'before' }, { note: 'finished' }] } })
  })
})

describe('a box of a run', () => {
  const run = {
    id: 'r1',
    reference: 'IM-1',
    is_test: true,
    flow_status: 'COMPLETED',
    flow_version: 0,
    created_at: '2026-01-01',
    done: 1,
    total: 2,
  }
  const base = { run, runNodeId: 'n1', fields: [], title: 'Box', canPin: true, onClose: vi.fn(), onChanged: vi.fn() }

  it('shows how the AI worked, what was kept and what happened', async () => {
    start({
      workflow_run_events: [
        { kind: 'STEP_DONE', detail: { error: 'Late' }, at: '2026-01-01T00:00:00Z' },
        { kind: 'X', detail: { outcome: 'YES' }, at: '2026-01-01' },
        { kind: 'Y', detail: { a: 1 }, at: '2026-01-01' },
      ],
    })
    const steps = [
      { thought: 'Think', tool: 'lookup', input: { a: 1 }, result: { b: 2 }, note: 'Fine' },
      { tool: 'bare' },
    ]
    const row = {
      ...{
        status: 'FAILED',
        outcome: 'NO',
        entered_at: '2026-01-01T00:00:00Z',
        done_at: '2026-01-01T00:01:00Z',
        attempts: 3,
        last_error: 'Timeout',
      },
      data: { ai: { model: 'claude', cost_usd: 0.01, steps }, last_response: { ok: true }, input: { q: 1 } },
    }
    const node = { id: 'n1', kind: 'AI_AGENT', config: { pin: { outcome: 'YES', data: { a: 1 } } } }
    const p = await draw(InspectDrawer, { ...base, node, row })
    const text = p.text()
    for (const words of [
      '3 TRIES',
      'PINNED',
      'Last error: Timeout',
      'HOW THE AI WORKED · CLAUDE · ABOUT $0.0100',
      'Think',
      '→ lookup {"a":1}',
      '← {"b":2}',
      'Fine',
      '→ bare',
      'PINNED OUTPUT',
      'LAST ANSWER FROM THE OUTSIDE TOOL',
    ])
      expect(text).toContain(words)
    await p.press('UNPIN')
    expect(server.last('rpc.fn_flow_pin', 'call')).toEqual({ p_node: 'n1', p_data: null, p_outcome: null })
    await p.show({ ...base, node: { ...node, config: {} }, row: { ...row, status: 'ODD', data: { ai: {} } } })
    expect(p.text()).toMatch(/ODD.*HOW THE AI WORKED.*No steps recorded/)
    await p.leave()
    const none = await draw(InspectDrawer, {
      ...base,
      node: { ...node, config: {} },
      runNodeId: undefined,
      run: { ...run, flow_status: 'RUNNING' },
    })
    expect(none.text()).toMatch(/NOT REACHED.*The run has not reached this box yet\./)
  })

  it('an output without dry-run marks is kept', async () => {
    start({ 'rpc.fn_flow_pin': NO })
    const node = { id: 'n1', kind: 'WEBHOOK', config: {} }
    const row = { status: 'DONE', outcome: 'YES', attempts: 1, data: { output: { dry_run: true, pinned: true, a: 1 } } }
    const p = await draw(InspectDrawer, { ...base, node, row })
    await p.press('PIN THIS OUTPUT')
    expect(server.last('rpc.fn_flow_pin', 'call')).toEqual({ p_node: 'n1', p_data: { a: 1 }, p_outcome: 'YES' })
    expect(p.text()).toContain('Not allowed')
    await p.show({ ...base, node: { ...node, kind: 'TASK' }, row })
    await p.press('PIN THIS OUTPUT')
    expect(server.last('rpc.fn_flow_pin', 'call')).toMatchObject({ p_data: null })
  })

  it('runs to pick from, each with how it ended', async () => {
    const runs = ['COMPLETED', 'FAILED', 'RUNNING', 'ODD'].map((s, i) => ({
      ...run,
      id: `r${i}`,
      flow_status: s,
      flow_version: i,
      is_test: false,
    }))
    start({ 'rpc.fn_flow_runs': runs })
    const onPick = vi.fn()
    const p = await draw(RunPicker, { templateId: 'w', current: 'r1', onPick, onClose: vi.fn(), canClear: true })
    expect(p.text()).toMatch(/COMPLETED · 1\/2 BOXES · DRAFT.*FAILED · 1\/2 BOXES · v1/)
    expect(p.button('CLEAR TESTS')).toBeUndefined()
    await click(p.at.querySelectorAll('button:not([aria-label])')[1])
    expect(onPick).toHaveBeenCalledWith(runs[1])
  })
})

describe('a commercial invoice', () => {
  it('its other side is the seller of a purchase and the buyer of a sale', async () => {
    type Inv = Record<string, unknown> & { lines: Record<string, unknown>[] }
    let inv: Inv | null = {
      direction: 'PURCHASE',
      seller_org_uid: 'o1',
      other_name: 'Mill',
      lines: [{ quantity: '2', unit_price: '3' }, { line_value: 10 }, {}],
    }
    const setRecord = (f: (d: Inv | null) => Inv | null) => void (inv = f(inv))
    const calls = { show: vi.fn(), saveInvoice: vi.fn() }
    const props = (busy = false) => ({
      m: {
        invoice: { record: inv, setRecord, busy, show: calls.show },
        supabase: server.db,
        shipOpts: [{ value: 's1', label: 'IM-1' }],
        hs: { find: vi.fn() },
        saveInvoice: calls.saveInvoice,
      },
    })
    const p = await draw(InvoiceDrawer, props())
    expect(p.text()).toMatch(/SELLER.*TOTAL {2}16/)
    const fill = async (field: string, value: string) => {
      await p.fill(field, value)
      await p.show(props())
    }
    await fill('TYPE', 'SALE')
    expect(inv).toMatchObject({ direction: 'SALE', buyer_org_uid: 'o1', seller_org_uid: null, other_name: 'Mill' })
    expect(p.text()).toContain('BUYER')
    await fill('TYPE', 'PURCHASE')
    for (const [field, value] of [
      ['INVOICE NO', 'A1'],
      ['INVOICE DATE', '2026-01-01'],
      ['CURRENCY', 'usd'],
      ['INCOTERM', 'FOB'],
      ['SHIPMENT', 's1'],
      ['REMARK', 'Ok'],
    ])
      await fill(field, value)
    expect(inv).toMatchObject({
      seller_org_uid: 'o1',
      invoice_no: 'A1',
      currency: 'USD',
      incoterm: 'FOB',
      shipment_id: 's1',
      remark: 'Ok',
    })
    await fill('SELLER', 'Mi')
    expect(inv).toMatchObject({ seller_org_uid: null, other_name: 'Mill' })
    const cells = () => [...p.at.querySelectorAll('tbody tr')[2].querySelectorAll('input')]
    for (let i = 0; i < cells().length; i++) {
      cells()[i].id = `cell${i}`
      await p.type('12', `#cell${i}`)
      await p.show(props())
    }
    expect(Object.keys((inv as unknown as Inv).lines[2]).sort()).toEqual([
      ...[
        'description',
        'gross_kg',
        'hs_code',
        'item_code',
        'line_value',
        'net_kg',
        'origin_country',
        'quantity',
        'unit_price',
        'uom',
      ],
    ])
    await click(p.at.querySelectorAll('tbody tr')[0].querySelector('button'))
    await p.show(props())
    await p.press('+ ADD LINE')
    expect((inv as unknown as Inv).lines).toHaveLength(3)
    await p.press('SAVE')
    await p.press('CANCEL')
    expect([calls.saveInvoice.mock.calls.length, calls.show.mock.calls]).toEqual([1, [[null]]])
    await p.show(props(true))
    expect(p.button('SAVING…')?.disabled).toBe(true)
    inv = null
    await p.show(props())
    expect(p.text()).not.toContain('REMARK')
  })
})

describe('what an organization has switched on', () => {
  const feat = (code: string, saved: boolean, parent: string | null = null) => ({ code, parent, saved, on: saved })

  it.each([
    ['/document-settings', 'DOC'],
    ['/inbox/personal/x', 'MAIL_P'],
    ['/inbox/shared?a=1', 'MAIL_S'],
    ['/wecom', 'MAIL_C'],
  ])('%s follows %s', (href, code) => {
    expect([featureAllows(href, { [code]: false }), featureAllows(href, {})]).toEqual([false, true])
    expect(featureAllows('', { [code]: false })).toBe(true)
  })

  it('a page that is off says so', async () => {
    start({ 'rpc.fn_features_get': { features: [feat('DOC', false), feat('ODD', false)] } })
    const p = await draw(FeatureGate, { code: 'DOC', children: 'The page' })
    expect(p.text()).toContain('DOCUMENT SETTINGS: OFF')
    await p.show({ code: 'ODD', children: 'The page' })
    expect(p.text()).toContain('ODD: OFF')
    await p.show({ code: 'MAIL', children: 'The page' })
    expect(p.text()).toBe('The page')
  })

  it('the switches: mail first, then its channels', async () => {
    const features = [feat('DOC', true), feat('MAIL', true), feat('MAIL_P', false, 'MAIL')]
    start({
      'rpc.fn_features_get': { features, can_edit: true },
      'rpc.fn_feature_save': { features: [feat('MAIL', false), feat('MAIL_P', true, 'MAIL')] },
    })
    const p = await draw(FeatureSettings, { channels: { email: 'mailboxes', whatsapp: 'phone' } })
    expect(p.text()).toMatch(/COMMUNICATION SETTINGS.*OPEN DOCUMENT SETTINGS/)
    const flip = (name: string) => click(p.at.querySelector(`[aria-label="${name}"]`))
    await flip('Personal mailbox')
    expect(server.last('rpc.fn_feature_save', 'call')).toEqual({ p_code: 'MAIL_P', p_on: true })
    expect(p.text()).not.toContain('OPEN')
    server.answers['rpc.fn_feature_save'] = NO
    await flip('COMMUNICATION')
    expect(p.text()).toContain('Not allowed')
    await p.leave()
    start({ 'rpc.fn_features_get': NO })
    const none = await draw(FeatureSettings, { channels: { email: 'mailboxes', whatsapp: 'phone' } })
    server.answers['rpc.fn_features_get'] = { can_edit: false }
    await click(none.at.querySelector('button'))
    expect(none.text()).toContain('mailboxes')
    expect(none.at.querySelector('[role=switch]')).toBeNull()
  })

  it('module badges get a title for each group, and the switched-on modules in the colours beside them', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const badges = ['FOU', 'FIN', 'LOU', 'LIN']
      .map(c => `<b style="background-color: rgba(0,0,0,.1)">${c}</b>`)
      .join('')
    document.body.innerHTML = `<div id="menu" style="display:flex">${badges}</div><div class="byk-set2"><div id="set">${badges.replaceAll('.1)', '1)')}</div></div><div>no</div>`
    const mods = [
      { code: 'CST', name: 'Customs', enabled: true },
      { code: 'ODD', name: 'Odd', enabled: true },
      { code: 'LCM', name: 'Cost', enabled: false },
      { code: 'EDF', name: 'Support', enabled: true },
    ]
    start({ 'rpc.fn_modules_get': { modules: mods } })
    const s = await screenOf(() => useModuleBadgeSplit())
    await act(async () => vi.dynamicImportSettled()) // the drawing is fetched apart
    const at = (id: string) => document.getElementById(id) as HTMLElement
    expect(at('menu').textContent).toBe('LOGISTICS MODULESLOGFOUFINLOULINCUSTOMS MODULESCSTODDFINANCE MODULESFNCEDF')
    expect(at('set').style.justifyContent).toBe('flex-end')
    server.answers['rpc.fn_modules_get'] = { modules: [{ ...mods[0], enabled: false }] }
    await act(async () => void window.dispatchEvent(new Event('byk-modules-changed')))
    expect(at('menu').textContent).toBe('LOGISTICS MODULESLOGFOUFINLOULINCUSTOMS MODULES—')
    await s.leave()
    server.answers['rpc.fn_modules_get'] = NO
    const again = await screenOf(() => useModuleBadgeSplit())
    await act(async () => vi.dynamicImportSettled()) // the drawing is fetched apart
    await act(async () => void document.body.append('x', 'y'))
    await wait(300)
    await again.leave()
    delete (window as { __bykModsOn?: unknown }).__bykModsOn
  })
})

describe('the folders of the inbox', () => {
  const boxes = [
    { id: 'b1', kind: 'personal', email_address: 'me@x.example' },
    { id: 'b2', kind: 'shared', function_name: 'Docs', email_address: 'd@x.example' },
  ]
  const folders = [
    { id: 'f1', name: 'Claims', user_mailbox_id: 'b1' },
    { id: 'f2', name: 'Docs', mailbox_id: 'b2' },
  ]
  const threads = [
    { id: 't1', user_mailbox_id: 'b1', folder_id: null },
    { id: 't2', user_mailbox_id: 'b1', folder_id: 'f1' },
  ]
  const hook = async (folder = 'inbox', scope = 'all') => {
    const calls = { toast: vi.fn(), setFolder: vi.fn(), setOpen: vi.fn(), load: vi.fn(), setThreads: vi.fn() }
    const list = { threads, setThreads: calls.setThreads, load: calls.load }
    const props = { supabase: server.db, boxes, scope, folder, list, ...calls } as unknown as Parameters<
      typeof useInboxFolders
    >[0]
    const s = await screenOf(() => useInboxFolders(props))
    page = s
    return { ...s, calls }
  }
  const api = (answer: object | Error) => {
    const ask = vi.fn(async (_: string, _init: { body: string }) => {
      if (answer instanceof Error) throw answer
      return Response.json(answer)
    })
    vi.stubGlobal('fetch', ask)
    return ask
  }

  it('are made, renamed and deleted; a refused name stays to be corrected', async () => {
    start({ email_folders: folders })
    const ask = api({ ok: true, id: 'f9' })
    const s = await hook('f1', 'personal')
    expect(s.now.is.visibleFolders.map(f => f.id)).toEqual(['f1'])
    await s.does(h => h.createFolder())
    await s.does(h => h.renameFolder())
    await s.does(h => h.setNewFolder({ name: ' ', box: 'p:b1' }))
    await s.does(h => h.createFolder())
    await s.does(h => h.setEditing({ id: 'f1', name: '' }))
    await s.does(h => h.renameFolder())
    expect(ask).not.toHaveBeenCalled()
    await s.does(h => h.setNewFolder({ name: 'New', box: 's:b2' }))
    await s.does(h => h.createFolder())
    expect(JSON.parse(ask.mock.calls[0][1].body)).toEqual({
      action: 'create',
      kind: 'shared',
      mailbox_id: 'b2',
      name: 'New',
    })
    expect(s.calls.setFolder).toHaveBeenCalledWith('f9')
    await s.does(h => h.deleteFolder('f1'))
    expect(s.calls.setFolder).toHaveBeenLastCalledWith('inbox')
    expect(s.calls.toast).toHaveBeenLastCalledWith('Folder deleted. Its emails are back in the Inbox')
    api({ ok: false })
    await s.does(h => h.setNewFolder({ name: 'New', box: 'p:b1' }))
    await s.does(h => h.createFolder())
    await s.does(h => h.setEditing({ id: 'f1', name: 'Same' }))
    await s.does(h => h.renameFolder())
    await s.does(h => h.deleteFolder('f2'))
    expect([s.now.is.newFolder?.name, s.now.is.editing?.name]).toEqual(['New', 'Same'])
    expect(s.calls.toast).toHaveBeenLastCalledWith('Something went wrong', 'error')
    api({ ok: true, warning: 'Kept at the provider' })
    await s.does(h => h.deleteFolder('f2'))
    expect(s.calls.toast).toHaveBeenLastCalledWith('Kept at the provider', 'error')
  })

  it('take an e-mail of their own mailbox only', async () => {
    start({ email_folders: folders })
    const ask = api({ ok: true })
    const s = await hook('sent', 'b2')
    expect(s.now.is.visibleFolders.map(f => f.id)).toEqual(['f2'])
    await s.does(h => h.moveThread('none', 'f1'))
    await s.does(h => h.moveThread('t2', 'f1'))
    await s.does(h => h.moveThread('t1', 'f2'))
    expect([ask.mock.calls.length, s.calls.toast.mock.calls[0][0]]).toEqual([
      0,
      expect.stringContaining('That folder belongs to'),
    ])
    await s.does(h => h.moveThread('t1', 'f1'))
    expect(s.calls.setThreads.mock.calls[0][0](threads)[0].folder_id).toBe('f1')
    const open = s.calls.setOpen.mock.calls[0][0]
    expect([open({ id: 't1' }), open({ id: 't2' }), open(null)]).toEqual([
      { id: 't1', folder_id: 'f1' },
      { id: 't2' },
      null,
    ])
    expect(s.calls.toast).toHaveBeenLastCalledWith('Moved to Claims')
    await s.leave()
    const other = await hook('f1')
    await other.does(h => h.moveThread('t2', null))
    expect(other.calls.setThreads.mock.calls[0][0](threads)).toEqual([threads[0]])
    expect(other.calls.setOpen.mock.calls[0][0]({ id: 't2' })).toBeNull()
    expect(other.calls.toast).toHaveBeenLastCalledWith('Moved to Inbox')
    api(new Error('offline'))
    await other.does(h => h.moveThread('t2', null))
    expect(other.calls.toast).toHaveBeenLastCalledWith('offline', 'error')
  })

  it('an e-mail is dragged onto one; folders that cannot be read are told', async () => {
    start({ email_folders: folders })
    const ask = api({ ok: true })
    const s = await hook()
    const drag = (types: string[], id = 't2') =>
      ({ preventDefault: vi.fn(), dataTransfer: { types, dropEffect: '', getData: () => id } }) as never
    await s.does(h => h.dropProps(null).onDragOver(drag(['Files'])))
    expect(s.now.is.dropOn).toBeNull()
    await s.does(h => h.dropProps(null).onDragOver(drag(['text/x-byk-thread'])))
    expect(s.now.is.dropOn).toBe('inbox')
    await s.does(h => h.dropProps('f1').onDragLeave())
    expect(s.now.is.dropOn).toBe('inbox')
    await s.does(h => h.dropProps(null).onDragLeave())
    await s.does(h => h.dropProps(null).onDrop(drag([], '')))
    await s.does(h => h.dropProps(null).onDrop(drag([])))
    expect([s.now.is.dropOn, ask.mock.calls.length, s.now.is.boxLabel('?')]).toEqual([null, 1, ''])
    await s.leave()
    server.answers.email_folders = NO
    const none = await hook()
    expect(none.calls.toast).toHaveBeenCalledWith('Not allowed', 'error')
  })
})
