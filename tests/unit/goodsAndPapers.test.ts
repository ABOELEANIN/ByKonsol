// @vitest-environment jsdom
// Bills of material, the details of a good or service, invoices, the documentation, the legal registry and one order.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import InvoiceDrawer from '@/features/customs/components/InvoiceDrawer'
import type { Customs } from '@/features/customs/hooks/useCustoms'
import type { Inv } from '@/features/customs/lib/customs'
import DocsLibrary from '@/features/documents/components/DocsLibrary'
import RecipesClient from '@/features/items/components/RecipesClient'
import { DetailsTab } from '@/features/items/components/setup/DetailsTab'
import { OrderRow } from '@/features/orders/components/OrderRow'
import type { OrdersM } from '@/features/orders/components/useOrders'
import type { Order } from '@/features/orders/lib/ordersShared'
import { EngineCard } from '@/features/platform/components/legal/LegalEngine'
import { Instrument, Registry } from '@/features/platform/components/legal/LegalRegistry'
import { fakeDb, type Call } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/x' }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  vi.useRealTimers()
  server = fakeDb()
  backend.is = server.db
  window.history.replaceState(null, '', '/x')
})
const refused = { error: { message: 'Not allowed' } }
const db = () => server.db as never
type Part = Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click())
const typeAt = async (part: Part, column: number, value: string) => {
  const cell = part.at.querySelectorAll('tbody tr')[0].children[column].querySelector('input')
  cell?.setAttribute('data-now', '1')
  await part.type(value, '[data-now]')
  cell?.removeAttribute('data-now')
}
const asked = (call: Call) => call.value as Record<string, string | null>

const bom = {
  ...{ can_write: true, organization_uid: 'EG1', organization_name: 'Bakery', types: [], uoms: [], classes: [] },
  companies: [{ tenant_id: 't1', name: 'Bakery', country_code: 'EG', tax_id: '1' }],
}
const recipe = (item_code: string, more: object = {}) => ({
  ...{ recipe_id: item_code, item_code, description: `About ${item_code}`, kind: 'FERT', type_code: 'FERT' },
  ...{ base_qty: 10, uom: 'KGM', alternative: 1, version: 1, lines: 3, status: 'ACTIVE', ...more },
})

it('bills of material that could not be read are not called missing, and can be asked for again', async () => {
  server.answers['rpc.fn_bom_meta'] = refused
  server.answers['rpc.fn_recipe_list'] = refused
  const part = await partOf(RecipesClient, { isPlatformAdmin: false })
  expect(part.text()).not.toContain('PICK AN ORGANIZATION')
  server.answers['rpc.fn_bom_meta'] = bom
  await part.press('TRY AGAIN')
  await part.unfold()
  expect(part.at.querySelector('[role=alert]')?.textContent).toContain('Not allowed')
  expect(part.text()).not.toContain('NO BILLS OF MATERIAL YET')
  server.answers['rpc.fn_recipe_list'] = {
    recipes: [recipe('CAKE1'), recipe('BREAD1', { lines: [1, 2], status: 'ODD', kind: 'ODD', type_code: 'ODD' })],
    missing: [{ item_code: 'PIE1', description: 'Pie' }],
    missing_total: 1,
  }
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('CAKE1')
  expect(part.text()).toContain('WITHOUT A BILL OF MATERIAL')
  expect(part.button('+ PIE1')?.disabled).toBe(false)
  await part.leave()
})

it('a slow answer for the organization before is not shown under the next one', async () => {
  const late: Record<string, (value: unknown) => void> = {}
  server.answers['rpc.fn_bom_meta'] = bom
  const direct = {
    rpc: (name: string, args: { p_tenant: string }) => {
      if (name === 'fn_bom_meta') return Promise.resolve({ data: bom, error: null })
      return new Promise(done => {
        late[args.p_tenant] = code => done({ data: { recipes: [recipe(String(code))] }, error: null })
      })
    },
  }
  backend.is = direct
  const part = await partOf(RecipesClient, { isPlatformAdmin: true, initialCompany: 't1' })
  await part.type('', 'select')
  await act(async () => late['null']('NEW1'))
  await act(async () => late['t1']('OLD1'))
  await part.unfold()
  expect(part.text()).toContain('NEW1')
  expect(part.text()).not.toContain('OLD1')
  await part.leave()
})

