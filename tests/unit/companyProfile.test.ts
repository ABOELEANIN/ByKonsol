// @vitest-environment jsdom
// The company profile: one form, one save, and reminders that stop nothing. A shipment carries one capacity of it.
import { afterEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const client = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import CompanyProfile from '@/features/company/components/CompanyProfile'
import {
  formOf,
  reminders,
  resting,
  withCapacity,
  withDays,
  withStructure,
  withType,
} from '@/features/company/lib/companyProfile'
import type { CompanyLists } from '@/features/company/lib/companyLists'
import type { Profile } from '@/features/company/lib/companyProfile'
import { CapacityLine } from '@/features/shipments/components/detail/CapacityLine'

const LISTS: CompanyLists = {
  types: [{ code: 'TRD', name: 'Trading Company', capacities: ['ITR', 'ETP'] }],
  capacities: [
    { code: 'IPD', name: 'Import for Production', way: 'IN', registers: [] },
    { code: 'ITR', name: 'Import for Trading', way: 'IN', registers: ['IMPORTERS'] },
    { code: 'ETP', name: 'Export of Third-Party Products', way: 'OUT', registers: ['EXPORTERS'] },
  ],
  structures: [
    { code: 'SAE', name: 'Joint Stock Company', capital: false },
    { code: 'LLC', name: 'Limited Liability Company', capital: true },
  ],
}
const REGIMES = [
  { code: 'MNLD', side: 'MAINLAND', name: 'General' },
  { code: 'PUFZ', side: 'FREE_ZONE', name: 'Public free zone' },
]
const NOBODY: Profile = {
  ...{ egypt: true, org_type: null, regime: 'MNLD', zone: null, licence: null, capacities: [], capacity_days: {} },
  ...{ legal_structure: null, legal_structure_other: null },
  ...{ importers_no: null, importers_until: null, exporters_no: null, exporters_until: null },
}
let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
afterEach(() => page?.leave())
async function open(profile: unknown, props: { company?: string } = {}) {
  server = fakeDb({
    ...{ 'rpc.fn_company_profile_get': profile, 'rpc.fn_company_lists': LISTS, 'rpc.fn_operating_regimes': REGIMES },
    'rpc.fn_company_profile_save': { modules: [] },
  })
  client.db = server.db
  page = await partOf<{ company?: string }>(CompanyProfile, props)
  await page.unfold()
}

it('a business proposes its capacities only to a company that chose none', () => {
  const empty = formOf(NOBODY)
  expect(withType(empty, 'TRD', LISTS).capacities).toEqual(['ITR', 'ETP'])
  expect(withType(withCapacity(empty, 'IPD'), 'TRD', LISTS).capacities).toEqual(['IPD'])
  expect(withCapacity(withCapacity(empty, 'IPD'), 'IPD').capacities).toEqual([])
  expect(withStructure({ ...empty, legal_structure_other: 'Branch' }, 'SAE').legal_structure_other).toBe('')
  expect(withStructure({ ...empty, legal_structure_other: 'Branch' }, '').legal_structure_other).toBe('Branch')
})

it('reminds of what the registers need, for the chosen capacities alone', () => {
  const f = { ...formOf(NOBODY), legal_structure: 'LLC' }
  const said = (more: Partial<typeof f>) => reminders({ ...f, ...more }, LISTS, '2026-12-31')
  expect(said({ capacities: ['IPD'] })).toEqual([])
  expect(said({ capacities: ['ITR'] })).toEqual([
    'Importing for trading needs the number of the importers register.',
    'The importers register asks this legal structure for a paid-up capital of at least EGP 2 million.',
  ])
  const joint = { capacities: ['ITR', 'ETP'], legal_structure: 'SAE', importers_no: '1', exporters_no: '2' }
  expect(said({ ...joint, importers_until: '2026-12-31' })).toEqual([])
  expect(said({ ...joint, exporters_until: '2026-12-30' })).toEqual([
    'The entry in the exporters register has expired.',
  ])
})

it('a capacity has a first and a last day, and rests outside them', async () => {
  const f = { ...formOf(NOBODY), capacities: ['IPD', 'ITR', 'ETP'] }
  const days = withDays(withDays(f, 'IPD', { to: '2026-12-30' }), 'ITR', { from: '2026-12-31', to: '2026-12-31' })
  expect(resting(days, '2026-12-31')).toEqual(['IPD'])
  expect(resting(days, '2026-12-30')).toEqual(['ITR'])
  await open({ ...NOBODY, capacities: ['IPD'] })
  expect(page.text()).not.toContain('New shipments are not offered')
  await page.fill('LAST DAY', '2020-01-01')
  expect(page.text()).toContain('New shipments are not offered these capacities today')
  await page.press('SAVE')
  expect(server.last('rpc.fn_company_profile_save', 'call')).toMatchObject({
    p: { capacity_days: { IPD: { from: '', to: '2020-01-01' } } },
  })
})

it('is saved in one press, for the organization that was picked, and told to the module cards', async () => {
  const told = vi.fn()
  window.addEventListener('byk-modules-changed', told)
  await open(NOBODY, { company: 'o2' })
  expect(page.button('SAVE')?.disabled).toBe(true)
  await page.fill('MAIN BUSINESS', 'TRD')
  await page.fill('OPERATING REGIME', 'PUFZ')
  await page.fill('NAME OF THE ZONE', 'Nasr City')
  await page.fill('LEGAL STRUCTURE', 'LLC')
  expect(page.text()).toContain('paid-up capital of at least EGP 2 million')
  await page.press('SAVE')
  expect(server.last('rpc.fn_company_profile_save', 'call')).toEqual({
    p_company: 'o2',
    p: expect.objectContaining({
      ...{ org_type: 'TRD', regime: 'PUFZ', zone: 'Nasr City', legal_structure: 'LLC', capacities: ['ITR', 'ETP'] },
    }),
  })
  expect(told).toHaveBeenCalledTimes(1)
  window.removeEventListener('byk-modules-changed', told)
})

it('a company of another country types its legal structure and has no Egyptian registers', async () => {
  await open({ ...NOBODY, egypt: false, capacities: ['ITR'] })
  await page.fill('LEGAL STRUCTURE', 'GmbH')
  expect(page.text()).not.toContain('OPERATING REGIME')
  expect(page.text()).not.toContain('REGISTER')
  server.answers['rpc.fn_company_profile_save'] = { error: { message: 'Not allowed' } }
  await page.press('SAVE')
  expect(page.text()).toContain('Not allowed')
})

it('nobody else sees the card, and a failure is told', async () => {
  await open(null)
  expect(page.text()).toBe('')
  await page.leave()
  await open({ error: { message: 'No connection' } })
  expect(page.text()).toContain('No connection')
})

const onShipment = async (now: object) => {
  server = fakeDb({ 'rpc.fn_shipment_capacity': now, 'rpc.fn_company_lists': LISTS })
  client.db = server.db
  page = await partOf(CapacityLine, { shipmentId: 's1' })
}
it('the Logistics team chooses the capacity of a shipment, and reads what the register lacks', async () => {
  await onShipment({ may: true, code: null, choices: ['IPD', 'ITR'], registers: [] })
  const now = { may: true, code: 'ITR', choices: ['IPD', 'ITR'] }
  server.answers['rpc.fn_shipment_capacity_save'] = { ...now, registers: [{ register: 'IMPORTERS', until: null }] }
  await page.type('ITR', 'select')
  expect(server.last('rpc.fn_shipment_capacity_save', 'call')).toEqual({ p_shipment: 's1', p_capacity: 'ITR' })
  expect(page.text()).toContain('The company profile has no number of the importers register.')
  server.answers['rpc.fn_shipment_capacity_save'] = { error: { message: 'Shipment not found' } }
  await page.type('IPD', 'select')
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Shipment not found')
})
it('others read it', async () => {
  await onShipment({
    may: false,
    code: 'IPD',
    choices: [],
    registers: [{ register: 'EXPORTERS', until: '2026-01-02' }],
  })
  expect(page.text()).toContain('IPD · Import for Production')
  expect(page.text()).toContain('expired on')
  expect(page.at.querySelector('select')).toBeNull()
})
