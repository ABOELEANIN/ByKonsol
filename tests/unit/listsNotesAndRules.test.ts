// @vitest-environment jsdom
// Lists, small windows and the pieces of the workflow drawings: shipments, slides of a document, organizations, measures of
// ENGINEERING HEALTH, icons, a new external organization, facts of a ship, rows of a list, the setup of goods, rules and
// data of a workflow, sticky notes, new boxes and arrows, a run, e-mails to link, kinds of goods, notes of an order file.
import { act, createElement, useState, type FunctionComponent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
import { HealthTable } from '@/features/admin/components/health/HealthTable'
import { CompanyList } from '@/features/company/components/CompanyList'
import { DocsPresentation } from '@/features/documents/components/DocsPresentation'
import { AddDrawer, EdgeDrawer } from '@/features/flows/components/FlowDrawers'
import { FlowStickies } from '@/features/flows/components/FlowStickies'
import { ago, Chips, Rules, VarInput, type Rule } from '@/features/flows/components/flowShared'
import ItemSetupClient from '@/features/items/components/ItemSetupClient'
import { TypeDrawer, TypesTable } from '@/features/items/components/RecipeTypes'
import { RowsTable } from '@/features/master-data/components/tables/RowsTable'
import { ShipFacts } from '@/features/my-map/components/ship/ShipFacts'
import { PreviewNotes } from '@/features/orders/components/upload/PreviewNotes'
import { AddPartner } from '@/features/partners/components/list/AddPartner'
import { IconCard } from '@/features/platform/components/icons/IconCard'
import { LinkEmail } from '@/features/shipments/components/emails/LinkEmail'
import { SharedTable, ShipmentTable } from '@/features/shipments/components/list/ShipmentTables'
import { RunButtons, RunFacts } from '@/features/shipments/components/run/RunHeader'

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
const key = (el: Element | null, name: string) =>
  act(async () => void el?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))
const over = (el: Element | null) =>
  act(async () => {
    for (const type of ['mouseover', 'mouseout']) el?.dispatchEvent(new MouseEvent(type, { bubbles: true }))
  })
const sent = (name: string) => server.calls.filter(c => c.on === `rpc.${name}`).map(c => c.value)
beforeEach(() => {
  vi.clearAllMocks()
  page = null
  start()
})
afterEach(async () => {
  await page?.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the list of shipments', () => {
  const at = '2026-01-02T00:00:00Z'

  it('names a shipment without a reference by its id, and tells "none" from "no answer"', async () => {
    const shipments = [
      {
        id: 'abcdefghij',
        reference: null,
        module_code: 'FIN',
        status: 'ON_HOLD',
        counterparty_name: 'Mill',
        due_at: at,
        created_at: at,
      },
      {
        id: 's2',
        reference: 'IM-2',
        module_code: null,
        status: null,
        counterparty_name: null,
        due_at: null,
        created_at: at,
      },
    ]
    const p = await draw(ShipmentTable, { shipments })
    expect([...p.at.querySelectorAll('tbody tr')].map(r => r.children[0].textContent)).toEqual(['ABCDEFGH', 'IM-2'])
    expect(p.at.querySelector('a')?.getAttribute('href')).toBe('/shipments/abcdefghij')
    await p.show({ shipments: [] })
    expect(p.text()).toContain('NO SHIPMENTS FOUND')
    await p.show({ shipments: null })
    expect(p.at.querySelector('[role=alert]')?.textContent).toContain('Something went wrong')
  })

  it('shows what others shared, and whether our own steps run', async () => {
    const row = {
      shipment_id: 's1',
      reference: 'IM-1',
      owner_name: 'North',
      role: 'broker',
      status: 'COMPLETED',
      created_at: at,
    }
    const p = await draw(SharedTable, {
      shipments: [
        { ...row, my_run: 'r1' },
        { ...row, shipment_id: 's2', my_run: null },
      ],
    })
    expect(p.text()).toMatch(/BROKERCOMPLETEDOPEN OUR STEPS.*NOT STARTED/)
  })
})

