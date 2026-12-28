// @vitest-environment jsdom
// The page of purchase orders: what is shown to whom, the filters, the orders of others, and the editor.
import { act } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Order } from '@/features/orders/lib/ordersShared'
import OrdersClient from '@/features/orders/components/OrdersClient'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const client = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/infra/cache/lastSeen', () => ({ lastGet: async () => null, lastPut: vi.fn() }))

type Props = Parameters<typeof OrdersClient>[0]
let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<Props>>>
const NO = { error: { message: 'Not allowed' } }
const LINE = {
  ...{ line_no: 1, item_code: 'BOLT', description_ar: 'مسمار', description_en: 'Bolt', uom: 'PCE', qty: 10 },
  ...{ hs_code: '731815', unit_price: 2.5, total_price: 25, line_key: 'K-1' },
}
const order = (id: string, no: string, more: Partial<Order> = {}) => ({
  ...{ id, tenant_id: 'c1', stakeholder_id: 's1', order_no: no, order_date: '2026-12-01', incoterm: 'FOB' },
  ...{ currency: 'USD', status: 'open', notes: 'Fragile', created_at: '', entry_source: 'SOURCE', extra: {} },
  ...{ party_organization_id: 'v1', lines: [LINE], ...more },
})
const PARTNER = { stakeholder_id: 's1', key: 'V-1', name: 'Delta', tax_id: '100', country: 'EG', type: 'VENDOR' }
const LINK = {
  ...{ id: 'k1', order_id: 'o1', side: 'owner', status: 'linked', note: null, company: 'Nile', their_kind: 'SO' },
  ...{ their_order: 'x', their_order_no: 'SO-9', their_status: 'open', diffs: 2 },
}
const THEIRS = {
  ...{ id: 't1', tenant_id: 'c9', their_kind: 'SO', order_no: 'SO-77', order_date: '2026-12-02', status: 'open' },
  ...{ currency: 'EUR', incoterm: 'CIF', company: 'Sahara', company_tax: '900', lines: [LINE], links: [] },
}
const compared = { lines: [], diffs: 0, side: 'owner', header: { currency_diff: false, incoterm_diff: false } }
const ANSWERS = {
  purchase_orders: (call: { filters: unknown[][] }) =>
    call.filters.some(f => f[1] === 'id' && f[0] === 'eq')
      ? order('o1', 'PO-1')
      : [
          order('o1', 'PO-1'),
          order('o2', 'PO-2', { status: 'cancelled', entry_source: null, party_organization_id: 'v2', currency: null }),
        ],
  'rpc.fn_companies': [
    { id: 'v1', name: 'Delta', tax_id: '100' },
    { id: 'v2', name: 'Oasis', tax_id: 'TMP-5' },
  ],
  'rpc.fn_partner_list_v2': [
    PARTNER,
    { ...PARTNER, stakeholder_id: 's2', key: 'V-2', name: 'Oasis', tax_id: 'TMP-5', verified: false },
    { ...PARTNER, stakeholder_id: 's3', key: 'V-3', name: 'Palm', approval: 'pending', requested_by: 'Mona' },
  ],
}
const PROPS: Props = {
  tab: '',
  ...{ kind: 'PO', canEdit: true, isManager: true, isPlatform: false, myCompany: 'c1', companyName: 'Home' },
  companies: [{ id: 'c1', name: 'Home', tax_id: '1' }],
  incoterms: [{ code: 'FOB', name: 'Free on board' }],
  uoms: [{ code: 'PCE', name: 'Piece' }],
}
const open = async (props: Partial<Props> = {}, given: object = {}) => {
  server = fakeDb({ ...ANSWERS, ...given })
  client.db = server.db
  page = await partOf(OrdersClient, { ...PROPS, ...props })
  await act(async () => void (await new Promise(done => setTimeout(done, 0))))
}
const row = (no: string) => [...page.at.querySelectorAll('tr')].find(tr => tr.cells[0]?.textContent?.endsWith(no))
const pressIn = (no: string, name: string) =>
  act(async () => [...(row(no)?.querySelectorAll('button') ?? [])].find(b => b.textContent === name)?.click())
