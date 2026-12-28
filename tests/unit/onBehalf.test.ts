// @vitest-environment jsdom
// Work done for an external organization, asking to become a Portal Customer, and one row of a Master Data table.
import { act, createElement, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ActAsButton, ActAsTasks, UpgradeButton, UpgradeRequests } from '@/features/access/components/ActAsExtras'
import { ACT_EVENT, ACT_OPEN } from '@/features/access/components/actAsShared'
import { RowDrawer } from '@/features/master-data/components/RowDrawer'
import type { EditRow, Tbl } from '@/features/master-data/components/masterTablesShared'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/x' }))
vi.mock('@/shared/ui/PortPicker', () => ({ default: () => createElement('i', null, 'place picker') }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
})
afterEach(() => vi.unstubAllGlobals())
const refused = { error: { message: 'Not allowed' } }
const acting = (name: string, more = {}) => ({ types: ['VND'], active: true, party_type: 'VND', name, ...more })
const step = (id: string, more = {}) => ({
  ...{ ss_id: id, shipment_id: 's', reference: `REF-${id}`, description: null, step_name: `Step ${id}` },
  ...{ phase_name: null, status: 'IN_PROGRESS', due_at: null, kind: null, party_named: true, ...more },
})

it('starts, completes and decides steps for the external organization', async () => {
  server.answers['rpc.fn_act_as_current'] = acting('Delta', { prt_code: 'V1' })
  server.answers['rpc.fn_act_as_steps'] = [
    step('1', { status: 'PENDING', party_named: false, due_at: '2026-12-24T00:00:00Z', phase_name: 'Origin' }),
    ...[step('2', { kind: 'APPROVAL' }), step('3', { kind: 'DECISION' })],
  ]
  const part = await partOf(ActAsTasks, {})
  expect(part.text()).toContain('Tasks of Delta (Vendor · V1)')
  expect(part.text()).toContain('NO EXTERNAL ORGANIZATION NAMED YET')
  const sent = () => server.last('rpc.fn_act_as_set_step', 'call')
  await part.press('START')
  expect(sent()).toEqual({ p_ss: '1', p_status: 'IN_PROGRESS', p_outcome: null })
  expect(part.text()).toContain('Step started on their behalf. Step 1 · REF-1')
  await part.press('COMPLETE')
  expect(sent()).toEqual({ p_ss: '1', p_status: 'COMPLETED', p_outcome: null })
  await part.press('APPROVE')
  expect(sent()).toEqual({ p_ss: '2', p_status: 'COMPLETED', p_outcome: 'YES' })
  server.answers['rpc.fn_act_as_set_step'] = refused
  await part.press('NO')
  expect(sent()).toEqual({ p_ss: '3', p_status: 'COMPLETED', p_outcome: 'NO' })
  expect(part.text()).toContain('Not allowed')
  await part.leave()
})

it('never shows the steps of the organization before under the name of the new one', async () => {
  server.answers['rpc.fn_act_as_current'] = acting('Delta')
  server.answers['rpc.fn_act_as_steps'] = [step('1')]
  const part = await partOf(ActAsTasks, {})
  expect(part.text()).toContain('REF-1')
  server.answers['rpc.fn_act_as_current'] = acting('Omega')
  server.answers['rpc.fn_act_as_steps'] = refused
  await act(async () => window.dispatchEvent(new Event(ACT_EVENT)))
  expect(part.text()).toContain('Tasks of Omega')
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).not.toContain('REF-1')
  server.answers['rpc.fn_act_as_steps'] = []
  await act(async () => window.dispatchEvent(new Event(ACT_EVENT)))
  expect(part.text()).toContain('No open steps')
  expect(part.text()).not.toContain('Not allowed')
  await part.leave()
})

it('tells who acts for nobody what to do, and offers ACT AS only to roles that may', async () => {
  server.answers['rpc.fn_act_as_current'] = { types: [], active: false }
  const none = await partOf(ActAsTasks, {})
  expect(none.text()).toContain('Your role cannot act on behalf')
  await none.leave()
  expect((await partOf(ActAsButton, {})).at.innerHTML).toBe('')
  server.answers['rpc.fn_act_as_current'] = { types: ['CUS'], active: false }
  const some = await partOf(ActAsTasks, {})
  expect(some.text()).toContain('Choose an external organization with ACT AS')
  await some.leave()
  const opened = vi.fn()
  window.addEventListener(ACT_OPEN, opened, { once: true })
  await (await partOf(ActAsButton, {})).press('ACT AS')
  expect(opened).toHaveBeenCalledTimes(1)
})

it('asks ByKONSOL to become a Portal Customer; a refusal keeps the message', async () => {
  const status = {
    can_request: true,
    organization_name: 'Delta',
    status: 'rejected',
    decision_note: 'Tax card missing',
  }
  server.answers['rpc.fn_upgrade_status'] = status
  server.answers['rpc.fn_upgrade_request'] = refused
  const part = await partOf(UpgradeButton, {})
  await part.press('UPGRADE TO PORTAL CUSTOMER')
  expect(part.text()).toContain('Tax card missing')
  await part.type('We ship weekly')
  await part.press('SEND REQUEST')
  expect(part.text()).toContain('Not allowed')
  expect(part.at.querySelector('input')?.value).toBe('We ship weekly')
  delete server.answers['rpc.fn_upgrade_request']
  server.answers['rpc.fn_upgrade_status'] = { ...status, status: 'pending' }
  await part.press('SEND REQUEST')
  expect(server.last('rpc.fn_upgrade_request', 'call')).toEqual({ p_note: 'We ship weekly' })
  await part.press('UPGRADE REQUESTED') // a second request is not possible
  expect(part.at.querySelector('[role=dialog]')).toBeNull()
  await part.leave()
})