describe('a document as slides', () => {
  const sec = (id: string, level: number, heading: string, body: string | undefined) => ({ id, level, heading, body })
  const full = {
    ...{ title: 'Guide', group_title: 'Help', kind: 'text', style: '', meta: null },
    sections: [sec('a', 1, 'Introduction', '<b>Hi</b><script>x</script>'), sec('b', 3, 'Deep', '')],
  }

  it('a cover comes first; the size follows the window', async () => {
    let told = () => {}
    const stopped = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(f: () => void) {
          told = f
        }
        observe() {}
        disconnect = stopped
      },
    )
    const setActual = vi.fn()
    const m = { actual: false, setActual, canPublish: true, busy: false, publish: vi.fn() }
    const p = await draw(DocsPresentation, { m, full })
    expect(p.text()).toMatch(/16:9 · 3 slides.*1 \/ 3.*Guide.*Introduction.*2 \/ 3.*Hi/)
    expect(p.at.querySelector('script')).toBeNull()
    Object.defineProperty(p.at.querySelector('.byk-viewer'), 'clientWidth', { value: 674 })
    await act(async () => told())
    expect(p.at.querySelector<HTMLElement>('.byk-frame')?.style.width).toBe('640px')
    await click(p.at.querySelector('input[type=checkbox]'))
    expect(setActual).toHaveBeenCalledWith(true)
    const slides = { ...full, kind: 'slides', meta: { fonts: ['https://f'] } }
    await p.show({ m: { ...m, actual: true }, full: slides })
    expect(p.text()).toMatch(/2 slides.*1 \/ 2/)
    expect(stopped).toHaveBeenCalled()
    await p.show({ m: { ...m, canPublish: false }, full: slides })
    expect(p.at.querySelectorAll('.byk-pslide')).toHaveLength(2)
  })
})

describe('organizations', () => {
  it('show their people and manager, and are found by type', async () => {
    const calls = { setSelected: vi.fn(), setSearch: vi.fn(), setFilter: vi.fn(), load: vi.fn() }
    const types: Record<string, string | null> = { o1: 'stakeholder', d1: null }
    const shown = ['c1', 'c2', 'c3', 'o1', 'd1'].map(id => ({
      id,
      name: id,
      tax_id: '9',
      country_code: 'EG',
      company_type: id in types ? types[id] : 'customer',
    }))
    const managers: Record<string, object> = { c1: { name: 'Mona' }, c2: { name: 'Omar', pending: true } }
    const m = {
      ...{ search: '', filter: 'all', asked: true, why: '', shown, selected: 'c1', usersOf: () => 2, deptsOf: () => 3 },
      ...{ lmOf: (id: string) => managers[id] ?? null, found: { why: '', again: vi.fn() }, ...calls },
    }
    const p = await draw(CompanyList, { m })
    expect(p.text()).toMatch(
      /c12 USERS · 3 DEPTS · LM: Mona.*Omar \(no login yet\).*LM: NONE.*o12 USERS · 3 DEPTSGENERAL DIRECTORY9d1EG/,
    )
    await click(p.at.querySelectorAll('button[aria-pressed]')[3])
    await p.type('x', 'input')
    for (const b of [...p.at.querySelectorAll('button:not([aria-pressed])')].slice(0, 3)) await click(b)
    expect(calls.setSelected).toHaveBeenCalledWith('o1')
    expect(calls.setFilter.mock.calls.flat()).toEqual(['all', 'customer', 'stakeholder'])
    await p.show({ m: { ...m, shown: [], why: 'No connection' } })
    expect(p.text()).toMatch(/No connection.*NO ORGANIZATIONS/)
    await p.show({ m: { ...m, shown: [], asked: false, why: '' } })
    expect(p.text()).not.toContain('NO ORGANIZATIONS')
  })

  it('a new one is linked when its tax ID is known already', async () => {
    start({
      'rpc.fn_org_lookup_by_identifier': [{ org_id: 'o1', name: 'Yarn Mill', is_tenant: false }],
      'rpc.fn_pv2_save_partner': 'p1',
    })
    const flash = vi.fn()
    const onDone = vi.fn()
    const roleTypes = [{ code: 'VND' }, { code: 'GOV', portal_only: true }]
    const props = {
      tenant: 't1',
      canEdit: true,
      roleTypes,
      roleLabel: (r: string) => r,
      flash,
      onClose: vi.fn(),
      onDone,
    }
    const p = await draw(AddPartner, props)
    await p.fill('Local legal name', 'مصنع')
    await p.fill('Tax ID', '123456789')
    await wait(450)
    expect(p.text()).toContain('Found on MyLogistics: Yarn Mill')
    expect(p.text()).not.toContain('Local legal name')
    await p.press('GOV · Portal Team only')
    await p.fill('External organization code', 'V9')
    await p.fill('Alias', 'mill')
    await p.press('Save')
    expect(sent('fn_pv2_save_partner')[0]).toMatchObject({
      p: {
        name: 'Yarn Mill',
        tax: '123456789',
        org_type: null,
        partner_code: 'V9',
        alias: 'mill',
        roles: ['VND', 'GOV'],
      },
    })
    expect([flash.mock.calls, onDone.mock.calls]).toEqual([[['Saved']], [['p1']]])
    await p.leave()
    start({ 'rpc.fn_org_lookup_by_identifier': NO, 'rpc.fn_pv2_save_partner': NO })
    const asked = await draw(AddPartner, { ...props, canEdit: false })
    await asked.fill('Country', 'sa')
    await asked.fill('Tax ID', '987654321')
    await asked.fill('Legal name', 'New')
    await wait(450)
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    await asked.press('Request external organization')
    expect(flash).toHaveBeenCalledTimes(3)
  })
})