const goods = (code: string, more: object = {}) => ({
  type_kind: 'FINISHED',
  item: { description: `About ${code}`, type_code: 'FERT', status: 'ACTIVE', base_uom: 'KGM', length_m: 2, ...more },
  packs: [{ pack_code: 'CTN', qty_in_base: 10, is_purchase: true }],
  customers: [{ partner_uid: 'EG2', name: 'Shop' }],
  substitutes: [{ code: 'CAKE2', priority: 1 }],
  substitute_for: ['CAKE9'],
  ...{ prices: [], stock: [], files: [] },
})
const setup = {
  can_write: true,
  tax_codes: [
    { tax_code: 'V14', name_en: 'VAT', active: true },
    { tax_code: 'OLD', name_en: 'Old', active: false },
  ],
  categories: [{ code: 'C1', name: 'Cakes', active: true }],
  price_lists: [{ code: 'P1', currency: 'EGP' }],
  countries: [{ code: 'EG', name: 'Egypt' }],
  services: [{ tenant_id: 't', row_key: 'r', code: 'S1', name: 'Care', unit: 'HUR' }],
  routings: [{ code: 'R1', name: 'Oven' }],
}
const details = (more: object = {}) => {
  const flash = vi.fn()
  const props = { meta: setup, supabase: db(), tenant: null, flash, initialItem: 'cake1', ...more }
  return { flash, props: props as never }
}

it('goods whose details could not be read say why, and are asked for again', async () => {
  server.answers['rpc.fn_itemx_get'] = refused
  const { flash, props } = details()
  const part = await partOf(DetailsTab, props)
  await part.unfold()
  expect(flash).toHaveBeenCalledWith('Not allowed', false)
  expect(part.text()).not.toContain('PICK GOODS/SERVICE')
  server.answers['rpc.fn_itemx_get'] = goods('CAKE1')
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('About CAKE1')
  await part.leave()
  const none = await partOf(DetailsTab, details({ initialItem: undefined }).props)
  await none.unfold()
  expect(none.text()).toContain('PICK GOODS/SERVICE')
  await none.leave()
})

it('details are saved as they are shown; a line that is not finished stops the saving', async () => {
  server.answers['rpc.fn_itemx_get'] = goods('CAKE1')
  server.answers['rpc.fn_itemx_save'] = goods('CAKE1', { brand: 'Sun' })
  const { flash, props } = details()
  const part = await partOf(DetailsTab, props)
  await part.unfold()
  const boxOf = (label: string) => {
    const name = [...part.at.querySelectorAll('[id]')].find(x => x.textContent?.trim() === label)
    return `[aria-labelledby="${name?.id}"]`
  }
  await part.type('Moon', boxOf('BRAND'))
  await part.press('DANGEROUS GOODS')
  await part.type('19a93x55', boxOf('UN NUMBER'))
  await part.type('3', boxOf('DG CLASS'))
  await part.press('USE')
  await part.press('SAVE')
  const sent = () => server.last('rpc.fn_itemx_save', 'call') as { p_item: string; p_data: Record<string, never> }
  expect(sent().p_item).toBe('CAKE1')
  expect(sent().p_data.item).toMatchObject({ brand: 'Moon', is_hazardous: true, un_number: '1993', dg_class: '3' })
  expect(sent().p_data.item).not.toHaveProperty('manufacturer_name')
  expect(sent().p_data.packs).toMatchObject([{ pack_code: 'CTN', qty_in_base: '10', stackable: true }])
  expect(flash).toHaveBeenLastCalledWith('Goods/service details saved')
  expect(part.at.querySelector<HTMLInputElement>(boxOf('BRAND'))?.value).toBe('Sun')

  await part.press('DANGEROUS GOODS')
  await part.press('DANGEROUS GOODS')
  const before = server.calls.length
  await part.type('', 'td input[type=number]')
  await part.press('SAVE')
  expect(flash).toHaveBeenLastCalledWith('A line is not finished: fill it in or remove it', false)
  expect(server.calls.length).toBe(before)
  await part.type('12', 'td input[type=number]')
  server.answers['rpc.fn_itemx_save'] = refused
  await part.press('SAVE')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(sent().p_data.item).toMatchObject({ is_hazardous: false, un_number: '', dg_class: '' })
  await part.leave()
})

