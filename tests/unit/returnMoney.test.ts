// @vitest-environment jsdom
// The money of a return (docs/adr/0117): what the goods are worth, and the credit or debit notes.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import ReturnMoneyCard from '@/features/shipments/components/detail/ReturnMoney'
import { noteForm, openWorth, type ReturnMoney, type ReturnNote, tooMuch } from '@/features/shipments/lib/returnMoney'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))

const note: ReturnNote = {
  ...{ id: 'n1', kind: 'CREDIT', no: 'CN-1', on: '2026-12-30', amount: 40, currency: 'USD', note: 'Two boxes' },
  ...{ settled_on: null, settled_how: null, settled_ref: null, by: 'Mona', removed: null },
}
const money = (own: Partial<ReturnMoney> = {}): ReturnMoney => ({
  ...{ side: 'VENDOR', party: 'Mill', state: 'SETTLE', today: '2027-01-01', may: true },
  ...{ worth: [{ currency: 'USD', amount: 100.5, noted: 40 }], notes: [note] },
  ...own,
})
let calls: ReturnType<typeof fakeDb>
const show = async (answer: unknown, more: Record<string, unknown> = {}) => {
  calls = fakeDb({ 'rpc.fn_return_money': answer, ...more })
  now.db = calls.db
  return partOf(ReturnMoneyCard, { shipmentId: 's1' })
}
const sent = () => (calls.last('rpc.fn_return_note_save', 'call') as { p: Record<string, unknown> }).p
beforeEach(() => document.body.replaceChildren())

it('a new note starts with what no note covers yet', () => {
  expect(noteForm(money())).toMatchObject({ amount: '60.5', currency: 'USD', kind: 'CREDIT', on: '2027-01-01' })
  expect(noteForm(money({ worth: [{ currency: 'EUR', amount: 5, noted: 5 }] }))).toMatchObject({
    amount: '',
    currency: 'EUR',
  })
  expect(noteForm(money({ worth: [] }))).toMatchObject({ amount: '', currency: '' })
  expect(openWorth({ currency: 'USD', amount: 0.3, noted: 0.1 })).toBe(0.2)
})

it('says when the notes are more than the goods are worth, or in another currency', () => {
  expect(tooMuch(money())).toBe(false)
  expect(tooMuch(money({ worth: [{ currency: 'USD', amount: 10, noted: 40 }] }))).toBe(true)
  expect(tooMuch(money({ notes: [{ ...note, currency: 'EUR' }] }))).toBe(true)
  expect(tooMuch(money({ notes: [{ ...note, currency: 'EUR', removed: 'Wrong' }] }))).toBe(false)
})

it('a person enters a note, pays it and removes a wrong one', async () => {
  const page = await show(money())
  expect(page.text()).toContain('the vendor owes the money')
  expect(page.text()).toContain('100.50 USD')
  expect(page.text()).toContain('60.50 USD')
  expect(page.text()).toContain('Not paid or set off yet')
  await page.press('+ CREDIT OR DEBIT NOTE')
  await page.fill('NUMBER OF THE NOTE', 'CN-2')
  await page.press('SAVE')
  expect(sent()).toMatchObject({ shipment: 's1', action: 'ADD', no: 'CN-2', amount: '60.5', currency: 'USD' })
  await page.press('PAID OR SET OFF')
  await page.fill('NUMBER OF THE PAYMENT', 'TT-5')
  await page.press('SAVE')
  expect(sent()).toMatchObject({ id: 'n1', action: 'SETTLE', how: 'PAID', ref: 'TT-5', on: '2027-01-01' })
  await page.press('REMOVE')
  await page.type('Wrong return', '[aria-label=Reason]')
  await page.press('REMOVE')
  expect(sent()).toEqual({ id: 'n1', action: 'REMOVE', why: 'Wrong return', shipment: 's1' })
  await page.leave()
})

it('why a note was refused stays in its window', async () => {
  const page = await show(money({ notes: [] }), {
    'rpc.fn_return_note_save': { error: { message: 'A note with this number is there already' } },
  })
  await page.press('+ CREDIT OR DEBIT NOTE')
  await page.press('SAVE')
  expect(page.at.querySelectorAll('[role=alert]')).toHaveLength(1)
  await act(async () => page.button('CANCEL')?.click())
  await page.leave()
})

it('shows paid and removed notes, and no buttons to a person who only sees', async () => {
  const paid: ReturnNote = { ...note, id: 'n2', settled_on: '2026-12-31', settled_how: 'OFFSET', settled_ref: 'INV-9' }
  const page = await show(
    money({ side: 'CUSTOMER', state: 'DONE', may: false, notes: [paid, { ...note, note: null, removed: 'Twice' }] }),
  )
  expect(page.text()).toContain('your organization owes the money')
  expect(page.text()).toContain('Set off against another invoice')
  expect(page.text()).toContain('2026-12-31 · INV-9')
  expect(page.text()).toContain('Twice')
  expect(page.button('+ CREDIT OR DEBIT NOTE')).toBeUndefined()
  await page.leave()
  const none = await show(null)
  expect(none.text()).toBe('')
})