describe('measures and icons', () => {
  it('a measure says its target, trend and what to do', async () => {
    const row = {
      name: 'Speed',
      unit: '%',
      best: 'high',
      previous: 80,
      previous_on: '2026-01-01',
      source: 'Tests',
      step: 'Write tests',
    }
    const rows = [
      { ...row, key: 'a', value: 85, target: 90, trend: [70, 80], state: 'LOW', measured_at: '2026-02-01T00:00:00Z' },
      {
        ...row,
        key: 'b',
        value: 3,
        target: 5,
        unit: '',
        best: 'low',
        state: 'ON TARGET',
        previous_on: null,
        measured_at: null,
      },
      { ...row, key: 'c', value: null, target: null, state: 'NOT MEASURED', step: null, previous: null },
      { ...row, key: 'd', value: 100, target: 100, state: 'INFORMATION' },
    ]
    const p = await draw(HealthTable, { title: 'Tests', rows })
    const cells = [...p.at.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent))
    expect(cells[0]).toEqual([
      'Speed',
      '85%',
      '≥ 90%',
      '80% (2026-01-01)',
      '',
      'LOW',
      '2026-02-01',
      'Tests',
      'Write tests',
    ])
    expect(cells[1].slice(2)).toEqual(['≤ 5', '80', '—', 'ON TARGET', '—', 'Tests', '—'])
    expect(cells[2].slice(1, 3)).toEqual(['NOT MEASURED', '—'])
    expect(cells[3][2]).toBe('100%')
  })

  it('an icon says where it stands, and the own picture can go again', async () => {
    const calls = { onUpload: vi.fn(), onRemove: vi.fn() }
    const uses = [{ place: 'Menu', label: 'Orders' }, { place: 'Menu', label: 'Goods' }, { place: 'Map' }]
    const p = await draw(IconCard, { icon: { name: 'odd-icon', uses, needed: true }, busy: false, ...calls })
    expect(p.text()).toContain('Menu: Orders, GoodsMap')
    await p.press('UPLOAD')
    await p.show({
      icon: { name: 'odd-icon', uses, needed: true },
      own: { note: 'Drawn by us' },
      busy: false,
      ...calls,
    })
    expect(p.text()).toMatch(/Drawn by us.*REPLACE.*YOUR PICTURE/)
    await p.press('REMOVE MY PICTURE')
    expect([calls.onUpload, calls.onRemove].map(f => f.mock.calls.length)).toEqual([1, 1])
  })
})