it('who may only read sees the details without buttons', async () => {
  server.answers['rpc.fn_itemx_get'] = goods('CAKE1', { status: 'DRAFT', parent_code: 'CAKE', updated_by: 'Mona' })
  const part = await partOf(DetailsTab, details({ meta: { ...setup, can_write: false } }).props)
  await part.unfold()
  for (const name of ['SAVE', '+ ADD', 'REMOVE']) expect(part.button(name)).toBeUndefined()
  expect([...part.at.querySelectorAll('select')].every(x => x.disabled)).toBe(true)
  expect(part.text()).toContain('VARIANT OF CAKE')
  await part.leave()
})

const invoice = (more: Partial<Inv> = {}) =>
  ({
    ...{ id: 'i1', invoice_no: 'A-1', direction: 'PURCHASE', currency: 'USD', seller_org_uid: 'EG2' },
    ...{ other_name: 'Shop', lines: [{ id: 'l1', quantity: 2, unit_price: 5 }], ...more },
  }) as unknown as Inv
/** The invoice window on a record that is kept here, as the customs page does */
async function invoiceWindow(first: Inv) {
  let record: Inv | null = first
  const show = vi.fn()
  const saveInvoice = vi.fn()
  const find = vi.fn()
  const m = (busy = false) => {
    const setRecord = (to: (now: Inv | null) => Inv | null) => {
      record = to(record)
    }
    const shipOpts = [{ value: 's1', label: 'Ship 1' }]
    return { supabase: db(), shipOpts, hs: { find }, saveInvoice, invoice: { record, setRecord, busy, show } }
  }
  const props = (busy?: boolean) => ({ m: m(busy) as unknown as Customs })
  const part = await partOf(InvoiceDrawer, props())
  const again = (busy?: boolean) => part.show(props(busy))
  return { part, again, show, saveInvoice, find, now: () => record as Inv }
}

it('an invoice adds up its lines, and the other side follows when a purchase becomes a sale', async () => {
  const { part, again, find, saveInvoice, show, now } = await invoiceWindow(invoice())
  expect(part.text()).toContain('SELLER')
  expect(part.text()).toContain('TOTAL USD 10')
  await part.type('SALE', 'select')
  expect(now()).toMatchObject({ direction: 'SALE', seller_org_uid: null, buyer_org_uid: 'EG2', other_name: 'Shop' })
  await again()
  expect(part.text()).toContain('BUYER')
  await typeAt(part, 3, '8471.30')
  await typeAt(part, 4, 'china')
  await typeAt(part, 6, 'kgm')
  await typeAt(part, 8, '99')
  expect(find).toHaveBeenCalledWith('8471.30')
  expect(now().lines[0]).toMatchObject({ hs_code: '847130', origin_country: 'CH', uom: 'KGM', line_value: '99' })
  await part.press('+ ADD LINE')
  await again()
  expect(part.text()).toContain('TOTAL USD 99')
  expect(now().lines).toHaveLength(2)
  await part.press('✕')
  expect(now().lines).toEqual([{ quantity: '' }])
  await part.press('SAVE')
  expect(saveInvoice).toHaveBeenCalledTimes(1)
  await again(true)
  expect(part.button('SAVING…')?.disabled).toBe(true)
  await part.press('CANCEL')
  expect(show).toHaveBeenCalledWith(null)
  await part.leave()
})

