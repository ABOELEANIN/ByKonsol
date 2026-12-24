// @vitest-environment jsdom
// Tables and forms that only show what they are given: the department portal, arrows of a workflow, data of the providers,
// customs, roles of an organization, acting for somebody, e-mails of a shipment. And the hands the session guard knows.
import { act, type FunctionComponent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('@/infra/session/loginNote', () => ({ leaveLoginNote: vi.fn() }))
vi.mock('@/infra/i18n/client', () => ({ useT: () => (s: string) => s }))
vi.mock('next/navigation', () => ({ usePathname: () => '/' }))
import SessionGuard from '@/features/access/components/SessionGuard'
import { PartyList } from '@/features/access/components/act-as/PartyList'
import { DataTab } from '@/features/admin/components/integrations/DataTab'
import { DeclarationList, InvoiceList } from '@/features/customs/components/CustomsLists'
import {
  allocTable,
  contentTable,
  linesTable,
  NoAnswer,
  rulesTable,
} from '@/features/customs/components/custody/custody-tables'
import { DeclarationHead } from '@/features/customs/components/declaration/DeclarationHead'
import type { Dec } from '@/features/customs/lib/customs'
import type { Row } from '@/features/customs/lib/custody'
import { ArrowLabel, ArrowLines } from '@/features/flows/components/canvas/Arrows'
import { ShipCustoms } from '@/features/my-map/components/ship/ShipCustoms'
import { PartnerRoles } from '@/features/partners/components/PartnerRoles'
import { EmailRowView } from '@/features/shipments/components/emails/EmailRowView'
import { PortalTabs, QueueBreakdown, QueueFigures } from '@/features/work/components/QueueParts'
import { ALL } from '@/features/work/lib/queue'
import { C } from '@/shared/ui/kit'

let page: { leave: () => Promise<unknown> } | null
/** A part drawn with only the values that it reads. */
const draw = async (Part: unknown, props: object) => {
  const p = await partOf(Part as FunctionComponent<object>, props)
  page = p
  await p.unfold()
  return p
}
const rowsIn = (p: { at: Element }) => [...p.at.querySelectorAll('tbody tr')].map(r => r.textContent)
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click())
beforeEach(() => {
  page = null
})
afterEach(async () => {
  await page?.leave()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the portal of a department', () => {
  const row = (department_id: string, due_at: string | null, status = 'PENDING') => ({ department_id, due_at, status })
  const s = { open: 3, inProgress: 0, overdue: 1, dueSoon: 2, done30: 4, shipments: 2 }

  it('has a tab for each department and one for all, with what is late', async () => {
    const pick = vi.fn()
    const rows = [row('d1', '2020-01-01'), row('d1', null), row('d2', null, 'COMPLETED')]
    const depts = [
      { id: 'd1', name: 'Customs' },
      { id: 'd2', name: 'Stock' },
    ]
    const p = await draw(PortalTabs, { m: { loading: false, depts, rows, tab: 'd1', pick } })
    const tabs = [...p.at.querySelectorAll('button')]
    expect(tabs.map(b => b.textContent)).toEqual(['ALL MY DEPARTMENTS21 LATE', 'CUSTOMS21 LATE', 'STOCK0'])
    expect(tabs.map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
    for (const tab of tabs) await click(tab)
    expect(pick.mock.calls.flat().slice(1)).toEqual(['d1', 'd2'])
    await p.show({ m: { loading: false, depts: [depts[0]], rows, tab: 'd1', pick } })
    expect(p.at.querySelectorAll('button')).toHaveLength(1)
    await p.show({ m: { loading: true, depts, rows, tab: 'd1', pick } })
    expect(p.text()).toBe('')
    await p.leave()
    const figures = await draw(QueueFigures, { m: { loading: false, figures: s } })
    expect(figures.text()).toContain('OVERDUE1')
    await figures.show({ m: { loading: true, figures: s } })
    expect(figures.text()).toContain('OVERDUE…')
  })

  it('a department is opened from the table of all, a process is not', async () => {
    const pick = vi.fn()
    const breakdown = [
      { id: 'd1', name: 'Customs', s },
      { id: 'd2', name: 'Stock', s: { ...s, overdue: 0, dueSoon: 0 } },
    ]
    const p = await draw(QueueBreakdown, { m: { loading: false, breakdown, tab: ALL, pick } })
    await click(p.at.querySelector('tbody tr'))
    expect(pick.mock.calls).toEqual([['d1']])
    await p.show({ m: { loading: false, breakdown, tab: 'd1', pick } })
    expect(p.text()).toContain('PROCESS')
    await click(p.at.querySelector('tbody tr'))
    expect(pick).toHaveBeenCalledTimes(1)
    await p.show({ m: { loading: false, breakdown: [], tab: 'd1', pick } })
    expect(p.text()).toBe('')
  })
})

describe('the arrows of a workflow', () => {
  const box = (id: string, kind = 'TASK', pos_y = 0) => ({ id, kind, pos_x: 0, pos_y, config: {} })
  const arrow = (id: string, config: object | null, more: object = {}) => ({
    ...{
      e: { id, from_node: 'a', to_node: 'b', branch: null, config, ...more },
      a: box('a'),
      b: box('b', 'TASK', 200),
    },
    redirected: false,
  })
  const canvas = (more: object) => ({
    accent: '#123',
    drawn: [],
    replay: null,
    rmap: { fired: {} },
    nodeById: box,
    ...more,
  })
  const lines = (p: { at: Element }) =>
    [...p.at.querySelectorAll('svg > path')].map(l => [l.getAttribute('stroke'), l.getAttribute('stroke-dasharray')])

  it('are dashed where the way is not certain, and coloured by what they stand for', async () => {
    const drawn = [
      arrow('plain', null),
      arrow('else', { is_else: true }),
      arrow('fallback', { fallback: true }),
      { ...arrow('folded', {}), redirected: true },
      arrow('no', {}, { branch: 'NO' }),
    ]
    const p = await draw(ArrowLines, {
      m: canvas({ drawn, linking: { id: 'x', branch: 'YES' }, linkTo: { x: 5, y: 5 } }),
    })
    expect(lines(p)).toEqual([
      ...[
        ['#123', null],
        [C.muted, '5 4'],
        [C.amber, '5 4'],
        [C.muted, '5 4'],
        [C.red, null],
        ['#123', '4 4'],
      ],
    ])
    const fired = { plain: true, else: false }
    await p.show({ m: canvas({ drawn, replay: { id: 'r' }, rmap: { fired } }) })
    expect(lines(p).slice(0, 3)).toEqual([
      [C.green, null],
      [C.muted, '5 4'],
      [C.muted, null],
    ])
  })

  it('open their settings, and take a new box in their middle', async () => {
    const setEdgeEdit = vi.fn()
    const setAdding = vi.fn()
    const m = { ...canvas({}), allFields: [], ro: false, setEdgeEdit, setAdding }
    const p = await draw(ArrowLabel, { arrow: arrow('plain', null), m })
    await p.press('⋯')
    await p.press('+')
    expect(setEdgeEdit.mock.calls[0][0].id).toBe('plain')
    expect(setAdding.mock.calls[0][0]).toMatchObject({
      kind: 'TASK',
      slot: { after: 'a', before: 'b', branch: null, x: 0 },
    })
    await p.show({ arrow: arrow('fallback', { fallback: true }), m: { ...m, ro: true } })
    expect(p.text()).toBe('FALLBACK')
  })
})

describe('the data of the providers', () => {
  it('is searched by words, area and time, each kind in its own columns', async () => {
    const calls = { setKind: vi.fn(), setDq: vi.fn(), setBox: vi.fn(), setSince: vi.fn(), loadData: vi.fn() }
    const m = (kind: string, rows: object[] = [], dataLoading = false) => ({
      m: { kind, rows, dataLoading, dq: '', box: '', since: '', ...calls },
    })
    const flight = {
      id: 'f1',
      callsign: 'MSR1',
      latitude: 30.12345,
      on_ground: false,
      position_at: '2026-12-01T10:00:00Z',
    }
    const p = await draw(DataTab, m('AVIATION', [flight, { record_key: 'k', callsign: 'MSR2' }]))
    expect(rowsIn(p)[0]).toMatch(/^MSR130\.12false/)
    await p.type('MSR', '[aria-label="Search"]')
    await act(async () => {
      const box = p.at.querySelector('[aria-label="Search"]')
      for (const key of ['a', 'Enter']) box?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    })
    await p.type('1,2,3,4', '[aria-label="Area"]')
    await p.type('2026-12-01T10:00', '[aria-label="Updated since"]')
    await p.press('SEARCH')
    for (const kind of ['AVIATION WEATHER', 'AIRCRAFT & FLIGHTS', 'VESSELS', 'AIRPORTS']) await p.press(kind)
    expect(calls.setKind.mock.calls.flat()).toEqual(['WEATHER', 'AVIATION', 'MARITIME', 'AIRPORT'])
    expect([calls.setDq, calls.setBox, calls.setSince].map(f => f.mock.calls[0][0])).toEqual([
      ...['MSR', '1,2,3,4', '2026-12-01T10:00'],
    ])
    expect(calls.loadData).toHaveBeenCalledTimes(2)
    await p.show(m('WEATHER', [{ station_icao: 'HECA', report_type: 'METAR', raw_text: 'HECA 0110' }]))
    expect([p.at.querySelector('[aria-label="Area"]'), rowsIn(p)[0]]).toEqual([null, 'HECAMETARHECA 0110'])
    await p.show(m('AIRPORT', [{ ident: 'HECA', name: 'Cairo' }]))
    expect(p.at.querySelector('[aria-label="Updated since"]')).toBeNull()
    await p.show(m('MARITIME'))
    expect(p.text()).toContain('NO RECORDS YET')
    await p.show(m('MARITIME', [], true))
    expect(p.text()).toContain('LOADING')
  })
})

describe('customs', () => {
  it('lists declarations with the number of their kind, and invoices with their shipment', async () => {
    const onOpen = vi.fn()
    const dec = {
      currency: 'EGP',
      customs_value: 1000,
      duty: 50,
      taxes_total: 190,
      status: 'DRAFT',
      acid_no: 'A9',
      ucr_no: 'U7',
    }
    const rows = [
      {
        ...dec,
        id: '1',
        decl_type: 'ECD',
        regime: 'EXPORT',
        channel: 'GREEN',
        declaration_no: '77',
        shipment_ref: 'IM-1',
      },
      { ...dec, id: '2', decl_type: null, direction: 'EXPORT', regime: 'ODD' },
      { ...dec, id: '3', decl_type: null, direction: 'IMPORT', regime: 'QIZ', acid_no: null },
    ]
    const p = await draw(DeclarationList, { rows, onOpen })
    expect(rowsIn(p).map(r => r?.slice(0, 8))).toEqual(['ECD77U7I', 'ECD—A9OD', 'ICD—QIZD'])
    await click(p.at.querySelectorAll('tbody tr')[1])
    await p.show({ rows: [], onOpen })
    expect(p.text()).toContain('NO DECLARATIONS YET')
    await p.leave()
    const invoice = {
      id: 'i1',
      invoice_no: 'S-1',
      direction: 'SALE',
      other_name: 'Buyer',
      shipment_id: 's1',
      lines: 2,
      value: 5,
    }
    const bought = { id: 'i2', invoice_no: 'P-1', direction: 'PURCHASE', lines: 0, currency: 'USD' }
    const shipOpts = [{ value: 's1', label: 'IM-1' }]
    const list = await draw(InvoiceList, { rows: [invoice, bought], shipOpts, onOpen })
    expect(rowsIn(list)[0]).toContain('SALES INVOICEBuyerIM-12')
    expect(rowsIn(list)[1]).toContain('PURCHASE INVOICE')
    await click(list.at.querySelector('tbody tr'))
    expect(onOpen.mock.calls).toEqual([['2'], ['i1']])
    await list.show({ rows: [], shipOpts, onOpen })
    expect(list.text()).toContain('NO COMMERCIAL INVOICES YET')
  })

  it('a declaration keeps only digits in its ACID, and capitals in its codes', async () => {
    let dec = { decl_type: 'ICD', lines: [] } as unknown as Dec
    const find = vi.fn()
    const m = {
      home: { acid: [{ id: 'a', acid_no: '123', shipment_ref: null }] },
      shipOpts: [{ value: 's1', label: 'IM-1' }],
      ports: { find, options: [{ value: 'EGALY', label: 'Alexandria' }] },
    }
    const props = () => ({ m, dec, change: (to: (d: Dec) => Dec) => void (dec = to(dec)) })
    const p = await draw(DeclarationHead, props())
    const fields = {
      ...{ 'ACID NO': '12-34 x5', 'DECLARATION NO': '77', REGIME: 'QIZ', STATUS: 'LODGED', SHIPMENT: 's1' },
      ...{ 'CUSTOMS OFFICE': 'egaly Alexandria', CURRENCY: 'egp', 'EXCHANGE RATE': '50', CHANNEL: 'GREEN' },
      ...{ LODGED: '2026-12-01', RELEASED: '2026-12-02', REMARK: 'none' },
    }
    for (const [heading, value] of Object.entries(fields)) await p.fill(heading, value)
    expect(dec).toMatchObject({
      ...{ acid_no: '12345', acid_id: null, declaration_no: '77', regime: 'QIZ', status: 'LODGED', shipment_id: 's1' },
      ...{ customs_office: 'EGALY', currency: 'EGP', fx_rate: '50', channel: 'GREEN', remark: 'none' },
      ...{ lodged_at: '2026-12-01', released_at: '2026-12-02' },
    })
    expect(find).toHaveBeenCalledWith('egaly Alexandria')
    await p.fill('TYPE', 'ECD')
    await p.show(props())
    await p.fill('UCR NO', 'ab1')
    expect(dec).toMatchObject({ decl_type: 'ECD', ucr_no: 'AB1' })
    await p.show({ ...props(), dec: { decl_type: 'ICD', lines: [] }, m: { ...m, home: null } })
    expect(p.at.querySelectorAll('#byk-cst-acid option')).toHaveLength(0)
  })

  it('goods under custody: limits, shares, losses and the lots they came from', async () => {
    const row = (r: object) => r as Row
    const rules = [
      row({
        rule_set: '*',
        rule_code: 'MADE_IN_REGIME',
        provisional: true,
        threshold: 10,
        measure: 'MIN_PCT',
        actual_pct: 12,
        passed: true,
      }),
      row({
        rule_set: 'QIZ',
        rule_code: 'IL',
        group_code: 'G',
        threshold: 5,
        measure: 'MAX_PCT',
        actual_pct: 9,
        passed: false,
      }),
      row({ rule_set: 'QIZ', rule_code: 'X', threshold: null, actual_pct: null }),
    ]
    const p = await draw(() => rulesTable(rules), {})
    expect(rowsIn(p)).toEqual([
      ...['ALLMADE IN REGIME PROVISIONALAT LEAST 10%12%PASSED', 'QIZILGAT MOST 5%9%FAILED', 'QIZXFAILED'],
    ])
    await p.leave()
    const shares = await draw(
      () => contentTable([row({ group_code: 'EG', value: 5, pct: 50 }), row({ group_code: 'IL', pct: null })]),
      {},
    )
    expect(rowsIn(shares)).toEqual(['EG550%', 'IL'])
    await shares.leave()
    const losses = [
      { loss_class: 'EVAPORATE', loss_pct: 1, qty: 2 },
      { loss_class: 'ODD', loss_pct: 3, qty: 4 },
    ]
    const lines = [
      row({
        line_no: 1,
        depth: 2,
        item_code: 'YARN',
        line_role: 'INPUT',
        leaf: false,
        losses,
        treatment: { CONSUMED: 5, ODD: 1 },
      }),
      row({ line_no: 2, item_code: 'WASTE', line_role: 'SCRAP', treatment: null }),
    ]
    const kept = await draw(() => linesTable(lines, true), {})
    expect(rowsIn(kept)[0]).toMatch(
      /^1· 2YARN.*INPUT SUB-ASSEMBLY.*EVAPORATION LOSS 1% = 2 · ODD 3% = 4.*CONSUMED 5ODD 1$/,
    )
    await kept.leave()
    const lots = await draw(
      () => allocTable([row({ line_no: 1, item_code: 'YARN', lot_no: 'L1', qty: 3, customs_regime: 'QIZ' })]),
      {},
    )
    expect(rowsIn(lots)[0]).toContain('L13QIZ')
    await lots.leave()
    expect((await draw(() => allocTable([]), {})).text()).toContain('No lot under customs custody')
    const again = vi.fn()
    const none = await draw(NoAnswer, { why: 'No connection', again })
    await none.press('TRY AGAIN')
    expect(again).toHaveBeenCalled()
  })

  it('of a ship on My MAP: what is on hold, and which papers are missing', async () => {
    const cx = {
      ...{
        hold: true,
        step: 1,
        steps: ['ACID', 'ODD', 'RELEASED'],
        duty_rate: 5,
        duty: 50,
        vat: 140,
        total: 190,
        currency: 'EGP',
      },
      docs: [
        { code: 'CI', state: 'OK' },
        { code: 'ZZ', state: 'MISSING' },
        { code: 'PL', state: 'ODD' },
      ],
    }
    const p = await draw(ShipCustoms, { s: { cx, acid: 'A1', customs: 'EGALY', direction: 'IMPORT' } })
    expect(p.text()).toMatch(/Customs hold.*A1.*Commercial invoiceReceivedZZMissingPacking listPending.*Not paid yet/)
    await p.show({ s: { cx: { ...cx, hold: false }, direction: 'EXPORT' } })
    expect(p.text()).not.toMatch(/Customs hold|DUTIES/)
    await p.show({ s: { cx: null } })
    expect(p.text()).toContain('No customs data')
  })
})

describe('the roles of an organization', () => {
  it('are added, ended today, and shown with their terms', async () => {
    const server = fakeDb({ 'org_role.insert': [{ id: 'n' }] })
    const run = vi.fn(async (work: () => unknown) => {
      await work()
      return true
    })
    const role = { is_active: true, valid_from: '2026-01-01', valid_to: null, terms: [], details: null }
    const roles = [
      {
        ...role,
        id: 'r1',
        role_type: 'VENDOR',
        terms: [{ payment_terms: 'NET30' }],
        details: { PRT_CODE: 'x', GROUP: 'A', NOTE: '' },
      },
      { ...role, id: 'r2', role_type: 'CUSTOMER', valid_to: '2026-02-01' },
      { ...role, id: 'r3', role_type: 'ODD', valid_to: '2999-02-01' },
    ]
    const d = { roles, relationship: { id: 'rel', tenant_id: 't1' }, can_edit: true }
    const roleTypes = ['VENDOR', 'CUSTOMER', 'ODD', 'LSP'].map(code => ({ code }))
    const m = (more: object = {}) => ({
      m: {
        d: { ...d, ...more },
        busy: false,
        run,
        supabase: server.db,
        roleTypes,
        roleLabel: (c: string) => c.toLowerCase(),
      },
    })
    const p = await draw(PartnerRoles, m())
    expect([...p.at.querySelectorAll('option')].map(o => o.value)).toEqual(['', 'CUSTOMER', 'LSP'])
    expect(p.text()).toMatch(/NET30.*GROUPA/)
    expect(p.text()).not.toContain('PRT_CODE')
    await p.press('End role')
    expect(server.calls.at(-1)?.value).toMatchObject({ p_role: 'r1' })
    await p.type('LSP', 'select')
    await p.press('Add')
    expect(server.calls.at(-1)?.value).toMatchObject({ relationship_id: 'rel', tenant_id: 't1', role_type: 'LSP' })
    expect(p.button('Add')).toBeUndefined()
    run.mockResolvedValue(false)
    await p.type('LSP', 'select')
    await p.press('Add')
    expect(p.button('Add')).toBeDefined()
    await p.show(m({ roles: [], can_edit: false }))
    expect([p.text().includes('—'), p.at.querySelector('select')]).toEqual([true, null])
  })
})

describe('acting for an external organization', () => {
  it('offers what the person may do, and marks the current one', async () => {
    const start = vi.fn()
    const startExternal = vi.fn()
    const rows = [
      { organization_id: 'o1', prt_code: 'V1', name: 'North', country: 'EG' },
      { organization_id: 'o2', prt_code: 'V2', name: null, country: null },
      { organization_id: '', prt_code: 'V3', name: 'No link', country: null },
    ]
    const props = (st: object, picker: object, parties: object = { rows }) => ({
      st: { active: true, organization_id: 'o1', party_type: 'VND', customer_id: 'c1', ...st },
      picker: { plat: false, customer: 'c1', type: 'VND', parties, ...picker },
      acting: { busy: false, start, startExternal },
    })
    const p = await draw(PartyList, props({ manager_customer_id: 'c1' }, {}))
    expect(p.text()).toMatch(/^NorthV1 · EGCURRENTV2ACT ASAS EXTERNAL ADMIN$/)
    await p.press('ACT AS')
    await p.press('AS EXTERNAL ADMIN')
    expect([start.mock.calls, startExternal.mock.calls]).toEqual([[['o2']], [['o2']]])
    await p.show(props({}, { plat: true, customer: 'c2' }))
    expect(p.text()).not.toContain('CURRENT')
    await p.show(props({ ext_ok: false }, {}))
    expect(p.text()).not.toContain('EXTERNAL ADMIN')
    const again = vi.fn()
    for (const [parties, picker, words] of [
      [{ rows: [] }, {}, 'No vendors found.'],
      [{ rows: [] }, { type: 'ODD' }, 'No external organizations found.'],
      [{ rows: null }, {}, 'Loading…'],
      [{ rows: null }, { plat: true, customer: '' }, ''],
      [{ rows: null, why: 'Not allowed', again }, {}, 'Not allowed'],
    ] as const) {
      await p.show(props({}, picker, parties))
      expect(p.text()).toContain(words)
    }
  })
})

describe('an e-mail of a shipment', () => {
  const thread = {
    subject: null,
    from_address: 'a@b.c',
    last_message_at: null,
    message_count: 3,
    user_mailbox_id: 'm',
    is_read: false,
  }
  const open = (row: object, busy = '') => {
    const m = { busy, intervene: vi.fn(), unlink: vi.fn() }
    return draw(EmailRowView, { row: { id: 't1', thread, ...row }, m }).then(p => ({ ...p, m }))
  }

  it('that the AI gave up is taken over by a person', async () => {
    const agent = { id: 'g1', status: 'escalated', escalation_reason: 'Two prices' }
    const p = await open({ agent, link: { id: 'l1', via_link_id: 'x', linked_by_agent_id: 'g' } })
    expect(p.text()).toMatch(
      /\(no subject\) \(3\).*personal mailbox · linked automatically.*Two prices.*NEEDS A PERSON/,
    )
    await p.press('Intervene')
    await p.press('Unlink')
    expect([p.m.intervene.mock.calls[0][0], p.m.unlink.mock.calls[0][0].id]).toEqual([agent, 'l1'])
  })

  it('that the AI linked stays linked', async () => {
    const p = await open({ agent: { id: 'g1', status: 'odd' }, link: { id: 'l1', linked_by_agent_id: 'g' } }, 'g1')
    expect(p.text()).toMatch(/linked by AI.*ODD…Open$/)
    await p.leave()
    const read = { ...thread, subject: 'Offer', is_read: true, message_count: 1, user_mailbox_id: null }
    expect((await open({ thread: read })).text()).toMatch(/^Offera@b\.c.*Open$/)
  })
})

describe('the hands at a session', () => {
  /** The guard with its listeners in the hand of the test: a script cannot make an event the browser trusts. */
  const watched = async () => {
    const heard: Record<string, ((e: object) => void)[]> = {}
    vi.spyOn(window, 'addEventListener').mockImplementation((type, fn) => {
      ;(heard[type] ||= []).push(fn as never)
    })
    const server = fakeDb({ 'rpc.fn_session_touch': { ok: true }, 'rpc.fn_session_policy': { bot_check: true } })
    now.db = { ...server.db, auth: { signOut: vi.fn() } }
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    page = await screenOf(() => SessionGuard())
    const flags = () => server.calls.filter(c => c.on === 'rpc.fn_session_flag_bot').map(c => c.value)
    return {
      flags,
      does: (type: string, e: object) => act(async () => heard[type].forEach(f => f({ isTrusted: true, ...e }))),
    }
  }

  it('move before they press; a cursor that jumps three times is told', async () => {
    const { does, flags } = await watched()
    const mouse = (x: number) => ({ pointerType: 'mouse', clientX: x, clientY: 0 })
    await does('pointerdown', { ...mouse(5), pointerType: 'touch' })
    await does('pointerdown', mouse(5))
    await does('pointermove', mouse(10))
    await does('pointerdown', mouse(11))
    await does('pointerdown', mouse(90))
    await does('pointermove', { ...mouse(90), isTrusted: false })
    await does('pointerdown', mouse(90))
    expect(flags()).toEqual([])
    await does('pointerdown', mouse(50))
    expect(flags()).toEqual([{ p_signal: 'mouse jumps onto targets without moving' }])
  })

  it('may use a password manager: what follows a real key is not a script', async () => {
    const { does, flags } = await watched()
    const field = document.createElement('input')
    await does('keydown', {})
    for (const type of ['click', 'input', 'click', 'input']) await does(type, { isTrusted: false, target: field })
    vi.advanceTimersByTime(2000)
    await does('click', { isTrusted: false, target: null })
    await does('click', { isTrusted: false, target: field }) // not on the page
    await does('input', { isTrusted: false, target: document.body })
    await does('input', { target: field })
    expect(flags()).toEqual([])
  })

  it.each([
    [{ webdriver: true }, 'webdriver'],
    [{ userAgent: '', userAgentData: { mobile: true } }, undefined],
    [{ userAgent: 'Macintosh', maxTouchPoints: 5 }, undefined],
  ])('of %o', async (navigator, signal) => {
    vi.stubGlobal('navigator', navigator)
    const { flags } = await watched()
    expect(flags()).toEqual(signal ? [{ p_signal: signal }] : [])
  })

  it('are looked for also when a tool left its name in the page', async () => {
    vi.stubGlobal('callPhantom', () => {})
    vi.stubGlobal('navigator', { userAgent: 'x' })
    expect((await watched()).flags()).toEqual([{ p_signal: 'automation object: callPhantom' }])
  })
})