describe('the facts of a ship', () => {
  it('leave out what nobody entered', async () => {
    const onCarrier = vi.fn()
    const s = {
      ...{
        reference: 'IM-1',
        company: 'North',
        module: 'FIN',
        direction: 'IMPORT',
        mode: 'SEA',
        carrier_name: 'Blue',
        carrier_key: 'v1',
      },
      ...{
        packages: 5,
        gross_kg: 1200,
        cbm: 3.25,
        value: 900,
        currency: 'USD',
        bl_awb: 'BL9',
        containers: ['C1', 'C2'],
      },
    }
    const p = await draw(ShipFacts, { s, isAdmin: true, onCarrier })
    for (const words of ['North', '1,200 kg', '3.3 m³', '900 USD', 'B/LBL9', 'C1, C2'])
      expect(p.text()).toContain(words)
    await click(p.at.querySelector('button'))
    expect(onCarrier).toHaveBeenCalledWith('v1')
    const bare = { reference: 'IM-2', direction: 'EXPORT', mode: 'AIR', containers: [], value: 5, bl_awb: 'A1' }
    await p.show({ s: bare, isAdmin: false, onCarrier })
    expect(p.text()).toContain('AWBA1')
    expect(p.text()).not.toMatch(/Organization|Gross weight|Containers/)
  })
})

describe('the rows of a list', () => {
  it('are opened with a copy of their values', async () => {
    const open = vi.fn()
    const cols = [
      { n: 'CODE', t: 'text' },
      { n: 'RATE', t: 'number', cx: true, label: 'Rate' },
      { n: 'X', cx: true },
      { n: 'PIC', t: 'image' },
      { n: 'REF', ref: 'CUR' },
    ]
    const row = {
      tenant_id: 't1',
      row_key: 'A',
      data: { CODE: 'A', RATE: 0, PIC: '/flags/32/eg.png' },
      assigned_tenants: ['x'],
      assigned_departments: [],
    }
    const m = { perOrganization: true, companyName: () => 'North', form: { open } }
    const p = await draw(RowsTable, { m, sel: { cols, key_cols: ['CODE'] }, rows: [row] })
    expect([...p.at.querySelectorAll('th')].map(h => h.textContent)).toEqual([
      'ORGANIZATION',
      'CODE',
      'RATE',
      'X',
      'PIC',
      'REF',
    ])
    expect(p.at.querySelector('tbody')?.textContent).toBe('NorthA0')
    await over(p.at.querySelector('tbody tr'))
    await click(p.at.querySelector('tbody tr'))
    expect(open.mock.calls[0][0]).toMatchObject({ row, tenant: 't1', at: ['x'], ad: [] })
    expect(open.mock.calls[0][0].data).not.toBe(row.data)
    await p.show({ m: { ...m, perOrganization: false }, sel: { cols, key_cols: [] }, rows: [] })
    expect(p.text()).not.toContain('ORGANIZATION')
  })
})

