// @vitest-environment jsdom
// The logistics and compliance modules of an organization: what each needs, and what keeps one on.
import { afterEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const client = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import ModuleSettings from '@/features/customs/components/Compliance'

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
  page = await partOf(ModuleSettings, {})
  await page.unfold()
}
afterEach(() => page.leave())

it('modules that cannot be read are told, not hidden', async () => {
  await open(NO)
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Not allowed')
  server.answers['rpc.fn_modules_get'] = list(true)
  await page.press('TRY AGAIN')
  await page.unfold()
  expect(page.text()).toContain('Drawback')
})

it('one card holds the groups of modules, each with its own modules', async () => {
  await open({ ...list(true), flows: [{ code: 'FIN', name: 'Foreign inbound', enabled: true }] })
  const cards = [...page.at.querySelectorAll('section section')].map(card => [
    card.querySelector('button')?.textContent,
    ...[...card.querySelectorAll('[role=switch]')].map(x => x.getAttribute('aria-label')),
  ])
  expect(page.at.querySelectorAll('section:not(section section)')).toHaveLength(1)
  expect(page.at.querySelector('button')?.textContent).toBe('MODULE SETTINGS')
  expect(cards).toEqual([
    ['LOGISTICS MODULES', 'Foreign inbound'],
    ['CUSTOMS MODULES', 'Customs', 'Drawback', 'Later'],
    ['COMPLIANCE MODULES', 'Zones'],
  ])
})

it('nobody else sees the card', async () => {
  await open({ ...list(true), can_edit: false })
  expect(page.text()).toBe('')
})

it('the Portal Super Admin reads and changes the organization that was picked', async () => {
  server = fakeDb({ 'rpc.fn_modules_get': list(false), 'rpc.fn_module_save': list(true) })
  client.db = server.db
  page = await partOf<{ company?: string }>(ModuleSettings, { company: 'o2' })
  await page.unfold()
  expect(server.last('rpc.fn_modules_get', 'call')).toEqual({ p_company: 'o2' })
  await page.press('Customs')
  expect(server.last('rpc.fn_module_save', 'call')).toEqual({ p_code: 'CST', p_on: true, p_company: 'o2' })
})

it('a refused change leaves the switch as it was, and a saved one is told to the other parts of the page', async () => {
  const changed = vi.fn()
  window.addEventListener('byk-modules-changed', changed)
  await open(list(false))
  server.answers['rpc.fn_module_save'] = NO
  await page.press('Customs')
  expect(page.text()).toContain('Not allowed')
  expect(changed).not.toHaveBeenCalled()
  server.answers['rpc.fn_module_save'] = list(true)
  await page.press('Customs')
  expect(server.last('rpc.fn_module_save', 'call')).toEqual({ p_code: 'CST', p_on: true })
  expect(changed).toHaveBeenCalledTimes(1)
  window.removeEventListener('byk-modules-changed', changed)
})

const flow = (code: string, enabled: boolean) => ({ code, name: `Flow ${code}`, enabled })
const flows = (on: string[], more: object = {}) => ({
  ...{ can_edit: true, flows: ['FIN', 'FOU', 'LIN', 'LOU'].map(c => flow(c, on.includes(c))) },
  modules: [
    {
      code: 'CST',
      name: 'Customs',
      enabled: false,
      base: true,
      group: null,
      needs: ['FIN', 'FOU', 'LIN', 'LOU'],
      level: 'CORE',
    },
    {
      code: 'EZN',
      name: 'Economic zone',
      enabled: false,
      base: false,
      group: 1,
      needs: ['FIN', 'FOU', 'LIN', 'LOU', 'CST'],
      level: 'OUTSIDE',
    },
  ],
  ...more,
})
const FOUR = ['FIN', 'FOU', 'LIN', 'LOU']

it('a module brings what it needs along, after a question', async () => {
  await open(flows(['FIN']))
  expect(page.text()).toContain('Core for this company')
  expect(page.text()).toContain('Not usual for this company')
  await page.press('Customs')
  expect(page.text()).toContain('CST also needs FOU, LIN, LOU. Switch them on too?')
  await page.press('CANCEL')
  expect(page.text()).not.toContain('also needs')
  expect(server.last('rpc.fn_module_save', 'call')).toBeUndefined()
  server.answers['rpc.fn_module_save'] = flows(FOUR)
  await page.press('Customs')
  await page.press('SWITCH THEM ON')
  expect(server.last('rpc.fn_module_save', 'call')).toEqual({ p_code: 'CST', p_on: true, p_with_needs: true })
})

it('a logistics module with open work stays on, and the work is listed', async () => {
  const work = [{ kind: 'SHIPMENTS', n: 12, refs: 'A-1, A-2' }]
  server = fakeDb({
    'rpc.fn_modules_get': flows(FOUR),
    'rpc.fn_module_save': flows(FOUR, { open: { code: 'LIN', work } }),
  })
  client.db = server.db
  page = await partOf(ModuleSettings, {})
  await page.unfold()
  await page.press('Flow LIN')
  expect(server.last('rpc.fn_module_save', 'call')).toEqual({ p_code: 'LIN', p_on: false })
  expect(page.text()).toContain('LIN stays on until this work is finished or cancelled:')
  expect(page.text()).toContain('Shipments (12): A-1, A-2, …')
})
