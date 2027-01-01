// @vitest-environment jsdom
// The card where a manager chooses the modules of each user, and the menu lines that follow from it.
import { beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({ usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
import { moduleAllows } from '@/features/company/features'
import { UserModuleSettings } from '@/features/company/settings'

const answer = (off: string[], open: string[] = []) => ({
  can_edit: true,
  organizations: [{ id: 'o1', name: 'Nile Foods' }],
  organization: 'o1',
  modules: [
    { code: 'FIN', name: 'Foreign Inbound', family: 'FLOW' },
    { code: 'CST', name: 'Customs', family: 'COMPLIANCE' },
    { code: 'LCM', name: 'Landed Cost Management', family: 'COMPLIANCE' },
  ],
  users: [{ id: 'u1', name: 'A Buyer', role: 'stakeholder_user', off, open }],
})
const db = (given: Record<string, unknown>) => {
  const fake = fakeDb(given)
  client.db = fake.db
  return fake
}
beforeEach(() => {
  document.body.innerHTML = ''
})

it('switches a module off for one user, and says when steps are still assigned', async () => {
  db({ 'rpc.fn_user_modules_get': answer([], ['FIN']), 'rpc.fn_user_module_save': answer(['FIN'], ['FIN']) })
  const card = await partOf(UserModuleSettings, {})
  await card.unfold()
  expect(card.text()).toContain('ALL MODULES')
  await card.unfold()
  await card.press('Foreign Inbound, A Buyer')
  expect(card.text()).toContain('OFF: FIN')
  expect(card.text()).toContain('Saved. Steps of this module are still assigned to this person.')
})

it('without Customs only the modules of customs cannot be switched on', async () => {
  db({ 'rpc.fn_user_modules_get': answer(['CST']) })
  const card = await partOf(UserModuleSettings, {})
  await card.unfold()
  expect(card.button('Landed Cost Management, A Buyer')?.disabled).toBe(false)
  expect(card.button('Customs, A Buyer')?.disabled).toBe(false)
})

it('is not shown to who may not choose, and says why it cannot be read', async () => {
  const { answers } = db({ 'rpc.fn_user_modules_get': { can_edit: false } })
  expect((await partOf(UserModuleSettings, {})).text()).toBe('')
  answers['rpc.fn_user_modules_get'] = { error: { message: 'Not allowed' } }
  expect((await partOf(UserModuleSettings, {})).text()).toContain('Not allowed')
})

it('hides the pages of customs whose modules are all off', () => {
  expect(moduleAllows('/shipments', ['CST'])).toBe(true)
  expect(moduleAllows('/customs', ['CST'])).toBe(false)
  expect(moduleAllows('/customs/landed-cost', ['CST'])).toBe(true)
  expect(moduleAllows('/customs/economic-zones', ['CST'])).toBe(false)
  expect(moduleAllows('/customs/landed-cost', ['LCM'])).toBe(false)
  expect(moduleAllows('/customs/economic-zones', ['FZN'])).toBe(true)
  expect(moduleAllows('/customs/zones', ['FZN'])).toBe(false)
  expect(moduleAllows('/customs/ica', ['ICA'])).toBe(false)
  expect(moduleAllows('/customs/ida', ['IDA'])).toBe(false)
  expect(moduleAllows('/warehouse', ['LIN'])).toBe(true)
  expect(moduleAllows('/warehouse', ['LIN', 'LOU'])).toBe(false)
})
