// @vitest-environment jsdom
// Cards of the settings that used to disappear when they could not be read, the way of entering orders that is used then, and
// the question before a file of a good is removed.
import type { FunctionComponent } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const { flash, client } = vi.hoisted(() => ({ flash: vi.fn(), client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { FilesSection } from '@/features/items/components/setup/DetailsTabParts'
import FxSchedule from '@/features/master-data/components/FxSchedule'
import NavStartPages from '@/features/navigation/components/NavStartPages'
import { useOrderEntryMode } from '@/features/orders/components/OrderEntry'

const NO = { error: { message: 'Not allowed' } }
beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
})
const db = (given: Record<string, unknown>) => {
  const fake = fakeDb(given)
  client.db = fake.db
  return fake
}

describe('exchange rates', () => {
  it('says why the switch is not there, and shows it when it can be read', async () => {
    const { answers } = db({ 'rpc.fn_fx_schedule_get': NO })
    const card = await partOf(FxSchedule, {})
    expect(card.text()).toContain('Not allowed')
    answers['rpc.fn_fx_schedule_get'] = {
      enabled: true,
      last_ok_at: null,
      rate_date: '2026-12-22',
      kept: null,
    }
    await card.press('TRY AGAIN')
    expect(card.text()).toContain('2026-12-22')
    expect(card.text()).not.toContain('Not allowed')
  })

  it('is not shown to a person who may not set it', async () => {
    db({ 'rpc.fn_fx_schedule_get': null })
    expect((await partOf(FxSchedule, {})).text()).toBe('')
  })
})

it('the start pages say why they are not there, and are read again', async () => {
  const { answers } = db({ 'rpc.fn_nav_start_get': NO })
  const card = await partOf(NavStartPages, { items: [], flash })
  expect(card.text()).toContain('Not allowed')
  answers['rpc.fn_nav_start_get'] = [{ scope: '*', href: '/my-map' }]
  await card.press('TRY AGAIN')
  expect(card.text()).toContain('START PAGE AFTER SIGN-IN')
})

describe('the way of entering orders', () => {
  it('is that of the organization and the kind of order', async () => {
    db({ 'rpc.fn_order_entry_get': { po_mode: 'MANUAL', so_mode: 'SOURCE' } })
    expect((await screenOf(() => useOrderEntryMode('c1', 'PO', flash))).now.is.source).toBe(false)
    expect((await screenOf(() => useOrderEntryMode('c1', 'SO', flash))).now.is.manual).toBe(false)
    expect(flash).not.toHaveBeenCalled()
  })

  it('that cannot be read is told', async () => {
    db({ 'rpc.fn_order_entry_get': NO })
    const { now } = await screenOf(() => useOrderEntryMode('c1', 'PO', flash))
    expect(now.is.mode).toBe('BOTH')
    expect(flash).toHaveBeenCalledWith('Not allowed', false)
  })
})

it('a file of a good is removed only after a yes', async () => {
  const sure = vi.spyOn(window, 'confirm').mockReturnValue(false)
  const { calls, db: fake } = db({ 'rpc.fn_itemx_file_remove': null })
  const removed = () => calls.filter(c => c.on === 'rpc.fn_itemx_file_remove').length
  const file = { id: 'f1', file_kind: 'PHOTO', file_name: 'yarn.jpg', storage_path: 'c1/items/x/yarn.jpg' }
  const part = await partOf(FilesSection as unknown as FunctionComponent, {
    ...{ supabase: fake as unknown as Db, tenant: 'c1', d: { files: [file] }, meta: { can_write: true }, flash },
    code: 'YARN',
    onChanged: () => {},
  })
  await part.unfold()
  await part.press('REMOVE')
  expect([sure.mock.calls.length, removed()]).toEqual([1, 0])
  sure.mockReturnValue(true)
  await part.press('REMOVE')
  expect(removed()).toBe(1)
})