it('APPROVE of a request opens the guided window, REJECT answers it; only the open ones are listed', async () => {
  const request = (id: string, status = 'pending') => ({
    ...{ id, organization_name: `Org ${id}`, tax_id: '1', country_code: null, requested_by_name: 'A', status },
    ...{ requested_at: '2026-12-24T00:00:00Z', note: 'Please' },
  })
  server.answers['rpc.fn_upgrade_requests'] = [request('1'), request('2', 'approved')]
  const onApprove = vi.fn()
  const part = await partOf(UpgradeRequests, { onApprove, rev: 0 })
  expect(part.text()).toContain('UPGRADE REQUESTS · 1')
  await part.press('APPROVE')
  expect(onApprove).toHaveBeenCalledWith(expect.objectContaining({ id: '1', organization_name: 'Org 1' }))
  expect(server.last('rpc.fn_upgrade_decide', 'call')).toBeUndefined()
  await part.press('REJECT')
  expect(server.last('rpc.fn_upgrade_decide', 'call')).toEqual({ p_id: '1', p_approve: false, p_note: null })
  expect(part.text()).toContain('Request rejected')
  server.answers['rpc.fn_upgrade_decide'] = refused
  await part.press('REJECT')
  expect(part.text()).toContain('Not allowed')
  await part.leave()
  server.answers['rpc.fn_upgrade_requests'] = refused
  const unread = await partOf(UpgradeRequests, { onApprove, rev: 0 })
  expect(unread.text()).toContain('Not allowed')
  await unread.leave()
})

const table = (id: string, code: string, cols: Tbl['cols']) =>
  ({ id, code, title: code, cols, key_cols: ['CODE'] }) as unknown as Tbl
const goods = table('t1', 'GDS', [
  ...([
    { n: 'CODE', t: 'text' },
    { n: 'ACTIVE', t: 'yesno' },
    { n: 'SIZE', t: 'list', list: ['S', 'L'] },
  ] as const),
  ...([
    { n: 'UNIT', t: 'text', ref: 'UOM' },
    { n: 'PORT', t: 'text', ref: 'UNL' },
  ] as const),
  { n: 'x_1', t: 'number', cx: true, label: 'Our size' },
] as Tbl['cols'])
/** The window with the row it changes, the way the page keeps it. */
function Window({ start, ...more }: { start: EditRow; [prop: string]: unknown }) {
  const [editRow, setEditRow] = useState<EditRow | null>(start)
  if (!editRow) return createElement('p', null, 'closed')
  const props = {
    ...{ t: goods, tables: [goods, table('t2', 'UOM', [])], supabase: server.db as never, editRow, setEditRow },
    ...{ canWrite: true, showCompany: true, assignable: true, myTenant: 'me', isAdmin: true, busy: false },
    ...{ companies: ['o1', 'o2'].map(id => ({ id, name: id })), onSave: () => saved(editRow), onDelete: vi.fn() },
  }
  return createElement(RowDrawer, { ...props, ...more })
}
const saved = vi.fn()

it('a new row: values, suggestions, and who sees it; another organization starts without the ticks of the first', async () => {
  server.answers['rpc.mdx_page_by'] = [{ row_key: 'KG' }]
  server.answers['rpc.fn_my_partner_companies_j'] = [{ organization_id: 'e1', name: 'Forwarder' }]
  server.answers['departments'] = [{ id: 'd1', name: 'Customs' }]
  const part = await partOf(Window, { start: { row: null, data: {}, tenant: '' } })
  expect(part.text()).toContain('Choose the organization first.')
  expect(part.text()).toContain('place picker')
  await part.type('o1', 'select')
  await part.press('Customs')
  await part.press('Forwarder')
  await part.type('A-1', 'input')
  await part.press('SAVE')
  expect(saved.mock.lastCall?.[0]).toMatchObject({ tenant: 'o1', data: { CODE: 'A-1' }, ad: ['d1'], at: ['e1'] })
  await part.press('✓ Customs')
  await part.press('SAVE')
  expect(saved.mock.lastCall?.[0]).toMatchObject({ ad: [], at: ['e1'] })
  await part.type('o2', 'select')
  await part.press('SAVE')
  expect(saved.mock.lastCall?.[0]).toMatchObject({ tenant: 'o2', data: { CODE: 'A-1' }, ad: [], at: [] })
  await part.press('CANCEL')
  expect(part.text()).toBe('closed')
  await part.leave()
})

it('who may only read sees the row without SAVE and DELETE, and why the assignment is unknown', async () => {
  server.answers['rpc.fn_my_partner_companies_j'] = refused
  const row = { row_key: 'A-1', updated_at: '2026-12-24T00:00:00Z' } as EditRow['row']
  const start = { row, data: { CODE: 'A-1', PORT: 'EGALY' }, tenant: 'o1' }
  const part = await partOf(Window, { start, canWrite: false, showCompany: false })
  expect(part.text()).toContain('LAST CHANGED')
  expect([part.button('SAVE'), part.button('DELETE')]).toEqual([undefined, undefined])
  expect(part.at.querySelector('input')?.disabled).toBe(true)
  expect(part.text()).toContain('Not allowed')
  delete server.answers['rpc.fn_my_partner_companies_j']
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('No linked external organizations yet')
  await part.leave()
})