const section = (id: string, more: object = {}) => ({
  ...{ id, sort_order: 1, level: 1, heading: `Part ${id}`, body: '<p>Words</p>' },
  ...{ to_customers: false, to_users: false, to_admins: true, ...more },
})
const paper = (code: string, group_no = 1, more: object = {}) => ({
  ...{ id: code, code, group_no, group_title: `Group ${group_no}`, title: `Paper ${code}`, kind: 'text' },
  ...{ sections: [section(`${code}1`), section(`${code}2`)], style: null, meta: {}, ...more },
})

it('documents that could not be read are not called missing', async () => {
  server.answers['rpc.fn_app_docs_list'] = refused
  const part = await partOf(DocsLibrary, {})
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).not.toContain('No documents have been shared')
  server.answers['rpc.fn_app_docs_list'] = { docs: [paper('a')], can_publish: false }
  server.answers['rpc.fn_app_doc_get'] = refused
  await part.press('TRY AGAIN')
  expect(part.at.querySelector('.byk-docs-body')?.textContent).toContain('Not allowed')
  server.answers['rpc.fn_app_doc_get'] = paper('a')
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('Part a1')
  expect(window.location.search).toBe('?doc=a')
  await part.leave()
  server.answers['rpc.fn_app_docs_list'] = null
  const none = await partOf(DocsLibrary, {})
  expect(none.text()).toContain('No documents have been shared')
  await none.leave()
})

it('the document of the address opens, links lead to other documents, and parts are published', async () => {
  window.history.replaceState(null, '', '/documentation?doc=b')
  const watch = { last_run_at: '2026-12-24T00:00:00Z', changed: 2, added: 1, open: 0 }
  server.answers['rpc.fn_app_docs_list'] = { docs: [paper('a'), paper('b'), paper('c', 2)], can_publish: true, watch }
  const body = '<a href="/documentation?doc=c">Next</a><a href="https://example.com/">Out</a><a href="#x">Here</a>'
  server.answers['rpc.fn_app_doc_get'] = (call: Call) =>
    paper(asked(call).p_code || '', 1, asked(call).p_code === 'b' ? { sections: [section('b1', { body })] } : {})
  const part = await partOf(DocsLibrary, {})
  expect(part.text()).toContain('Part b1')
  expect(part.text()).toContain('2 changed, 1 added')
  const ticks = () => [...part.at.querySelectorAll<HTMLInputElement>('.byk-docs-body [title^="PORTAL USERS"] input')]
  await click(ticks()[0])
  expect(server.last('rpc.fn_app_doc_publish', 'call')).toEqual({
    ...{ p_section_ids: ['b1'], p_audience: 'users', p_on: true },
  })
  expect(ticks()[0].checked).toBe(true)
  server.answers['rpc.fn_app_doc_publish'] = refused
  await click(ticks()[0])
  expect(ticks()[0].checked).toBe(true)

  const links = [...part.at.querySelectorAll('.byk-docs-body a')] as HTMLAnchorElement[]
  const stop = (e: Event) => e.preventDefault()
  document.addEventListener('click', stop)
  window.scrollTo = vi.fn()
  await click(links[1])
  expect(links[1].target).toBe('_blank')
  await click(links[0])
  document.removeEventListener('click', stop)
  expect(window.location.search).toBe('?doc=c')

  server.answers['rpc.fn_app_doc_watch_run_now'] = { queued: true }
  await part.press('CHECK NOW')
  expect(part.text()).toContain('Check started')
  server.answers['rpc.fn_app_docs_list'] = refused
  server.answers['rpc.fn_app_doc_watch_run_now'] = {}
  await part.press('CHECK NOW')
  expect(part.text()).toContain('2. GROUP 2')
  server.answers['rpc.fn_app_doc_watch_run_now'] = refused
  await part.press('CHECK NOW')
  expect(part.text()).toContain('Not allowed')
  await part.leave()
})

