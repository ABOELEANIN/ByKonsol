// @vitest-environment jsdom
// Entry permits, goods outside for a time, approvals and fees of a zone, and the approvals of a transfer between two zones.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TransferPart } from '@/features/clearance/components/TransferPart'
import { waitsForFirst, type Transfer } from '@/features/clearance/lib/permit'
import { ZonesClient } from '@/features/zones/components/ZonesClient'
import { outsideState, rateOf, standing, type Register } from '@/features/zones/lib/register'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { backend } = vi.hoisted(() => ({ backend: { is: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T09:00:00Z') })
})
afterEach(async () => {
  await page?.leave()
  vi.useRealTimers()
})
const sent = (fn: string) => (server.last(`rpc.${fn}`, 'call') as { p: Record<string, unknown> }).p
const pick = async (heading: string, text: string) => {
  await page.fill(heading, text)
  await act(() => new Promise(done => setTimeout(done, 270)))
  const hit = [...page.at.querySelectorAll('[role=option]')].find(o => o.textContent?.startsWith(text))
  await act(async () => void hit?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
}

const HOME = {
  ...{ is_admin: true, on: true, periods: [], certificates: [], licences: [], unlicensed: [], rules: [] },
  sources: [{ id: 's1', module: 'EZN', regulation: 'Law 1', article: '40' }],
  lots: [{ regime: 'ECONOMIC_ZONE', item_code: 'YARN', lot_no: 'L1', left: 9, uom: 'KGM' }],
}
const NOTHING: Register = {
  ...{ may: true, is_admin: true, today: '2027-01-01' },
  ...{ entries: [], approvals: [], outside: [], fees: [], due: [] },
}
const FULL: Register = {
  ...NOTHING,
  entries: [
    {
      ...{ id: 'e1', permit_no: 'EP-1', authority: 'Zone', issued_on: '2026-12-01', last_day: '2026-12-31' },
      ...{ paper: null, note: null, ended_why: null, shipments: ['S-1'] },
      goods: [{ item_code: 'YARN', quantity: 100, uom: 'KGM', used: 60 }],
    },
    {
      ...{ id: 'e2', permit_no: 'EP-2', authority: 'Zone', issued_on: '2026-12-01', last_day: '2027-12-31' },
      ...{ paper: 'scan.pdf', note: null, ended_why: 'Used up', shipments: [], goods: [] },
    },
  ],
  approvals: [
    {
      ...{ id: 'a1', kind: 'GOODS', approval_no: 'AP-1', authority: 'Zone', item_code: 'DYE', shipment: null },
      ...{ granted_on: '2026-12-01', valid_until: null, paper: null, note: null, undone_why: null, by: 'Mona' },
    },
    {
      ...{ id: 'a2', kind: 'LEAVE', approval_no: 'AP-2', authority: 'Zone', item_code: null, shipment: 'S-2' },
      ...{ granted_on: '2026-12-01', valid_until: '2027-02-01', paper: 'x', note: null, undone_why: 'Wrong', by: null },
    },
  ],
  outside: [
    {
      ...{ id: 'o1', item_code: 'YARN', lot_no: 'L1', qty: 40, uom: 'KGM', purpose: 'REPAIR', holder: 'Workshop' },
      ...{ out_on: '2026-12-01', last_day: '2026-12-20', paper_no: 'OUT-1', note: null, undone_why: null, left: 10 },
      moves: [
        { id: 2, kind: 'BACK', qty: 30, moved_on: '2026-12-10', new_day: null, paper_no: 'B-1', undone_why: null },
        {
          ...{ id: 1, kind: 'NEW_DAY', qty: null, moved_on: '2026-12-09', new_day: '2026-12-20' },
          ...{ paper_no: 'N-1', undone_why: 'Typed wrong' },
        },
      ],
    },
    {
      ...{ id: 'o2', item_code: 'DYE', lot_no: null, qty: 4, uom: null, purpose: 'TEST', holder: 'Laboratory' },
      ...{ out_on: '2026-12-01', last_day: '2027-12-20', paper_no: 'OUT-2', note: null, undone_why: null, left: 4 },
      moves: [],
    },
  ],
  fees: [
    {
      ...{ id: 'f1', name: 'Entry fee', jurisdiction: 'EG', direction: 'IN', basis: 'VALUE', rate: 1 },
      ...{ currency: 'EGP', uom: null, least: 10, most: null, source_id: 's1', effective_from: '2026-01-01' },
      ...{ effective_to: null, note: null, regulation: 'Law 1', article: '40', verified_on: null },
    },
  ],
  due: [
    {
      ...{ declaration_id: 'd1', declaration_no: '46-1', direction: 'IMPORT', released_on: '2026-12-05' },
      ...{ fee: 'Entry fee', amount: 500, currency: 'EGP', confirmed: false },
    },
    {
      ...{ declaration_id: 'd2', declaration_no: null, direction: 'EXPORT', released_on: '2026-12-06' },
      ...{ fee: 'Exit fee', amount: null, currency: 'EGP', confirmed: true },
    },
  ],
}
const open = async (tab: string, register: unknown = FULL) => {
  server.answers['rpc.fn_ez_home'] = HOME
  server.answers['rpc.fn_ez_register'] = register
  server.answers['rpc.fn_bom_item_search'] = [{ item_code: 'YARN', name: 'Yarn' }]
  page = await partOf(ZonesClient, { zone: 'ECONOMIC_ZONE' as const })
  await page.press(tab)
}
const dialog = () => page.at.querySelector('[role=dialog]')

describe('the papers of an economic zone', () => {
  it('asks only the set of its own kind of zone', async () => {
    await open('ENTRY PERMITS')
    expect(page.text()).toContain('ECONOMIC ZONES')
    expect(server.calls.filter(c => c.on.startsWith('rpc.fn_zone_'))).toEqual([])
  })

  it('says why nothing can be read, and what is not there yet', async () => {
    await open('ENTRY PERMITS', { error: { message: 'Not allowed' } })
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_ez_register'] = { ...NOTHING, may: false, is_admin: false }
    await page.press('TRY AGAIN')
    for (const [tab, none] of [
      ['ENTRY PERMITS', 'No entry permits yet.'],
      ['GOODS OUTSIDE', 'No goods are outside.'],
      ['APPROVALS', 'No approvals yet.'],
      ['FEES', 'No fees yet.'],
    ]) {
      await page.press(tab)
      expect(page.text()).toContain(none)
    }
    for (const add of ['+ NEW ENTRY PERMIT', '+ GOODS LEAVE', '+ NEW APPROVAL', '+ NEW FEE'])
      expect(page.button(add)).toBeUndefined()
  })

  it('shows what a permit has used, and keeps a new one with its goods only', async () => {
    await open('ENTRY PERMITS')
    for (const said of ['YARN · 60 / 100 KGM', 'S-1', 'Last day is over', 'Ended', 'Used up'])
      expect(page.text()).toContain(said)
    await page.press('+ NEW ENTRY PERMIT')
    await page.fill('PERMIT NUMBER', 'EP-3')
    await page.fill('ZONE AUTHORITY', 'Zone')
    await page.fill('ISSUED ON', '2027-01-01')
    await page.fill('LAST DAY', '2027-03-01')
    await pick('GOODS', 'YARN')
    await page.fill('QUANTITY', '5')
    await page.press('+ GOODS')
    await page.press('SAVE')
    expect(sent('fn_ez_entry_save')).toMatchObject({
      permit_no: 'EP-3',
      goods: [{ item_code: 'YARN', quantity: '5' }],
    })
    expect(dialog()).toBeNull()
  })

  it('a permit opens with its goods, loses a line, and is ended with a reason', async () => {
    await open('ENTRY PERMITS')
    await page.press('EDIT')
    expect(page.box('QUANTITY').value).toBe('100')
    await page.press('REMOVE')
    await page.press('SAVE')
    expect(sent('fn_ez_entry_save')).toMatchObject({ id: 'e1', goods: [] })
    await page.press('END')
    await page.type('Used up', '[aria-label="Reason"]')
    await page.press('END')
    expect(sent('fn_ez_entry_save')).toEqual({ id: 'e1', action: 'END', note: 'Used up' })
  })

  it('keeps an approval for goods, and takes one back', async () => {
    await open('APPROVALS')
    for (const said of ['Goods that the licence does not name', 'Transfer: the goods leave this zone', 'S-2', 'Wrong'])
      expect(page.text()).toContain(said)
    await page.press('+ NEW APPROVAL')
    await page.fill('FOR WHAT', 'MOVEMENT')
    await page.fill('APPROVAL NUMBER', 'AP-9')
    await page.fill('ZONE AUTHORITY', 'Zone')
    await pick('GOODS', 'YARN')
    await page.fill('SHIPMENT', 'S-9')
    await page.press('SAVE')
    expect(sent('fn_ez_approval_save')).toMatchObject({
      ...{ kind: 'MOVEMENT', approval_no: 'AP-9', item_code: 'YARN', shipment: 'S-9', granted_on: '2027-01-01' },
    })
    await page.press('TAKE BACK')
    await page.type('Wrong goods', '[aria-label="Reason"]')
    await page.press('TAKE BACK')
    expect(sent('fn_ez_approval_save')).toEqual({ id: 'a1', note: 'Wrong goods' })
  })

  it('goods leave from a lot, and come back in parts', async () => {
    await open('GOODS OUTSIDE')
    expect(page.text()).toContain('LATE')
    await page.press('+ GOODS LEAVE')
    await pick('GOODS', 'YARN')
    await page.fill('LOT', 'L1')
    await page.fill('QUANTITY', '3')
    await page.fill('WHY', 'REPAIR')
    await page.fill('WHO HAS THE GOODS', 'Workshop')
    await page.fill('BACK BY', '2027-02-01')
    await page.fill('NUMBER OF THE PAPER', 'OUT-9')
    await page.press('SAVE')
    expect(sent('fn_ez_outside_save')).toMatchObject({
      ...{ action: 'OUT', item_code: 'YARN', lot_no: 'L1', qty: '3', purpose: 'REPAIR', day: '2027-01-01' },
    })
    await page.press('SHOW')
    expect(page.text()).toContain('30 · 2026-12-10 · B-1')
    expect(page.text()).toContain('2026-12-20 · 2026-12-09 · N-1')
    expect(page.button('SAVE')?.disabled).toBe(true)
    await page.fill('QUANTITY', '10')
    await page.fill('NUMBER OF THE PAPER', 'B-2')
    await page.press('SAVE')
    expect(sent('fn_ez_outside_save')).toMatchObject({ id: 'o1', action: 'BACK', qty: '10', paper_no: 'B-2' })
    await page.fill('WHAT HAPPENED', 'NEW_DAY')
    await page.fill('NEW LAST DAY', '2027-04-01')
    await page.press('SAVE')
    expect(sent('fn_ez_outside_save')).toMatchObject({ action: 'NEW_DAY', last_day: '2027-04-01' })
    await page.fill('WHAT HAPPENED', 'STAYED')
    expect(page.box('CUSTOMS DECLARATION').value).toBe('B-2')
    await page.press('CLOSE')
    expect(page.text()).not.toContain('30 · 2026-12-10 · B-1')
  })

  it('a fee names its law, and an amount without a confirmed law says so', async () => {
    await open('FEES')
    for (const said of ['1 %', 'Law 1 · 40', 'Not confirmed', '500 EGP', 'Goods that go out', 'Confirmed'])
      expect(page.text()).toContain(said)
    await page.press('EDIT')
    expect(page.box('NAME OF THE FEE').value).toBe('Entry fee')
    await page.press('CANCEL')
    await page.press('+ NEW FEE')
    await page.fill('NAME OF THE FEE', 'Weight fee')
    await page.fill('WORKED OUT ON', 'UNIT')
    await page.fill('UNIT', 'KG')
    await page.fill('AMOUNT', '0.5')
    await page.fill('DIRECTION', 'BOTH')
    await page.fill('LEGAL SOURCE', 's1')
    await page.fill('VALID FROM', '2027-01-01')
    await page.press('SAVE')
    expect(sent('fn_ez_fee_save')).toMatchObject({ basis: 'UNIT', uom: 'KG', rate: '0.5', direction: 'BOTH' })
  })
})

describe('where a paper stands', () => {
  it('holds until its last day, and goods until they are back', () => {
    page = undefined as never
    expect([
      standing(null, 'x', false),
      standing('2026-01-01', '2026-01-02', false),
      standing(null, 'x', true),
    ]).toEqual(['HOLDS', 'LATE', 'ENDED'])
    const o = { left: 1, last_day: '2026-01-05', undone_why: null }
    expect(outsideState(o, '2026-01-05')).toBe('OUTSIDE')
    expect(outsideState(o, '2026-01-06')).toBe('LATE')
    expect(outsideState({ ...o, left: 0 }, '2026-01-06')).toBe('CLOSED')
    expect(outsideState({ ...o, undone_why: 'x' }, '2026-01-06')).toBe('TAKEN BACK')
    expect(rateOf({ basis: 'UNIT', rate: 2, currency: 'USD', uom: 'KG' })).toBe('2 USD / KG')
    expect(rateOf({ basis: 'DECLARATION', rate: 25, currency: 'EGP', uom: null })).toBe('25 EGP')
  })
})

describe('a transfer between two zones', () => {
  const given = { id: 'x1', no: 'TA-1', authority: 'GAFI', granted_on: '2026-12-01', valid_until: null, paper: null }
  const transfer: Transfer = {
    kind: 'FREE_TO_ECONOMIC',
    steps: [
      { zone: 'FREE_ZONE', what: 'LEAVE', authority: 'GAFI', approval: null },
      { zone: 'ECONOMIC_ZONE', what: 'ENTER', authority: 'SCZONE', approval: null },
    ],
  }
  const opened = (t: Transfer | null, save = vi.fn()) =>
    ({
      file: { transfer: t, facts: { submitted: false } },
      ...{ home: { may_prepare: true }, busy: false, approveTransfer: save },
    }) as unknown as Parameters<typeof TransferPart>[0]['m']

  it('the zone that the goods leave comes first', async () => {
    const save = vi.fn()
    page = await partOf(TransferPart, { m: opened(transfer, save) })
    expect(page.text()).toContain('Transfer from a free zone to an economic zone')
    expect(page.text()).toContain('The zone that the goods leave approves first.')
    await page.fill('APPROVAL NUMBER', 'TA-1')
    await page.fill('GIVEN ON', '2026-12-30')
    await page.press('SAVE THE APPROVAL')
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ no: 'TA-1', authority: 'GAFI', zone: 'FREE_ZONE', what: 'LEAVE' }),
    )
  })
  it('then the next one opens, and an old approval says so', async () => {
    const [first, second] = transfer.steps
    const next: Transfer = { ...transfer, steps: [{ ...first, approval: { ...given, late: true } }, second] }
    expect([waitsForFirst(next, 0), waitsForFirst(next, 1), waitsForFirst(transfer, 1)]).toEqual([false, false, true])
    page = await partOf(TransferPart, { m: opened(next) })
    expect(page.text()).toContain('NO LONGER VALID')
    expect(page.text()).not.toContain('approves first')
    await page.leave()
    page = await partOf(TransferPart, { m: opened(null) })
    expect(page.text()).toBe('')
  })
})
