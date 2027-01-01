// @vitest-environment jsdom
// The eight statuses of a shipment (docs/adr/0096): what each shows, where it leads, and the card where the Portal Super Admin changes them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StatusValues from '@/features/my-map/components/StatusValues'
import {
  incomplete,
  newValue,
  shownAs,
  type StatusValue,
  tabOf,
  valuesToKeep,
} from '@/features/my-map/lib/statusValues'
import { EightStatuses } from '@/features/shipments/components/detail/EightStatuses'
import { groupsFor } from '@/features/shipments/lib/tabs'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const fake = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => fake.db }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))

const value = (code: string, part: Partial<StatusValue> = {}): StatusValue => ({
  ...{ code, area: 'COMMERCIAL', name: null, color: null, own: false, after: null, event: null },
  ...part,
})

describe('what a status shows', () => {
  it('the standard name until another was kept, and the number when not all stand there', () => {
    expect(shownAs({ area: 'CUSTOMS', code: 'CUS_INSPECTION', n: 1, of: 3 })).toMatchObject({
      ...{ label: 'Under inspection', part: { n: 1, of: 3 }, below: null },
    })
    expect(shownAs({ area: 'CUSTOMS', code: 'CUS_READY', name: 'To be filed', n: 1, of: 1 })).toMatchObject({
      ...{ label: 'To be filed', part: null },
    })
    expect(shownAs({ area: 'LOGISTICS', code: 'IN_TRANSIT' }).label).toBe('In transit')
    expect(shownAs({ area: 'CUSTOMS', code: 'NEW_ONE' }).label).toBe('NEW_ONE')
  })
  it('an own status stands above the one of the app', () => {
    const own = { name: 'Papers at the port' }
    expect(shownAs({ area: 'CUSTOMS', code: 'CUS_RELEASED', color: '#111111', own })).toMatchObject({
      ...{ label: 'Papers at the port', color: '#111111', below: 'Released' },
    })
  })
  it('every status leads to a tab that exists', () => {
    const all = groupsFor({ customs: true, costs: true, landed: true, more: true }, false).flatMap(g => g.tabs)
    const areas = 'COMMERCIAL LOGISTICS CUSTOMS REGULATORY FINANCIAL DELIVERY LIABILITY RECONCILIATION'.split(' ')
    for (const area of areas)
      for (const code of ['', 'CUS_READY', 'FIN_GUARANTEE'])
        expect(all.map(t => t.key)).toContain(tabOf({ area, code }))
    expect(tabOf({ area: 'CUSTOMS', code: 'CUS_READY' })).toBe('CST_READINESS')
    expect(tabOf({ area: 'CUSTOMS', code: 'CUS_RELEASED' })).toBe('DECLARATIONS')
  })
  it('shows all of them on the page, or nothing for a shipping request', async () => {
    const statuses = [
      { area: 'COMMERCIAL', code: 'COM_CONFIRMED' },
      { area: 'REGULATORY', code: 'REG_PENDING', who: 'GOEIC' },
    ]
    const page = await partOf(EightStatuses, { id: 's1', statuses })
    expect(page.text()).toContain('REGULATORYPendingGOEIC')
    expect(page.at.querySelector('[data-status=REG_PENDING]')?.getAttribute('href')).toBe('/shipments/s1?tab=APPROVALS')
    await page.leave()
    const none = await partOf(EightStatuses, { id: 's1', statuses: [] })
    expect(none.text()).toBe('')
    await none.leave()
  })
})

describe('what is kept', () => {
  it('not the standard, and no own status without its place and event', () => {
    const kept = valuesToKeep([value('COM_CONFIRMED', { name: ' Confirmed ', color: '#94a3b8' })])
    expect(kept[0]).toMatchObject({ name: null, color: null })
    expect(incomplete([newValue('CUSTOMS')])).toBe(true)
    expect(incomplete([{ ...newValue('CUSTOMS'), name: 'x', after: 'CUS_READY', event: 'ARRIVAL' }])).toBe(false)
  })
})

describe('the settings', () => {
  let page: Awaited<ReturnType<typeof partOf<React.ComponentProps<typeof StatusValues>>>>
  let server: ReturnType<typeof fakeDb>
  const LIST = [
    value('COM_CONFIRMED'),
    value('CUS_READY', { area: 'CUSTOMS' }),
    value('OWN_1', { ...{ area: 'CUSTOMS', own: true, name: 'Waiting' }, after: 'CUS_READY', event: 'ARRIVAL' }),
  ]
  beforeEach(() => {
    server = fakeDb({ 'rpc.fn_status_values': LIST, 'rpc.fn_status_values_save': LIST })
    fake.db = server.db
  })
  afterEach(() => page.leave())
  const open = async () => {
    const look = { import: null, export: null, local: null, name: null, color: null, planned: false }
    const logistics = [{ code: 'ARRIVED', ...look }]
    const props: React.ComponentProps<typeof StatusValues> = {
      logistics,
      events: [{ code: 'ARRIVAL', name: 'Arrival' }],
    }
    page = await partOf(StatusValues, props)
  }
  const sent = () => server.last('rpc.fn_status_values_save', 'call') as { p_area: string; p_list: StatusValue[] }

  it('renames a status of one area and sends that area only', async () => {
    await open()
    await page.type('Ordered', 'section[aria-label="Confirmed"] input:not([type=color])')
    await page.press('SAVE THESE STATUSES')
    expect(sent()).toMatchObject({ p_area: 'COMMERCIAL', p_list: [{ code: 'COM_CONFIRMED', name: 'Ordered' }] })
    expect(sent().p_list).toHaveLength(1)
  })
  it('adds an own status behind one of the app, and removes one', async () => {
    await open()
    await page.type('CUSTOMS', 'select')
    await page.press('REMOVE')
    await page.press('+ ADD A STATUS')
    const own = 'section[aria-label="Own status"]'
    await page.type('Papers at the port', `${own} input:not([type=color])`)
    await page.type('CUS_READY', `${own} select`)
    const event = page.at.querySelectorAll(`${own} select`)[1]
    event.id = 'event'
    await page.type('ARRIVAL', '#event')
    await page.press('SAVE THESE STATUSES')
    expect(sent().p_list).toHaveLength(2)
    expect(sent().p_list[1]).toMatchObject({
      name: 'Papers at the port',
      after: 'CUS_READY',
      event: 'ARRIVAL',
      own: true,
    })
  })
})