describe('the setup of goods', () => {
  it('waits for an organization, and opens the tab of the address', async () => {
    start({ 'rpc.fn_itemx_meta': { companies: [{ tenant_id: 't1', name: 'North' }] } })
    const p = await draw(ItemSetupClient, { isPlatformAdmin: true, initialTab: 'odd' })
    expect(p.text()).toContain('PICK AN ORGANIZATION')
    server.answers['rpc.fn_itemx_meta'] = {
      organization_uid: 'EG-1',
      organization_name: 'North',
      companies: [{ tenant_id: 't1', name: 'North' }],
    }
    await p.type('t1', 'select')
    expect(p.text()).not.toContain('PICK AN ORGANIZATION')
    expect(sent('fn_itemx_meta').at(-1)).toEqual({ p_tenant: 't1' })
    for (const tab of [
      'CATEGORIES',
      'SALES PRICES',
      'STOCK',
      'SIZES & COLOURS',
      'ROUTINGS',
      'TAX & ACCOUNTS',
      'GOODS/SERVICE DETAILS',
    ])
      await p.press(tab)
    await p.leave()
    start({ 'rpc.fn_itemx_meta': NO })
    const none = await draw(ItemSetupClient, { isPlatformAdmin: false, initialTab: 'stock' })
    expect(none.text()).toMatch(/Not allowed.*LOADING/)
  })

  it('a kind of goods is added in capitals; one in use cannot be removed', async () => {
    const meta = {
      can_write: true,
      kinds: ['SEMI', 'RAW'],
      types: [
        { code: 'YARN', name: 'Yarn', name_ar: 'غزل', kind: 'RAW', items: 1200, is_stocked: true },
        { code: 'ODD', name: 'Odd', kind: 'ODD' },
      ],
    }
    const onOpen = vi.fn()
    const list = await draw(TypesTable, { meta, onOpen })
    expect(list.at.querySelector('tbody')?.textContent).toMatch(/YARNYarnغزلRAW1,200YesODDOddODD.*No/)
    await over(list.at.querySelector('tbody tr'))
    await click(list.at.querySelector('tbody tr'))
    expect(onOpen.mock.calls[0][0].code).toBe('YARN')
    await list.leave()
    const flash = vi.fn()
    const onSaved = vi.fn()
    const props = (row: object, more: object = {}) => ({
      row,
      meta: { ...meta, ...more },
      supabase: server.db,
      flash,
      tenant: 't1',
      onClose: vi.fn(),
      onSaved,
    })
    const p = await draw(TypeDrawer, props({}))
    await p.fill('TYPE CODE', 'sub-asm')
    await p.fill('NAME', 'Sub')
    await p.fill('KIND', 'RAW')
    await p.fill('CODE PREFIX', 'asm-')
    await click(p.at.querySelector('input[type=checkbox]'))
    await p.press('SAVE')
    expect(sent('fn_item_type_save')[0]).toMatchObject({
      p_is_new: true,
      p_type: { code: 'SUBASM', kind: 'RAW', prefix: 'ASM-', is_stocked: false },
    })
    expect([flash.mock.calls[0][0], onSaved.mock.calls.length]).toEqual(['Goods/service type added', 1])
    await p.leave()
    const used = await draw(TypeDrawer, props({ code: 'YARN', name: 'Yarn', items: 5 }))
    expect(used.button('REMOVE')).toBeUndefined()
    await used.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('Goods/service type saved')
    await used.leave()
    vi.stubGlobal('confirm', () => true)
    const free = await draw(TypeDrawer, props({ code: 'ODD', name: 'Odd', items: 0 }))
    await free.press('REMOVE')
    expect(sent('fn_item_type_remove')).toEqual([{ p_tenant: 't1', p_code: 'ODD' }])
    await free.leave()
    const read = await draw(TypeDrawer, props({ code: 'ODD', name: 'Odd', kind: 'RAW' }, { can_write: false }))
    expect((read.box('KIND') as HTMLInputElement).disabled).toBe(true)
  })
})

