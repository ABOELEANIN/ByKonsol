// @vitest-environment jsdom
// The statuses of a shipment on My MAP: Settings > SHIPMENT STATUS SETTINGS, and the dates on the page of a shipment.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StatusSettings from '@/features/my-map/components/StatusSettings'
import {
  applyStatuses,
  isUsed,
  lacking,
  leadTo,
  statusLook,
  takeAway,
  toKeep,
  type KeptStatus,
} from '@/features/my-map/lib/statuses'
import StatusDatesCard from '@/features/shipments/components/detail/StatusDatesCard'
import { statusDatesForm, statusDatesToSave } from '@/features/shipments/lib/statusDates'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const fake = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => fake.db }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))

const status = (code: string, part: Partial<KeptStatus> = {}): KeptStatus => ({
  ...{ code, name: null, color: null, planned: false, import: null, export: null, local: null },
  ...part,
})
const LIST = [
  status('BOOKED'),
  status('IN_TRANSIT', { planned: true, import: ['DEPARTURE'], export: ['DEPARTURE'], local: ['DEPARTURE'] }),
  status('CLEARED', { import: ['RELEASED'] }),
  status('DELIVERED', { import: ['DELIVERED', 'RECEIVED'], export: ['DELIVERED'], local: ['DELIVERED'] }),
]
const EVENTS = [
  { code: 'DEPARTURE', name: 'Departure' },
  { code: 'RELEASED', name: 'Released' },
  { code: 'GATE_OUT', name: 'Left the port' },
  { code: 'RECEIVED', name: 'Received' },
  { code: 'DELIVERED', name: 'Delivered' },
]
const importOf = (list: KeptStatus[], code: string) => list.find(s => s.code === code)?.import

describe('the rules', () => {
  afterEach(() => applyStatuses([]))

  it('the standard name and colour count until others were kept', () => {
    expect(statusLook('CLEARED')).toEqual({ label: 'Released', color: '#A3E635' })
    applyStatuses([status('CLEARED', { name: 'Free to go' })])
    applyStatuses(undefined)
    expect(statusLook('CLEARED')).toEqual({ label: 'Free to go', color: '#A3E635' })
    expect(statusLook('NEW_ONE').label).toBe('NEW_ONE')
  })

  it('a status without an event is not used in that flow; all begin as booked', () => {
    expect(isUsed('CLEARED', 'IMPORT')).toBe(true)
    applyStatuses([
      status('BOOKED'),
      status('CLEARED', { import: [] }),
      status('IN_TRANSIT', { export: ['DEPARTURE'] }),
    ])
    expect([isUsed('BOOKED', 'IMPORT'), isUsed('CLEARED', 'IMPORT'), isUsed('CLEARED')]).toEqual([true, false, false])
    expect([isUsed('IN_TRANSIT', 'IMPORT'), isUsed('IN_TRANSIT', 'EXPORT'), isUsed('IN_TRANSIT')]).toEqual([
      ...[false, true, true],
    ])
  })

  it('an event moves from one status to the other, only in its flow', () => {
    const moved = leadTo(LIST, 'import', 'CLEARED', 'RECEIVED')
    expect([importOf(moved, 'CLEARED'), importOf(moved, 'DELIVERED')]).toEqual([
      ['RELEASED', 'RECEIVED'],
      ['DELIVERED'],
    ])
    expect(leadTo(LIST, 'export', 'CLEARED', 'RECEIVED').find(s => s.code === 'CLEARED')?.export).toBeNull()
    expect(importOf(takeAway(LIST, 'import', 'CLEARED', 'RELEASED'), 'CLEARED')).toEqual([])
  })

  it('says what is missing, and does not keep what is the standard', () => {
    expect(lacking(LIST)).toBe('')
    expect(lacking(takeAway(LIST, 'export', 'DELIVERED', 'DELIVERED'))).toBe('The last status needs at least one event')
    expect(lacking([...LIST, status('ARRIVED', { color: 'red' })])).toBe('This is not a colour')
    const kept = toKeep([
      status('CLEARED', { name: ' Released ', color: '#a3e635' }),
      status('ARRIVED', { name: 'Here', color: '#000000' }),
    ])
    expect(kept.map(s => [s.name, s.color])).toEqual([
      [null, null],
      ['Here', '#000000'],
    ])
  })

  it('only the dates that were changed are saved', () => {
    const dates = [
      { code: 'RELEASED', name: 'Released', at: '2026-12-01T10:00:42Z' },
      { code: 'DELIVERED', name: 'Delivered', at: null },
    ]
    const form = statusDatesForm(dates)
    expect(statusDatesToSave(dates, form)).toEqual({})
    expect(statusDatesToSave(dates, { RELEASED: '', DELIVERED: '2026-12-02T09:00' })).toEqual({
      ...{ RELEASED: '', DELIVERED: new Date('2026-12-02T09:00').toISOString() },
    })
  })
})