const law = (more: object = {}) => ({
  ...{ inst_id: 'LAW-1', status: 'IN_FORCE', source_tier: 'A', depth: 1, coverage: 'FULL_TEXT', confidence: 'HIGH' },
  ...{ domain_tags: null, title_ar: null, title_en: null, title_fr: 'Loi', ...more },
})

it('the legal registry is searched, and is not called empty before it has answered', async () => {
  const answers: ((value: unknown) => void)[] = []
  const slow = { rpc: () => new Promise(done => answers.push(rows => done({ data: rows, error: null }))) }
  const open = vi.fn()
  const part = await partOf(Registry, { supabase: slow as never, open })
  expect(part.text()).not.toContain('NO INSTRUMENTS MATCH')
  await part.type('2020a', '[placeholder=Year]')
  await act(async () => answers[1]({ total: 5, rows: [law(), law({ inst_id: 'LAW-2', depth: 2, title_ar: 'قانون' })] }))
  await act(async () => answers[0]({ total: 0, rows: [] }))
  expect(part.text()).toContain('2 of 5 shown')
  await click(part.at.querySelector('tbody tr'))
  expect(open).toHaveBeenCalledWith('LAW-1')
  await part.type('nothing', '[placeholder^=Number]')
  await act(async () => answers[2]({ total: 0, rows: [] }))
  expect(part.text()).toContain('NO INSTRUMENTS MATCH')
  await part.leave()
})

it('one law shows what it changes, and says why it could not be read', async () => {
  server.answers['rpc.fn_lex_instrument'] = refused
  const part = await partOf(Instrument, { supabase: db(), id: 'LAW-1', onClose: vi.fn() })
  expect(part.text()).toContain('Not allowed')
  const current = law({
    title_en: 'Law',
    title_ar: 'قانون',
    domain_tags: ['P1'],
    amends: ['LAW-0'],
    repealed_by: ['LAW-3'],
  })
  server.answers['rpc.fn_lex_instrument'] = {
    ...{ current: { ...current, source_urls: ['https://example.com/law'] }, note: { body_md: 'All of it' } },
    ...{
      changes: [{ id: 1, at: '2026-12-01', kind: 'NEW', summary: 'Born', url: 'https://example.com' }],
      history: [{}],
    },
  }
  await part.press('TRY AGAIN')
  for (const words of ['Amends: LAW-0', 'Repealed by: LAW-3', 'All of it', 'Born', '1 registry line ·'])
    expect(part.text()).toContain(words)
  await part.leave()
})

it('the legal engine is started, cancelled, and tells when a run has ended', async () => {
  vi.useFakeTimers()
  const now = Date.now()
  const live = (state: string, more: object = {}) => ({ state, activity: [], run: null, next_check_at: null, ...more })
  server.answers['rpc.fn_lex_live'] = refused
  const flash = vi.fn()
  const onRunEnded = vi.fn()
  const part = await partOf(EngineCard, { supabase: db(), flash, onRunEnded })
  expect(part.text()).toContain('Not allowed')
  const pass = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms))
  server.answers['rpc.fn_lex_live'] = live('idle')
  await pass(30000)
  expect(part.text()).toContain('No runs yet')
  server.answers['rpc.fn_lex_request_run'] = refused
  await part.press('RUN NOW')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  const queued = live('queued', { requested_at: new Date(now - 5 * 60000).toISOString(), next_check_at: '2026-12-25' })
  server.answers['rpc.fn_lex_request_run'] = queued
  server.answers['rpc.fn_lex_live'] = queued
  await part.press('RUN NOW')
  expect(part.text()).toContain('Run queued')
  expect(part.button('CANCEL')).toBeDefined()
  const steps = ['Registered', 'Finished', 'Read'].map((step, id) => ({ id, at: '2026-12-24', step, detail: 'x' }))
  server.answers['rpc.fn_lex_live'] = live('running', { run: { started_at: null, mode: 'DAILY' }, activity: steps })
  await pass(5000)
  expect(part.button('RUNNING…')?.disabled).toBe(true)
  expect(onRunEnded).not.toHaveBeenCalled()
  server.answers['rpc.fn_lex_live'] = live('idle', { run: { finished_at: new Date(now - 130 * 60000).toISOString() } })
  await pass(5000)
  expect(onRunEnded).toHaveBeenCalledTimes(1)
  expect(part.text()).toMatch(/2 h \d+ min ago \(ok\)/)
  await part.leave()
  vi.useRealTimers()
})

