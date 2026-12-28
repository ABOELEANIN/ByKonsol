// @vitest-environment jsdom
// The guided upgrade after its first step, and the page where the Logistics Manager answers a connection request.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const client = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { GuidedUpgrade } from '@/features/company/components/GuidedUpgrade'
import { useMakePortal } from '@/features/company/components/useMakePortal'
import type { Company } from '@/features/company/lib/companies'
import type { Role } from '@/features/company/lib/people'
import { ConnectionsClient } from '@/features/connections'
import { relationText, statusText, type Connection } from '@/features/connections/lib/connection'

const NO = { error: { message: 'Not allowed' } }
const modules = (can_edit: boolean) => ({
  can_edit,
  modules: [{ code: 'CST', name: 'Customs', enabled: false, base: true, group: null }],
})
let server: ReturnType<typeof fakeDb>
const flash = vi.fn()
const onChanged = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  server = fakeDb({
    'rpc.fn_upgrade_plan': { temporary: false, listed_by: [], request: null, connections: [] },
    'rpc.fn_modules_get': modules(false),
  })
  client.db = server.db
})

const customer: Company = {
  ...{ id: 'o1', name: 'Nile Foods', tax_id: '1', country_code: 'EG', company_type: 'customer', is_active: true },
}
/** The window of a Portal Customer whose set-up goes on. */
async function setup(viewerRole: Role = 'super_admin') {
  const now = {} as { is: ReturnType<typeof useMakePortal> }
  const Screen = () => {
    now.is = useMakePortal({ flash, onChanged })
    return GuidedUpgrade({ m: now.is, viewerId: 'me', viewerRole })
  }
  const page = await partOf(Screen, {})
  await act(async () => now.is.start(customer))
  return { page, now }
}

it('goes on with the Logistics Manager, who may also be chosen later', async () => {
  const { page, now } = await setup()
  expect(now.is.step).toBe(2)
  expect(page.text()).toContain('This organization has no people yet')
  expect(page.text()).toContain('Without a Logistics Manager nobody')
  await page.press('SKIP FOR NOW')
  expect(page.text()).toContain('Its Logistics Manager switches the modules on in Settings.')
  expect(page.button('Customs')?.disabled).toBe(true)
  await page.press('BACK')
  expect(now.is.step).toBe(2)
  await page.press('CLOSE')
  expect(onChanged).toHaveBeenCalledWith('o1')
  expect(page.text()).toBe('')
  await page.leave()
})

it('the Portal Super Admin switches the modules of that organization on', async () => {
  server.answers['rpc.fn_modules_get'] = modules(true)
  server.answers['rpc.fn_module_save'] = modules(true)
  const { page } = await setup()
  await page.press('SKIP FOR NOW')
  await page.press('Customs')
  expect(server.last('rpc.fn_module_save', 'call')).toEqual({ p_code: 'CST', p_on: true, p_company: 'o1' })
  await page.leave()
})

it('says when there is nothing to connect, and when the plan can not be read', async () => {
  const { page, now } = await setup()
  await act(async () => now.is.go(4))
  expect(page.text()).toContain('there is nothing to connect')
  expect(page.button('ANSWER AS ITS LOGISTICS MANAGER')).toBeUndefined()
  server.answers['rpc.fn_upgrade_plan'] = NO
  await page.press('BACK')
  await page.press('NEXT')
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_upgrade_plan'] = { connections: [{ id: 'c', name: 'Delta', status: 'pending' }] }
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('WAITING')
  server.answers['rpc.fn_act_as_manager_start'] = NO
  await page.press('ANSWER AS ITS LOGISTICS MANAGER')
  expect(server.last('rpc.fn_act_as_manager_start', 'call')).toEqual({ p_customer: 'o1' })
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  await page.press('DONE')
  expect(now.is.open).toBe(false)
  await page.leave()
})

const connection = (more: Partial<Connection> = {}): Connection => ({
  ...{ id: 'c1', status: 'pending', relation: 'VENDOR', direction: 'incoming', company: 'Delta', tax_id: '7' },
  ...{ country: 'EG', requested_at: '2026-12-28T10:00:00Z', decided_at: null, note: null, can_decide: true },
  ...more,
})

it('a request is accepted with a message, and a refusal is told', async () => {
  server.answers['rpc.fn_connections_mine'] = NO
  const page = await partOf(ConnectionsClient, {})
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_connections_mine'] = [connection()]
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('WAITS FOR YOUR ANSWER')
  await page.type(' Welcome ')
  await page.press('ACCEPT')
  expect(server.last('rpc.fn_connection_decide', 'call')).toEqual({ p_id: 'c1', p_approve: true, p_note: 'Welcome' })
  expect(page.text()).toContain('Connection accepted')
  server.answers['rpc.fn_connection_decide'] = NO
  await page.press('DECLINE')
  expect(server.last('rpc.fn_connection_decide', 'call')).toMatchObject({ p_approve: false })
  expect(page.text()).toContain('Not allowed')
  await page.leave()
})

it('a declined request can still be accepted; nothing is asked where nothing can be answered', async () => {
  server.answers['rpc.fn_connections_mine'] = [
    connection({ status: 'rejected', note: 'Not yet' }),
    connection({ id: 'c2', direction: 'outgoing', can_decide: false }),
  ]
  const page = await partOf(ConnectionsClient, {})
  expect(page.text()).toContain('“Not yet”')
  expect(page.button('DECLINE')).toBeUndefined()
  expect([...page.at.querySelectorAll('button')].filter(b => b.textContent === 'ACCEPT')).toHaveLength(1)
  await page.leave()
  server.answers['rpc.fn_connections_mine'] = []
  const empty = await partOf(ConnectionsClient, {})
  expect(empty.text()).toContain('No connections yet')
  await empty.leave()
})

it('the words of a connection', () => {
  const words = (more: Partial<Connection>) => [statusText(connection(more)), relationText(connection(more))]
  expect(words({ direction: 'outgoing' })).toEqual([
    'WAITS FOR THEIR ANSWER',
    'Your organization asked for this connection.',
  ])
  expect(words({ status: 'approved', relation: 'CUSTOMER' })).toEqual([
    'CONNECTED',
    'It has your organization as a customer.',
  ])
  expect(words({ status: 'rejected', relation: 'BROKER' })[1]).toMatch(/logistics provider/)
  expect(words({ relation: null })[1]).toMatch(/an external organization/)
})