describe('the rules of a workflow', () => {
  const steps = [
    { id: 's1', name: 'Book' },
    { id: 's2', name: 'No form' },
  ]
  const fields = [
    { step_id: 's1', field_key: 'amount', label: 'Amount', field_type: 'NUMBER' },
    { step_id: 's1', field_key: 'file', label: 'File', field_type: 'ATTACHMENT' },
    { step_id: 'vars', field_key: 'x', label: 'Result', field_type: 'TEXT' },
  ]

  it('are added, filled in and removed', async () => {
    let rules: Rule[] = []
    const setMatch = vi.fn()
    const props = (more: object = {}) => ({
      rules,
      setRules: (r: Rule[]) => void (rules = r),
      match: 'ANY',
      setMatch,
      steps,
      fields,
      yesText: 'WHEN',
      ...more,
    })
    const p = await draw(Rules, props())
    await p.press('+ ADD RULE')
    await p.press('+ ADD RULE')
    await p.show(props({ rules: [...rules, { ...rules[0], op: 'empty' }] }))
    expect(p.text()).toMatch(/IFREMOVE.*ORREMOVE/)
    await p.show(props())
    const pick = async (nth: number, value: string) => {
      const list = p.at.querySelectorAll('select')[nth]
      list.id = `list${nth}`
      await p.type(value, `#list${nth}`)
      await p.show(props())
    }
    expect([...p.at.querySelectorAll('select')[1].options].map(o => o.textContent)).toEqual([
      ...['Step…', 'Book', 'AI and sub-workflow results'],
    ])
    await pick(1, 's1')
    await pick(2, 'amount')
    await pick(3, 'lt')
    await p.type('500', '[placeholder^="Value"]')
    expect(rules).toEqual([{ step_id: 's1', field_key: 'amount', op: 'lt', value: '500' }])
    await p.fill('WHEN', 'ALL')
    expect(setMatch).toHaveBeenCalledWith('ALL')
    await p.press('REMOVE')
    expect(rules).toEqual([])
    await p.show(
      props({ rules: [{ step_id: '', field_key: '', op: 'eq', value: '' }], fields: [], readOnly: true, match: 'ALL' }),
    )
    expect(p.text()).toContain('Build a form on a step first')
    expect(p.button('+ ADD RULE')).toBeUndefined()
  })

  it('departments are ticked on and off', async () => {
    const set = vi.fn()
    const items = [
      { id: 'a', name: 'Customs' },
      { id: 'b', name: 'Stock' },
    ]
    const p = await draw(Chips, { items, value: ['a'], set })
    await p.press('✓ Customs')
    await p.press('Stock')
    expect(set.mock.calls.map(c => c[0])).toEqual([[], ['a', 'b']])
    await p.show({ items: [], value: [], set })
    expect(p.text()).toContain('None in this organization')
  })

  it('data of an earlier step is offered after {{ and put in its place', async () => {
    const groups = [
      {
        title: 'Shipment',
        items: [
          { token: 'ship.ref', label: 'Reference' },
          { token: 'ship.eta', label: 'Arrival' },
        ],
      },
      { title: 'Trigger', items: [{ token: 'trigger.x', label: 'X' }] },
    ]
    let value = ''
    function Kept(props: object) {
      const [v, setV] = useState('Ref ')
      value = v
      return createElement(VarInput, { value: v, onChange: setV, groups, ...props })
    }
    const p = await draw(Kept, { area: true, code: true })
    await p.type('Ref {{ship.r', 'textarea')
    expect([...p.at.querySelectorAll('[role=option]')].map(o => o.textContent)).toEqual(['Referenceship.ref'])
    await over(p.at.querySelector('[role=option]'))
    await click(p.at.querySelector('[role=option]'))
    await wait(30)
    expect(value).toBe('Ref {{ship.ref}}')
    await p.type('Ref {{zz', 'textarea')
    expect(p.text()).toContain('Nothing matches')
    await p.type('Ref', 'textarea')
    expect(p.at.querySelector('[role=listbox]')).toBeNull()
    await p.press('{ } DATA')
    expect(p.at.querySelectorAll('[role=option]')).toHaveLength(3)
    await act(async () => void document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(p.at.querySelector('[role=listbox]')).toBeNull()
    await p.show({ area: false })
    await p.press('{ } DATA')
    await click(p.at.querySelector('[role=option]'))
    expect(value).toContain('{{ship.ref}}')
  })

  it.each([
    [10, 'just now'],
    [600, '10 min ago'],
    [7200, '2 h ago'],
    [100000, 'yesterday'],
  ])('%i seconds ago', (seconds, words) => {
    expect(ago(new Date(Date.now() - seconds * 1000).toISOString())).toBe(words)
  })
})

describe('the drawing of a workflow', () => {
  it('has notes that are written, coloured and thrown away', async () => {
    const calls = {
      setNoteEdit: vi.fn(),
      setNoteText: vi.fn(),
      saveNote: vi.fn(),
      onNoteDown: vi.fn(),
      onRemove: vi.fn(),
    }
    const note = { id: 'n1', text: '', color: 'odd', pos_x: 0, pos_y: 0, width: 200 }
    const props = {
      stickies: [note, { ...note, id: 'n2', text: 'Why', color: 'blue' }],
      ro: false,
      noteEdit: null,
      noteText: 'New',
      ...calls,
    }
    const p = await draw(FlowStickies, props)
    await click(p.at.querySelector('[aria-label="blue note"]'))
    await click(p.at.querySelector('[aria-label="Delete note"]'))
    await click([...p.at.querySelectorAll('[role=button]')].find(b => b.textContent === 'Click to write a note'))
    expect(calls.saveNote.mock.calls[0]).toEqual([note, { color: 'blue' }])
    expect([calls.onRemove, calls.setNoteEdit, calls.setNoteText].map(f => f.mock.calls[0][0])).toEqual([
      'n1',
      'n1',
      '',
    ])
    await p.show({ ...props, noteEdit: 'n1' })
    await p.type('Because', 'textarea')
    await key(p.at.querySelector('textarea'), 'Escape')
    expect([calls.setNoteText.mock.lastCall, calls.setNoteEdit.mock.lastCall]).toEqual([['Because'], [null]])
    await act(async () => {
      p.at.querySelector('textarea')?.focus()
      p.at.querySelector('textarea')?.blur()
    })
    expect(calls.saveNote.mock.lastCall).toEqual([note, { text: 'New' }])
    await p.show({ ...props, ro: true })
    expect(p.at.querySelectorAll('button')).toHaveLength(0)
  })

  it('gets a new box with a name where it needs one', async () => {
    const onAdd = vi.fn()
    const phases = [
      { id: 'p1', name: 'First' },
      { id: 'p2', name: 'Last' },
    ]
    const props = {
      kind: 'TASK',
      slot: { after: 'a', branch: 'YES', before: 'b' },
      phases,
      busy: false,
      onClose: vi.fn(),
      onAdd,
    }
    const p = await draw(AddDrawer, props)
    expect(p.text()).toContain('ON THE YES PATH')
    expect(p.button('ADD')?.disabled).toBe(true)
    const heads: Record<string, string> = {
      'YES / NO': 'QUESTION',
      APPROVAL: 'WHAT IS BEING APPROVED',
      EMAIL: 'LABEL',
      WAIT: 'LABEL',
      'OUTSIDE TOOL': 'LABEL',
      NOTIFY: 'LABEL',
      TASK: 'STEP NAME',
    }
    for (const [kind, heading] of Object.entries(heads)) {
      await p.press(kind)
      expect(p.box(heading)).toBeTruthy()
    }
    await key(p.box('STEP NAME') as Element, 'Enter')
    await p.fill('STEP NAME', 'Book')
    await p.fill('PHASE', 'p1')
    await key(p.box('STEP NAME') as Element, 'Enter')
    await p.press('YES / NO')
    expect(p.text()).toContain('WHAT CAME NEXT MOVES TO ITS YES PATH')
    await p.press('ADD')
    expect(onAdd.mock.calls).toEqual([
      ['TASK', 'Book', 'p1'],
      ['DECISION', 'Book', 'p1'],
    ])
    await p.leave()
    const bare = await draw(AddDrawer, { ...props, slot: { after: 'a' }, phases: [], busy: true })
    expect(bare.text()).toMatch(/CONNECTED AFTER THE BOX YOU CHOSE.*ADDING…/)
    await bare.show({ ...props, slot: {}, phases: [] })
    expect(bare.text()).toContain('NEW BOX')
  })

  it('has arrows that follow an answer, a category or a rule', async () => {
    const calls = { onSave: vi.fn(), onBranch: vi.fn(), onDelete: vi.fn(), onClose: vi.fn() }
    const arrow = (kind: string | null, e: object = {}, more: object = {}) => ({
      ...{
        e: { id: 'e', branch: null, config: null, ...e },
        from: kind ? { kind, config: { categories: [{ name: 'Claim' }] } } : undefined,
      },
      ...{ title: () => 'box', steps, fields: [], readOnly: false, ...calls, ...more },
    })
    const steps: object[] = []
    const p = await draw(EdgeDrawer, arrow('APPROVAL'))
    expect(p.text()).toMatch(/BOX → BOX.*person’s answer/)
    await p.fill('THIS ARROW IS THE PATH FOR', 'NO')
    await p.press('SAVE')
    await p.press('DELETE ARROW')
    expect([calls.onBranch.mock.calls, calls.onDelete.mock.calls.length]).toEqual([[['NO']], 1])
    await p.leave()
    const router = await draw(EdgeDrawer, arrow('AI_ROUTER'))
    await router.fill('CATEGORY', 'Claim')
    await router.press('SAVE')
    expect(calls.onSave.mock.calls[0][0]).toMatchObject({ category: 'Claim' })
    await router.leave()
    const sub = await draw(EdgeDrawer, arrow('SUBFLOW'))
    expect(sub.text()).toContain('when the other workflow fails')
    await sub.fill('FOLLOW THIS ARROW', 'RULE')
    expect(sub.button('SAVE')?.disabled).toBe(true)
    await sub.fill('FOLLOW THIS ARROW', 'FALLBACK')
    await sub.press('SAVE')
    expect(calls.onSave.mock.lastCall?.[0]).toMatchObject({ fallback: true })
    await sub.leave()
    const read = await draw(EdgeDrawer, arrow('CONDITION', { branch: 'NO' }, { readOnly: true }))
    expect(read.text()).toMatch(/VIEW ONLY.*If \/ Else box decides/)
    expect(read.button('SAVE')).toBeUndefined()
  })
})

describe('a run', () => {
  it('is paused, resumed and cancelled with a reason', async () => {
    const act = vi.fn()
    const ask = vi.fn((): string | null => null)
    vi.stubGlobal('prompt', ask)
    const p = await draw(RunButtons, { st: 'RUNNING', busy: false, act })
    await p.press('❚❚ PAUSE')
    await p.press('✕ CANCEL')
    expect(act).toHaveBeenCalledTimes(1)
    ask.mockReturnValue('Twice')
    await p.press('✕ CANCEL')
    await p.show({ st: 'PAUSED', busy: false, act })
    await p.press('▶ RESUME')
    expect(act.mock.calls.map(c => [c[0], c[1]])).toEqual([
      ...[
        ['fn_run_pause', {}],
        ['fn_run_cancel', { p_reason: 'Twice' }],
        ['fn_run_resume', {}],
      ],
    ])
    await p.show({ st: 'ODD', busy: true, act })
    expect(p.text()).toContain('ODD')
  })

  it('says who started it and how long it took', async () => {
    const p = await draw(RunFacts, {
      run: { trigger_type: null, started_at: null, completed_at: null, flow_status: 'RUNNING' },
    })
    expect(p.text()).toMatch(/STARTED BY: form.*STARTED: —.*\(so far\)/)
    const run = {
      trigger_type: 'EMAIL',
      started_at: '2026-01-01T00:00:00Z',
      completed_at: '2026-01-01T01:00:00Z',
      flow_status: 'FAILED',
      flow_error: 'No answer',
    }
    await p.show({ run })
    expect(p.text()).toMatch(/email.*ERROR: No answer/)
  })
})

describe('an e-mail for a shipment', () => {
  it('is searched and linked; the window stays when that fails', async () => {
    start({
      'rpc.fn_search_email_threads': [],
      email_threads: [
        { id: 'e1', subject: null, from_address: 'a@b.c', last_message_at: null },
        { id: 'e2', subject: 'Known' },
      ],
    })
    const onClose = vi.fn()
    const link = vi.fn(async () => false)
    const p = await draw(LinkEmail, { m: { rows: [{ id: 'e2' }], busy: '', link }, onClose })
    await wait(400)
    expect(p.text()).toContain('(no subject) · a@b.c')
    expect(p.text()).not.toContain('Known')
    const pick = () => click([...p.at.querySelectorAll('button')].find(b => b.textContent?.startsWith('(no subject)')))
    await pick()
    expect(onClose).not.toHaveBeenCalled()
    link.mockResolvedValue(true)
    await pick()
    await key(p.at.querySelector('input'), 'Escape')
    expect(onClose).toHaveBeenCalledTimes(2)
    server.answers.email_threads = []
    await p.type('zz', 'input')
    await wait(400)
    expect(p.text()).toContain('No emails match.')
    server.answers.email_threads = NO
    await p.type('zzz', 'input')
    await wait(400)
    expect(p.at.querySelector('[role=alert]')).not.toBeNull()
  })
})

describe('what the reading of an order file has to say', () => {
  it('counts, notes and what was not imported', async () => {
    const stats = { rows: 1200, lines: 30, noOrder: 1, noItem: 2, duplicates: 3 }
    const failures = Array.from({ length: 17 }, (_, i) => `PO-${i}`)
    const preview = { problems: ['No order number'], ai: true, orders: [{}], notes: ['Dates turned'], stats, failures }
    const p = await draw(PreviewNotes, { preview })
    expect(p.text()).toMatch(
      /✗ No order number.*into 1 order\..*• Dates turned.*1,200 rows read.*1 rows without.*2 lines without.*3 repeated.*17 orders were not imported:.*…and 2 more/,
    )
    const none = { rows: 1, lines: 1, noOrder: 0, noItem: 0, duplicates: 0 }
    await p.show({ preview: { problems: [], ai: true, orders: [{}, {}], notes: [], stats: none, failures: ['x'] } })
    expect(p.text()).toMatch(/into 2 orders\..*1 order was not imported:/)
    expect(p.text()).not.toMatch(/more|repeated/)
    await p.show({ preview: { problems: [], orders: [], notes: [] } })
    expect(p.text()).toBe('')
  })
})