it('one order: its state, its links, and who is editing it', async () => {
  const order = {
    ...{ id: 'o1', order_no: 'PO-1', status: 'open', entry_source: 'MANUAL', tenant_id: 't1', currency: 'USD' },
    ...{ stakeholders: { name: 'Shop', tax_id: 'TMP-1' }, notes: 'Soon', extra: {}, incoterm: 'FOB' },
    lines: [{ line_no: 1, item_code: 'CAKE1', qty: 2, unit_price: 3, total_price: 6 }],
  }
  const link = { id: 'k1', order_id: 'o1', side: 'owner', status: 'linked', company: 'Port', their_kind: 'SO' }
  const links = [
    { ...link, their_order_no: '7', diffs: 2 },
    { ...link, id: 'k2', side: 'linker', status: 'rejected', their_order_no: '8', note: 'Wrong' },
  ]
  const does = { setOpenRow: vi.fn(), startEdit: vi.fn(), cancelOrder: vi.fn(), rejectLink: vi.fn(), unlink: vi.fn() }
  const m = (more: object = {}) =>
    ({
      ...{ supabase: db(), kind: 'PO', flash: vi.fn(), loadLinks: vi.fn(), editable: true, busy: false, company: '' },
      ...{ entryMode: { manual: true }, lock: { others: new Map() }, headCols: [], openRow: 'o1' },
      ...{ linksOf: () => links, companyLabel: () => 'Bakery', ...does, ...more },
    }) as unknown as OrdersM
  const o = order as unknown as Order
  const part = await partOf(OrderRow, { m: m(), o })
  for (const words of ['TEMP', 'LINKED · PORT SO 7 · 2 DIFF', 'REJECTED BY PORT SO 8', 'REJECTED · WRONG', 'Soon'])
    expect(part.text()).toContain(words)
  await part.press('EDIT')
  await part.press('NOT THIS ORDER')
  await part.press('UNLINK')
  await part.press('CANCEL')
  expect(does.startEdit).toHaveBeenCalledWith(order)
  expect(does.rejectLink).toHaveBeenCalledWith(links[0])
  expect(does.unlink).toHaveBeenCalledWith('k2')
  expect(does.cancelOrder).toHaveBeenLastCalledWith(order, true)
  expect(does.setOpenRow).not.toHaveBeenCalled() // the buttons do not close the row
  await click(part.at.querySelector('tr'))
  expect(does.setOpenRow).toHaveBeenCalledWith(null)
  const goods = ['Cake', 'Bread', '', 'Tea', 'Salt'].map((name, i) => ({
    ...{ line_no: i + 1, item_code: `G${i + 1}`, description_en: name, qty: 1, unit_price: 1, total_price: 1 },
  }))
  const gone = { ...order, status: 'cancelled', notes: '', lines: goods } as unknown as Order
  await part.show({ m: m({ lock: { others: new Map([['o1', 'Mona']]) }, openRow: null, company: 't1' }), o: gone })
  expect(part.text()).toContain('EDITING NOW · Mona')
  // the goods by name, or by code without one; not how many lines there are
  expect(part.text()).toContain('CakeBreadG3…and 2 more')
  expect(part.button('EDIT')).toBeUndefined()
  expect(part.button('REOPEN')?.disabled).toBe(true)
  await part.leave()
})
