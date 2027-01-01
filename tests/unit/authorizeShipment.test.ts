// @vitest-environment jsdom
// Customs authorizes an import before its booking, and what an export can do (docs/adr/0097).
import { beforeEach, expect, it, vi } from 'vitest'
import AuthorizeCard from '@/features/shipments/components/detail/AuthorizeCard'
import ExportChancesCard from '@/features/shipments/components/detail/ExportChancesCard'
import { changedOf, checkWords, mayGive, type Authorization } from '@/features/shipments/lib/authorize'
import { settles, type Chances } from '@/features/shipments/lib/exportChances'
import { storeOf, type Next } from '@/features/shipments/lib/next'
import { stepName } from '@/features/steps/lib/steps'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/shipments/s1' }))

const waits: Authorization = {
  ...{ state: 'WAITS', changed: null, open: true, as: 'CUSTOMS_TEAM', history: [] },
  checks: [
    { code: 'ACID_NUMBER', ok: 'YES', what: '1234567890123456789' },
    { code: 'GOODS_VALUE', ok: 'LOOK', what: 'Pumps' },
  ],
}
const given: Authorization = {
  ...{ ...waits, state: 'GIVEN' },
  history: [
    {
      ...{ id: 'a1', as: 'LOGISTICS_TEAM', by: 'Sam', at: '2026-12-29T08:00:00Z', reason: 'Customs is on leave' },
      ...{ ended: null, ended_why: null, changed: null },
    },
  ],
}
let calls: ReturnType<typeof fakeDb>
const card = async (authorization: Authorization | null, answer: unknown = given) => {
  calls = fakeDb({ 'rpc.fn_shipment_authorize': answer })
  now.db = calls.db
  const page = await partOf(AuthorizeCard, { shipmentId: 's1', authorization })
  await page.unfold()
  return page
}
const sent = () => calls.last('rpc.fn_shipment_authorize', 'call')
beforeEach(() => document.body.replaceChildren())

it('something that is missing stops it, something to look at does not', () => {
  expect(mayGive(waits)).toBe(true)
  expect(mayGive({ ...waits, checks: [{ code: 'HS_CODE', ok: 'NO', what: 'Pumps' }] })).toBe(false)
  expect(mayGive({ ...waits, as: null })).toBe(false)
  expect(mayGive({ ...waits, open: false })).toBe(false)
  expect(mayGive(given)).toBe(false)
  expect(checkWords({ code: 'HS_CODE', ok: 'NO', what: null })).toBe('Goods without an HS code')
  expect(checkWords({ code: 'NEW_ONE', ok: 'NO', what: null })).toBe('NEW_ONE')
  expect(changedOf(['site', 'acid', 'new'])).toEqual(['Factory or warehouse', 'ACID', 'new'])
  expect(changedOf(null)).toEqual([])
})

it('Customs authorizes with one press', async () => {
  const page = await card(waits)
  expect(page.text()).toContain('Pumps')
  await page.press('AUTHORIZE THIS SHIPMENT')
  expect(sent()).toEqual({ p: { shipment: 's1', action: 'GIVE_IT', reason: '' } })
  expect(page.text()).toContain('Authorized. The booking can be requested.')
  expect(page.text()).toContain('Logistics, instead of Customs')
})

it('a manager says why, and takes it back with a reason', async () => {
  const page = await card({ ...waits, as: 'LOGISTICS_TEAM' })
  expect(page.button('AUTHORIZE THIS SHIPMENT')?.disabled).toBe(true)
  await page.type('Customs is on leave', 'textarea')
  await page.press('AUTHORIZE THIS SHIPMENT')
  expect(sent()).toMatchObject({ p: { reason: 'Customs is on leave' } })
  await page.press('TAKE THE AUTHORIZATION BACK')
  expect(page.button('TAKE IT BACK')?.disabled).toBe(true)
  await page.press('CANCEL')
  await page.press('TAKE THE AUTHORIZATION BACK')
  await page.type('Wrong vendor', 'textarea')
  await page.press('TAKE IT BACK')
  expect(sent()).toEqual({ p: { shipment: 's1', action: 'END', reason: 'Wrong vendor' } })
})

it('says what changed and when it ended, and nothing for a shipment that needs none', async () => {
  const ended = { ...given.history[0], ended: '2026-12-30T08:00:00Z', ended_why: 'Wrong vendor', changed: ['hs'] }
  const page = await card({ ...given, state: 'CHANGED', changed: ['quantity'], as: null, history: [ended] })
  expect(page.text()).toContain('Quantity')
  expect(page.text()).toContain('Wrong vendor')
  expect(page.text()).toContain('HS code')
  expect(page.button('AUTHORIZE THIS SHIPMENT')).toBeUndefined()
  expect((await card(null)).text()).toBe('')
})

it('an export shows its agreement, the origin and what it settles', async () => {
  const chances: Chances = {
    ...{ country: 'DE', agreement: 'EU-Egypt' },
    goods: [
      {
        item: 'A',
        name: 'Pumps',
        quantity: 5,
        uom: 'PCS',
        recipe: true,
        origin: [{ scheme: 'EUR1', ok: true, on: '2026-12-01' }],
      },
      { item: 'B', name: null, quantity: 5, uom: 'PCS', recipe: false, origin: [] },
    ],
    settle: [{ item: 'M', name: 'Steel', uom: 'KG', regime: 'DRAWBACK', needed: 50, have: 20, last_day: '2027-03-01' }],
  }
  const page = await partOf<{ chances: Chances | null }>(ExportChancesCard, { chances })
  await page.unfold()
  for (const word of ['EU-Egypt', 'EUR1', 'Qualifies', 'not checked yet', 'Without a recipe', '20 / 20 KG'])
    expect(page.text()).toContain(word)
  expect(settles({ ...chances.settle[0], needed: 5 })).toBe(5)
  await page.show({ chances: { ...chances, agreement: null, settle: [] } })
  expect(page.text()).toContain('No trade agreement')
  expect(page.text()).toContain('No open temporary admission')
  await page.show({ chances: null })
  expect(page.text()).toBe('')
})

it('the warehouse works on the second end of an import, and reminders have names', () => {
  const unload = { kind: 'UNLOAD', state: 'OPEN' }
  expect(storeOf({ kind: 'CUSTOMS', unload } as Next)).toBe(unload)
  expect(storeOf(unload as Next)).toBe(unload)
  expect(stepName({ kind: 'REMIND', step: 'AUTHORIZE_IMPORT' })).toBe('Authorize the import before its booking')
  expect(stepName({ kind: 'REMIND', step: 'NEW' })).toBe('NEW')
  expect(stepName({ kind: 'BACK', step: 'HS' })).toBe('Correct the data that Customs sent back')
})