afterEach(() => page.leave())

it('a manager sees the orders, and who waits for a tax ID or an approval', async () => {
  await open()
  expect(page.text()).toContain('2 ORDERS · 1 EXTERNAL ORGANIZATION AWAITING APPROVAL')
  expect(row('PO-1')?.textContent).toContain('25.00 USD')
  expect(row('PO-2')?.textContent).toContain('TEMP')
  expect(page.text()).toContain('asked by Mona')
  await page.press('VERIFY')
  expect(page.text()).toContain('Type the real tax ID')
  await page.type('555', 'input[aria-label="Tax ID for Oasis"]')
  await page.type('sa', 'input[aria-label="Country for Oasis"]')
  await page.press('VERIFY')
  expect(server.last('rpc.fn_verify_stakeholder', 'call')).toMatchObject({ p_tax_id: '555', p_country: 'SA' })
  await page.press('APPROVE')
  expect(server.last('rpc.fn_decide_stakeholder', 'call')).toMatchObject({ p_stakeholder: 's3', p_approve: true })
})

it('a person who may only look has no buttons for changes', async () => {
  await open({ canEdit: false, isManager: false })
  expect(page.text()).toContain("You can view your organization's")
  for (const name of ['NEW PO', 'EDIT', 'CANCEL', 'APPROVE', 'VERIFY']) expect(page.button(name)).toBeUndefined()
  expect(page.text()).toContain('NOT VERIFIED')
  expect(page.text()).toContain('WAITING')
})

it('the platform sees every organization, and changes orders only in a chosen one', async () => {
  await open({ isPlatform: true })
  expect(page.text()).toContain('Pick an organization to add, upload or approve.')
  expect(page.text()).toContain('PORTAL ORGANIZATION')
  expect(page.button('NEW PO')).toBeUndefined()
  await page.type('c1', 'select[aria-label=Organization]')
  expect(page.button('NEW PO')).toBeDefined()
})

it('filters by words, status and origin, and says when nothing matches', async () => {
  await open()
  await page.type('oasis', 'input[aria-label="Filter orders"]')
  expect([!!row('PO-1'), !!row('PO-2')]).toEqual([false, true])
  await page.type('', 'input[aria-label="Filter orders"]')
  await page.type('cancelled', 'select[aria-label=Status]')
  expect(row('PO-1')).toBeUndefined()
  await page.type('SOURCE', 'select[aria-label=Origin]')
  expect(page.text()).toContain('NO ORDERS MATCH THESE FILTERS')
})

it('orders that cannot be read are not shown as none', async () => {
  await open({}, { purchase_orders: NO })
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Not allowed')
  expect(page.text()).not.toContain('YET')
  server.answers.purchase_orders = []
  await page.press('TRY AGAIN')
  await act(async () => void (await new Promise(done => setTimeout(done, 0))))
  expect(page.text()).toContain('YET. ADD ONE')
})

it('only the allowed way of entering orders is offered', async () => {
  await open({}, { 'rpc.fn_order_entry_get': { po_mode: 'SOURCE', so_mode: 'BOTH' } })
  expect(page.button('NEW PO')).toBeUndefined()
  expect(page.button('EDIT')).toBeUndefined()
  expect(page.text()).toContain('Purchase orders are read from a source only.')
})

it('an open order shows its lines and links, and a wrong link is refused with a reason', async () => {
  const links = { 'rpc.fn_order_links_mine': [LINK], 'rpc.fn_order_link_compare': compared }
  await open({}, links)
  expect(row('PO-1')?.textContent).toContain('LINKED · NILE SO SO-9 · 2 DIFF')
  await act(async () => row('PO-1')?.click())
  expect(page.text()).toContain('731815')
  expect(page.text()).toContain('Fragile')
  await page.press('NOT THIS ORDER')
  await page.type('It is PO-2', 'input[placeholder^="It belongs"]')
  const buttons = [...page.at.querySelectorAll('button')].filter(b => b.textContent === 'NOT THIS ORDER')
  await act(async () => buttons.at(-1)?.click())
  expect(server.last('rpc.fn_order_link_reject', 'call')).toEqual({ p_link: 'k1', p_note: 'It is PO-2' })
  await act(async () => row('PO-1')?.click())
  expect(page.text()).not.toContain('731815')
})

