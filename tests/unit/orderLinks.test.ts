// @vitest-environment jsdom
// Orders shared between two organizations: comparing the lines, remembering code pairs, choosing the own order to link.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LinkCompare, LinkPicker, theirLabel, type SharedOrder } from '@/features/orders/components/OrderLinks'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/orders' }))

let server: ReturnType<typeof fakeDb>
const flash = vi.fn()
beforeEach(() => {
  server = fakeDb()
})
afterEach(() => flash.mockClear())
const refused = { error: { message: 'ERROR: Not allowed' } }

const line = (more = {}) => ({
  ...{ o_line: 1, o_item: 'T-1', o_desc: 'Lamp', o_uom: 'PCS', o_qty: 1200, o_price: 2.5 },
  ...{ m_line: 1, m_item: 'M-1', m_desc: 'Our lamp', m_uom: 'PCS', m_qty: 1200, m_price: 2.5, via_xref: false },
  ...{ missing_mine: false, missing_theirs: false, qty_diff: false, price_diff: false, uom_diff: false },
  ...more,
})
const onlyTheirs = line({ o_item: 'T-2', m_line: null, m_item: null, m_qty: null, m_price: null, missing_mine: true })
const onlyMine = line({ o_line: null, o_item: null, o_desc: null, o_qty: null, m_item: 'M-9', missing_theirs: true })
const header = {
  ...{ other_currency: 'USD', my_currency: 'EUR', other_incoterm: 'FOB', my_incoterm: 'CIF' },
  ...{ currency_diff: true, incoterm_diff: true },
}
const compare = (side: 'linker' | 'owner', more = {}) => ({
  ...{ supabase: server.db as never, linkId: 'l1', side, canEdit: true, myKind: 'SO' as const },
  ...{ flash, onChanged: vi.fn(), ...more },
})
const rowsOn = (at: HTMLElement) => [...at.querySelectorAll('tbody tr')].map(r => r.lastElementChild?.textContent)

it('compares line by line and says what differs, seen from the side that looks', async () => {
  const lines = [
    line(),
    line({ qty_diff: true, price_diff: true, uom_diff: true, m_qty: 5, m_price: 1234.5 }),
    ...[onlyTheirs, onlyMine],
  ]
  server.answers['rpc.fn_order_link_compare'] = { lines, header }
  const linker = await partOf(LinkCompare, compare('linker'))
  expect(linker.text()).toContain('Currency differs: theirs USD, yours EUR.')
  expect(linker.text()).toContain('Incoterm differs: theirs FOB, yours CIF.')
  expect(linker.text()).toContain('1,234.50')
  expect(rowsOn(linker.at)).toEqual(['MATCH', 'QTYPRICEUOM', 'NOT IN YOUR ORDER', 'NOT IN THEIR ORDER'])
  await linker.leave()
  // the organization that owns the order sees the same link the other way round, and pairs nothing
  const owner = await partOf(LinkCompare, compare('owner'))
  expect(owner.text()).toContain('Currency differs: theirs EUR, yours USD.')
  expect(owner.text()).toContain('Incoterm differs: theirs CIF, yours FOB.')
  expect(rowsOn(owner.at).slice(2)).toEqual(['NOT IN THEIR ORDER', 'NOT IN YOUR ORDER'])
  expect(owner.at.querySelector('select')).toBeNull()
  await owner.leave()
})

it('remembers a pair of codes, forgets it again, and says when that was refused', async () => {
  server.answers['rpc.fn_order_link_compare'] = {
    lines: [line({ via_xref: true }), onlyTheirs, onlyMine],
    header: { ...header, currency_diff: false, incoterm_diff: false },
  }
  const props = compare('linker')
  const part = await partOf(LinkCompare, props)
  expect(part.text()).toContain('order from this customer')
  expect(part.text()).not.toContain('differs:')
  await part.type('M-9', 'select')
  expect(server.last('rpc.fn_item_xref_set', 'call')).toEqual({ p_link: 'l1', p_other_item: 'T-2', p_my_item: 'M-9' })
  expect(flash).toHaveBeenLastCalledWith('Remembered: their T-2 = your M-9')
  await part.press('UNPAIR')
  expect(server.last('rpc.fn_item_xref_set', 'call')).toMatchObject({ p_other_item: 'T-1', p_my_item: '' })
  expect(props.onChanged).toHaveBeenCalledTimes(2)
  server.answers['rpc.fn_item_xref_set'] = refused
  await part.press('UNPAIR')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(props.onChanged).toHaveBeenCalledTimes(2)
  await part.leave()
})

