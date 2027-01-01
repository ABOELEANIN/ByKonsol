// @vitest-environment jsdom
// How and why goods leave the country, and the UCRD number before the booking (docs/adr/0099, 0100).
import { beforeEach, expect, it, vi } from 'vitest'
import { filtered, NO_FILTER, ofExport } from '@/features/customs/lib/clearance'
import { ScenarioLine } from '@/features/shipments/components/detail/ScenarioLine'
import { UcrdStatus } from '@/features/shipments/components/detail/UcrdStatus'
import type { Ucrd } from '@/features/shipments/lib/journey'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown, refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: now.refresh }) }))
let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown> = {}) => {
  calls = fakeDb(answers)
  now.db = calls.db
}
beforeEach(() => {
  db()
  document.body.replaceChildren()
})

const CHOICES = [
  { code: 'ERT', confirmed: true },
  { code: 'ETP', confirmed: false },
]
it('Logistics says why the goods leave, and reads what the broker still confirms', async () => {
  db({
    'rpc.fn_shipment_scenario': { may: true, code: null, choices: CHOICES },
    'rpc.fn_shipment_scenario_save': { may: true, code: 'ETP', choices: CHOICES },
  })
  const page = await partOf(ScenarioLine, { shipmentId: 's1' })
  expect(page.text()).not.toContain('customs broker still has to confirm')
  await page.type('ETP', 'select')
  expect(calls.last('rpc.fn_shipment_scenario_save', 'call')).toEqual({ p_shipment: 's1', p_scenario: 'ETP' })
  expect(page.text()).toContain('customs broker still has to confirm')
  expect(now.refresh).toHaveBeenCalled()
  calls.answers['rpc.fn_shipment_scenario_save'] = { error: { message: 'Not now' } }
  await page.type('ERT', 'select')
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Not now')
})
it('others read it, and a failure is told', async () => {
  db({ 'rpc.fn_shipment_scenario': { may: false, code: 'ERT', choices: CHOICES } })
  expect((await partOf(ScenarioLine, { shipmentId: 's1' })).text()).toContain('Return to Foreign Supplier')
  db({ 'rpc.fn_shipment_scenario': { may: false, code: null, choices: CHOICES } })
  expect((await partOf(ScenarioLine, { shipmentId: 's1' })).text()).toContain('Normal sale of own goods')
  db({ 'rpc.fn_shipment_scenario': { error: { message: 'No connection' } } })
  expect((await partOf(ScenarioLine, { shipmentId: 's1' })).text()).toContain('No connection')
})

const status = async (of: Ucrd, more: { asked?: boolean; may?: boolean } = {}) => {
  const onDone = vi.fn()
  const page = await partOf(UcrdStatus, { id: 's1', of, asked: false, may: true, onDone, ...more })
  return { page, onDone }
}
it('says how far the UCRD number is', async () => {
  const after = { ucrd: { no: null, status: 'WAITS_APPROVAL' } }
  db({ 'rpc.fn_booking_ucrd_status': after })
  const { page, onDone } = await status({ no: null, status: 'REQUESTED', status_on: '2027-01-01', tax: '100000001' })
  expect(page.text()).toContain('The UCRD number is requested.')
  expect(page.text()).toContain('100000001')
  expect(page.button('THE UCRD NUMBER IS REQUESTED')).toBeUndefined()
  await page.press('IT WAITS FOR AN APPROVAL')
  expect(calls.last('rpc.fn_booking_ucrd_status', 'call')).toEqual({ p_shipment: 's1', p_status: 'WAITS_APPROVAL' })
  expect(onDone).toHaveBeenCalledWith(after)
})
it('warns before a change of the number, and asks for a new request after it', async () => {
  const before = await status({ no: '1', status: 'ISSUED', again: false }, { asked: true })
  expect(before.page.text()).toContain('After a change of this number the carrier needs a new request.')
  expect(before.page.button('THE UCRD NUMBER IS CANCELLED')).toBeTruthy()
  const after = await status({ no: '2', again: true }, { asked: true })
  expect(after.page.text()).toContain('Request the booking again.')
  const reader = await status({ no: '2' }, { asked: true, may: false })
  expect(reader.page.at.querySelector('button')).toBeNull()
})

it('filters declarations and customs files by procedure and scenario', () => {
  const rows = [
    { regime: 'EXPORT', procedure: 'EAD', scenario: 'ETP' },
    { regime: 'EXPORT', procedure: 'EXF', scenario: null },
    { regime: 'HOME_USE', procedure: 'FNL', purposes: ['RAW'], treatments: ['STANDARD'] },
  ]
  expect(filtered(rows, NO_FILTER)).toHaveLength(3)
  expect(filtered(rows, { ...NO_FILTER, procedure: 'EAD' })).toEqual([rows[0]])
  expect(filtered(rows, { ...NO_FILTER, scenario: 'ETP' })).toEqual([rows[0]])
  expect(filtered(rows, { ...NO_FILTER, purpose: 'RAW', treatment: 'STANDARD' })).toEqual([rows[2]])
  expect(ofExport(rows[1], { procedure: 'EXF', scenario: 'ETP' })).toBe(false)
})