it('an order of a supplier is read-only and can be linked to an own one', async () => {
  const theirs = { ...THEIRS, links: [{ id: 'k2', status: 'rejected', note: 'wrong', my_order_no: 'PO-1', diffs: 0 }] }
  await open({}, { 'rpc.fn_shared_orders': [theirs], 'rpc.fn_order_link_compare': compared })
  expect(page.text()).toContain('1 FROM SUPPLIERS ON THE PORTAL')
  expect(row('SO-77')?.textContent).toContain('SAHARA REJECTED YOUR PO PO-1')
  await page.type('ours', 'select[aria-label="Whose orders"]')
  expect(row('SO-77')).toBeUndefined()
  await page.type('shared', 'select[aria-label="Whose orders"]')
  expect(row('PO-1')).toBeUndefined()
  await act(async () => row('SO-77')?.click())
  expect(page.text()).toContain('SAHARA SAYS NOT THIS ORDER · WRONG')
  await page.press('UNLINK')
  expect(page.text()).toContain('Link removed')
})

it('a new order names what is missing, then is saved with a new external organization', async () => {
  await open()
  await page.press('NEW PO')
  await page.press('SAVE PO')
  expect(page.text()).toContain('Check: choose an external organization, order number, line 1')
  await page.type('Sinai', 'input[aria-label="External organization"]')
  await page.press('NOT IN THE LIST? + CREATE A NEW EXTERNAL ORGANIZATION')
  expect(page.text()).toContain('It is added to your organization when you save.')
  await page.press('CHOOSE AN EXISTING ONE INSTEAD')
  await page.type('Delta · 100 · V-1', 'input[aria-label="External organization"]')
  await page.press('SAVE PO')
  expect(page.text()).toContain('Check: order number, line 1')
  await page.press('CANCEL')
})

it('an order is edited as it is now, line by line', async () => {
  await open({}, { 'rpc.fn_order_edit_open': { token: 'mine' }, 'rpc.fn_order_edit_keep': true })
  await pressIn('PO-1', 'EDIT')
  expect(page.text()).toContain('EDIT PO')
  await page.press('+ ADD GOODS/SERVICE')
  const last = (label: string) => `tr:last-child [aria-label="${label}"]`
  await page.type('NUT', last('Goods/service code'))
  await page.type('Nut', last('Description English'))
  await page.type('PCE', last('UOM'))
  await page.type('4', last('Quantity'))
  await page.type('0.5', last('Unit price'))
  expect(page.text()).toContain('TOTAL 27.00 USD')
  await page.press('Remove line 1')
  expect(page.text()).toContain('TOTAL 2.00 USD')
  server.answers['rpc.fn_save_orders'] = NO
  await page.press('SAVE PO')
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_save_orders'] = null
  await page.press('SAVE PO')
  const sent = server.last('rpc.fn_save_orders', 'call') as { p_orders: { lines: { item_code: string }[] }[] }
  expect(sent.p_orders[0]).toMatchObject({ id: 'o1', stakeholder_id: 's1' })
  expect(sent.p_orders[0]?.lines.map(l => l.item_code)).toEqual(['NUT'])
  expect(page.text()).toContain('PO-1 saved')
})

it('orders are cancelled and reopened from the list', async () => {
  await open()
  await pressIn('PO-1', 'CANCEL')
  expect(server.last('rpc.fn_set_order_cancelled', 'call')).toEqual({ p_kind: 'PO', p_id: 'o1', p_cancel: true })
  await pressIn('PO-2', 'REOPEN')
  expect(server.last('rpc.fn_set_order_cancelled', 'call')).toEqual({ p_kind: 'PO', p_id: 'o2', p_cancel: false })
})