it('who may not edit pairs nothing; with no free code of ours there is nothing to choose', async () => {
  server.answers['rpc.fn_order_link_compare'] = { lines: [line({ via_xref: true }), onlyTheirs], header }
  const reader = await partOf(LinkCompare, compare('linker', { canEdit: false }))
  expect(reader.at.querySelector('select')).toBeNull()
  expect(reader.button('UNPAIR')).toBeUndefined()
  await reader.leave()
  const part = await partOf(LinkCompare, compare('linker', { myKind: 'PO' }))
  expect(part.at.querySelector('select')?.disabled).toBe(true)
  expect(part.text()).toContain('No free goods/service to match')
  await part.leave()
})

it('says why the comparison could not be read, and reads it when asked again', async () => {
  server.answers['rpc.fn_order_link_compare'] = refused
  const part = await partOf(LinkCompare, compare('linker'))
  expect(part.text()).toContain('Not allowed')
  server.answers['rpc.fn_order_link_compare'] = { lines: [line()], header }
  await part.press('TRY AGAIN')
  expect(rowsOn(part.at)).toEqual(['MATCH'])
  await part.leave()
})

const shared = { id: 's1', their_kind: 'PO', order_no: 'P-7', company: 'Delta' } as SharedOrder
const mine = (id: string, status = 'open') => ({
  ...{ id, order_no: `N-${id}`, order_date: '2026-12-01', partner: 'Delta', status },
})
const looksLike = (id: string, more = {}) => ({
  ...mine(id),
  ...{ lines: 1, item_hits: 0, same_partner: false, ref_hit: false, already: false, score: 1 },
  ...more,
})
const picker = (more = {}) => ({
  ...{ supabase: server.db as never, order: shared, myKind: 'SO' as const, flash, onClose: vi.fn(), onLinked: vi.fn() },
  ...{ myOrders: [mine('a'), mine('b'), mine('c'), mine('d', 'cancelled')], ...more },
})

it('chooses the best own order that is still free and links it', async () => {
  server.answers['rpc.fn_order_link_suggest'] = [
    looksLike('a', { already: true }),
    looksLike('b', { ref_hit: true, same_partner: true, item_hits: 1, lines: 2 }),
  ]
  const props = picker()
  const part = await partOf(LinkPicker, props)
  expect(part.text()).toContain('mentions P-7 · same customer · 1 matching goods/service code')
  expect(part.text()).toContain('Already linked')
  // the list holds neither the suggested orders nor the cancelled one
  expect([...part.at.querySelectorAll('option')].map(o => o.value)).toEqual(['', 'c'])
  server.answers['rpc.fn_order_link'] = refused
  await part.press('LINK TO MY SO')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(props.onClose).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_order_link']
  await part.press('LINK TO MY SO')
  expect(server.last('rpc.fn_order_link', 'call')).toEqual({
    ...{ p_other_kind: 'PO', p_other_order: 's1', p_my_order: 'b' },
  })
  expect(flash.mock.lastCall?.[0]).toBe("Delta's PO P-7 is linked to your SO N-b. Delta can see the link.")
  expect([props.onLinked, props.onClose].map(f => f.mock.calls.length)).toEqual([1, 1])
  await part.leave()
})

it('nothing looks like it: any own order can be chosen; an unread list says why', async () => {
  server.answers['rpc.fn_order_link_suggest'] = refused
  const part = await partOf(LinkPicker, picker({ myKind: 'PO' }))
  expect(part.text()).toContain('Not allowed')
  expect(part.button('LINK TO MY PO')?.disabled).toBe(true)
  server.answers['rpc.fn_order_link_suggest'] = []
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('No purchase order looks like a match')
  await part.type('c', 'select')
  await part.press('LINK TO MY PO')
  expect(server.last('rpc.fn_order_link', 'call')).toMatchObject({ p_my_order: 'c' })
  await part.leave()
})

it('names the other organization by what it is on this page', () => {
  expect([theirLabel('SO').who, theirLabel('PO').who]).toEqual(['CUSTOMER', 'SUPPLIER'])
})
