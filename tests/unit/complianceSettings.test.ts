// @vitest-environment jsdom
// The logistics and compliance modules of an organization: what each needs, what keeps one on, and the operating regime.
import { afterEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const client = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import ComplianceSettings, { LogisticsSettings } from '@/features/customs/components/Compliance'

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
const REGIMES = [
  { code: 'GEN', side: 'MAINLAND', name: 'General' },
  { code: 'PUFZ', side: 'FREE_ZONE', name: 'Public free zone' },
]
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
  regime: { egypt: true, code: 'GEN', side: 'MAINLAND', zone: null, licence: null },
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
    'rpc.fn_operating_regimes': REGIMES,
    'rpc.fn_module_save': flows(FOUR, { open: { code: 'LIN', work } }),
  })
  client.db = server.db
  page = await partOf(LogisticsSettings, {})
  await page.unfold()
  await page.press('Flow LIN')
  expect(server.last('rpc.fn_module_save', 'call')).toEqual({ p_code: 'LIN', p_on: false })
  expect(page.text()).toContain('LIN stays on until this work is finished or cancelled:')
  expect(page.text()).toContain('Shipments (12): A-1, A-2, …')
})

it('the operating regime is saved with its zone, and only companies in Egypt have one', async () => {
  const zone = { egypt: true, code: 'PUFZ', side: 'FREE_ZONE', zone: 'Nasr City', licence: null }
  server = fakeDb({ 'rpc.fn_modules_get': flows(FOUR, { regime: zone }), 'rpc.fn_operating_regimes': REGIMES })
  client.db = server.db
  page = await partOf(LogisticsSettings, {})
  await page.unfold()
  expect(page.button('SAVE')?.disabled).toBe(true)
  await page.type('Alexandria', 'input[maxlength="200"]')
  server.answers['rpc.fn_operating_regime_save'] = flows(FOUR, { regime: { ...zone, zone: 'Alexandria' } })
  await page.press('SAVE')
  const sent = { p_company: null, p_regime: 'PUFZ', p_zone: 'Alexandria', p_licence: '' }
  expect(server.last('rpc.fn_operating_regime_save', 'call')).toEqual(sent)
  await page.leave()
  server.answers['rpc.fn_modules_get'] = flows(FOUR, { regime: { ...zone, egypt: false } })
  page = await partOf(LogisticsSettings, {})
  await page.unfold()
  expect(page.button('SAVE')).toBeUndefined()
})