describe('the card in Settings', () => {
  let page: Awaited<ReturnType<typeof partOf<object>>>
  let server: ReturnType<typeof fakeDb>
  const open = async (answers: Record<string, unknown> = {}) => {
    server = fakeDb({
      ...{ 'rpc.fn_shipment_statuses': LIST, 'rpc.fn_shipment_events': EVENTS },
      ...{ 'rpc.fn_shipment_statuses_save': (call: { value: { p_list: object } }) => call.value.p_list, ...answers },
    })
    fake.db = server.db
    page = await partOf(StatusSettings, {})
    await page.unfold()
  }
  const part = (name: string) => page.at.querySelector(`section[aria-label="${name}"]`)?.textContent
  const sent = () => (server.last('rpc.fn_shipment_statuses_save', 'call') as { p_list: KeptStatus[] }).p_list
  afterEach(() => page.leave())

  it('takes an event away, adds one, renames, and saves all statuses together', async () => {
    await open()
    expect(part('Released')).toContain('Released×')
    await page.press('Released×')
    expect(part('Released')).toContain('Switched off')
    await page.type('GATE_OUT', 'section[aria-label="Released"] select')
    expect(part('Released')).toContain('Left the port×')
    await page.type('Out of the port', 'section[aria-label="Released"] input:not([type=color])')
    await page.type('#ff0000', 'section[aria-label="Released"] input[type=color]')
    await act(async () => page.at.querySelector<HTMLButtonElement>('[role=switch]')?.click())
    await page.press('SAVE')
    expect(sent()).toHaveLength(4)
    expect(sent()[2]).toMatchObject({ name: 'Out of the port', color: '#FF0000', import: ['GATE_OUT'] })
    expect(sent()[1].planned).toBe(false)
    expect(page.text()).toContain('Saved')
    await page.press('STANDARD NAMES AND COLOURS')
    await page.press('SAVE')
    expect(sent()[2]).toMatchObject({ name: null, color: null, import: ['GATE_OUT'] })
  })

  it('cannot be saved while nothing leads to Delivered', async () => {
    await open()
    await page.press('Delivered×')
    await page.press('Received×')
    expect(page.button('SAVE')?.disabled).toBe(true)
    expect(page.at.querySelector('[role=alert]')?.textContent).toBe('The last status needs at least one event')
  })

  it('a refusal is said, and without an answer there is nothing to change', async () => {
    const no = { error: { message: 'Only the Portal Super Admin can change this' } }
    await open({ 'rpc.fn_shipment_statuses_save': no })
    await page.press('SAVE')
    expect(page.text()).toContain('Only the Portal Super Admin can change this')
    await page.leave()
    await open({ 'rpc.fn_shipment_events': { error: { message: 'Not reached' } } })
    expect(page.text()).toContain('Not reached')
    expect(page.at.querySelectorAll('input').length).toBe(0)
  })
})

describe('the card on the page of a shipment', () => {
  const dates = [{ code: 'RELEASED', name: 'Released', at: null }]
  let server: ReturnType<typeof fakeDb>
  beforeEach(() => {
    server = fakeDb({ 'rpc.fn_shipment_dates_save': [{ ...dates[0], at: '2026-12-02T09:00:00Z' }] })
    fake.db = server.db
  })

  it('saves a corrected date', async () => {
    const page = await partOf(StatusDatesCard, { shipmentId: 's1', dates })
    await page.unfold()
    await page.press('EDIT')
    await page.type('2026-12-02T09:00', 'input')
    await page.press('SAVE')
    expect(server.last('rpc.fn_shipment_dates_save', 'call')).toEqual({
      ...{ p_shipment: 's1', p_data: { RELEASED: new Date('2026-12-02T09:00').toISOString() } },
    })
    await page.leave()
  })

  it('is not there for a request, which has no such dates', async () => {
    const page = await partOf(StatusDatesCard, { shipmentId: 's1', dates: null })
    expect(page.text()).toBe('')
    await page.leave()
  })
})
