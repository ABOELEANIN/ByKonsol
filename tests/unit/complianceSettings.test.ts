// @vitest-environment jsdom
// The compliance modules of an organization: Customs first, the others only while it is on.
import { afterEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const client = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import ComplianceSettings from '@/features/customs/components/Compliance'

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
const list = (customs: boolean, drawback = false) => ({
  can_edit: true,
  modules: [
    { code: 'CST', name: 'Customs', enabled: customs, base: true, group: null },
    { code: 'DRW', name: 'Drawback', enabled: drawback, base: false, group: 1 },
    { code: 'QIZ', name: 'Zones', enabled: false, base: false, group: 2 },
    { code: 'NEW', name: 'Later', enabled: false, base: false, group: null },
  ],
})
const open = async (given: object) => {
  server = fakeDb({ 'rpc.fn_modules_get': given })
  client.db = server.db
  page = await partOf(ComplianceSettings, {})
  await page.unfold()
}
const off = (name: string) => page.button(name)?.disabled
afterEach(() => page.leave())

it('modules that cannot be read are told, not hidden', async () => {
  await open(NO)
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Not allowed')
  server.answers['rpc.fn_modules_get'] = list(true)
  await page.press('TRY AGAIN')
  await page.unfold()
  expect(page.text()).toContain('Drawback')
})

it('nobody else sees the card', async () => {
  await open({ ...list(true), can_edit: false })
  expect(page.text()).toBe('')
})

it('the Portal Super Admin reads and changes the organization that was picked', async () => {
  server = fakeDb({ 'rpc.fn_modules_get': list(false), 'rpc.fn_module_save': list(true) })
  client.db = server.db
  page = await partOf<{ company?: string }>(ComplianceSettings, { company: 'o2' })
  await page.unfold()
  expect(server.last('rpc.fn_modules_get', 'call')).toEqual({ p_company: 'o2' })
  await page.press('Customs')
  expect(server.last('rpc.fn_module_save', 'call')).toEqual({ p_code: 'CST', p_on: true, p_company: 'o2' })
})

it('the other modules wait for Customs, and a refused change leaves the switch as it was', async () => {
  const changed = vi.fn()
  window.addEventListener('byk-modules-changed', changed)
  await open(list(false))
  expect([off('Customs'), off('Drawback')]).toEqual([false, true])
  server.answers['rpc.fn_module_save'] = NO
  await page.press('Customs')
  expect(page.text()).toContain('Not allowed')
  expect(off('Drawback')).toBe(true)
  server.answers['rpc.fn_module_save'] = list(true)
  await page.press('Customs')
  expect(server.last('rpc.fn_module_save', 'call')).toEqual({ p_code: 'CST', p_on: true })
  expect(off('Drawback')).toBe(false)
  expect(changed).toHaveBeenCalledTimes(1)
  window.removeEventListener('byk-modules-changed', changed)
})
