// @vitest-environment jsdom
// Guarantees and claims, and the inbox of the legal registry, as a person uses them.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { ClaimsClient } from '@/features/claims/components/ClaimsClient'
import type { Claim, Guarantee, Home, Money } from '@/features/claims/lib/claims'
import { GiveLinks, Inbox } from '@/features/platform/components/legal/LegalInbox'

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
beforeEach(() => void vi.restoreAllMocks())
afterEach(() => page.leave())

const sent = (fn: string) => (server.last(`rpc.${fn}`, 'call') as { p: Record<string, unknown> }).p
const count = (on: string) => server.calls.filter(c => c.on === on).length
/** Fills the box in the field with this heading. */
const fill = async (heading: string, value: string) => {
  const box = [...page.at.querySelectorAll('input,select,textarea')].find(b =>
    document.getElementById(b.getAttribute('aria-labelledby') || '')?.textContent?.startsWith(heading),
  )
  if (!box) throw new Error(`No box "${heading}"`)
  box.setAttribute('data-now', '')
  await page.type(value, '[data-now]')
  box.removeAttribute('data-now')
}
const labelled = (label: string, value: string) => page.type(value, `[aria-label="${label}"]`)
const cells = () => [...page.at.querySelectorAll('td')].map(td => td.textContent)

const MONEY: Money = {
  ...{ currency: 'EGP', suspended: 900, suspended_unknown: 2, guaranteed: 1000, guarantee_used: 700 },
  ...{
    guarantee_expired: 100,
    duty_paid: 50,
    home_back: 0,
    home_claimed: 0,
    duty_back: 40,
    duty_claimed: 30,
    not_sent: 20,
    pending: 10,
  },
  ...{ outstanding: 5, received: 3, refused: 0 },
}
const GUARANTEE: Guarantee = {
  ...{ id: 'g1', guarantee_no: 'LG-1', kind: 'BANK', issuer: 'First Bank', scheme: 'TAD', currency: 'EGP' },
  ...{ amount: 1000, issued_on: '2025-01-01', expires_on: '2025-12-31', last_day: '2025-12-31', note: null, used: 700 },
  ...{ beneficiary: 'Alexandria customs', renew_on: '2025-12-01', charges: 12.5, covers: ['DUTY', 'VAT'], papers: [] },
  ...{ ended_on: null, ended_how: null, replaced_with: null },
  moves: [
    {
      ...{ id: 11, kind: 'USE', amount: 700, new_expiry: null, moved_on: '2025-02-01', reference: 'R1', note: 'first' },
      ...{
        declaration_id: 'd1',
        declaration_no: 'ICD-1',
        reversed: false,
        component: 'DUTY',
        change: null,
        other: null,
      },
    },
    {
      ...{ id: 12, kind: 'EXTEND', amount: null, new_expiry: '2025-12-31', moved_on: '2025-03-01', reference: null },
      ...{
        note: null,
        declaration_id: null,
        declaration_no: null,
        reversed: true,
        component: null,
        change: null,
        other: null,
      },
    },
  ],
}
const PLAIN = { addition: '', deduction: '', adjust_rule: '', trademark_id: '', trademark_pct: '' }
const CLAIM: Claim = {
  ...{ id: 'c1', module: 'DRW', claim_no: 'DRW-1', programme: null, authority: null, authority_ref: null },
  ...{ currency: 'EGP', status: 'PART_APPROVED', submitted_on: null, due_on: '2027-01-05', source_id: 's1' },
  ...{ note: null, prepared_by: null, claimed: 100, approved: 60, rejected: 10, received: 20, written_off: 5 },
  recognised: 0,
  lines: [
    {
      ...{ declaration_line_id: 'l1', basis: null, rate_pct: null, amount: 100, declaration_no: 'ICD-1' },
      ...{ line_no: 1, item_code: 'YARN', description: null, addition: 0, deduction: 0, adjust_rule: null },
      ...{ trademark_id: null, trademark_pct: null, trademark: null },
    },
  ],
  events: [
    {
      ...{ id: 21, action: 'DECIDE', to_status: 'PART_APPROVED', amount: 60, rejected: 10, happened_on: '2026-12-01' },
      ...{ reference: 'D-7', note: null, by: 'Mona', reversed: false },
    },
  ],
  files: [
    {
      ...{ id: 31, kind: 'RECEIPT', file_name: 'receipt.pdf', storage_path: 'o1/claims/c1/1_receipt.pdf' },
      ...{ size_bytes: 2_500_000, added_on: '2026-12-02', by: 'Mona', removed_why: null },
    },
    {
      ...{ id: 32, kind: 'LETTER', file_name: 'old.pdf', storage_path: 'o1/claims/c1/1_old.pdf' },
      ...{ size_bytes: null, added_on: '2026-12-01', by: null, removed_why: 'wrong year' },
    },
  ],
}
const HOME: Home = {
  ...{
    on: { CST: true, DRW: true, EDF: true, FNL: true, TAD: true },
    two_people: true,
    me: 'u1',
    organization: 'o1',
    is_admin: true,
  },
  notice_days: [30, 7, 1],
  ...{ guarantees: [GUARANTEE], claims: [CLAIM], money: [MONEY] },
  ...{ programmes: [], trademarks: [], trademark_rates: [] },
  deadlines: [
    { kind: 'GUARANTEE', what: 'LG-1', due: '2025-12-31', days_left: -3, told_on: '2025-12-24' },
    { kind: 'CLAIM', what: 'DRW-1', due: '2027-01-05', days_left: 12, told_on: null },
  ],
  sources: [
    {
      ...{ id: 's1', module: 'DRW', jurisdiction: 'EG', authority: 'Customs', regulation: 'Law X', article: '9' },
      ...{ says: 'Duty may come back', url: 'https://example.com/law', effective_from: null, effective_to: null },
      ...{ evidence: 'OFFICIAL', verified_on: null, review_on: null, note: null },
    },
  ],
}
const DRW = [
  {
    ...{ line_id: 'l1', declaration_no: 'ICD-1', line_no: 1, item_code: 'YARN', description: null, currency: 'EGP' },
    ...{ paid: 400, last_day: null, share_used: 0.5, share_proven: 0.5, entitled: 200, claimed: 150 },
  },
  {
    ...{ line_id: 'l2', declaration_no: 'ICD-2', line_no: 1, item_code: null, description: null, currency: 'EGP' },
    ...{ paid: 90, last_day: '2027-02-01', share_used: 0, share_proven: 0, entitled: 0, claimed: 0 },
  },
]
const EXPORT = {
  ...{ trademark_pct: null, trademark_id: null },
  ...{ line_no: 1, item_code: 'SHIRT', description: null, quantity: 5, uom: 'EA', currency: 'USD' },
}
const EDF = [
  { ...EXPORT, line_id: 'e1', declaration_no: 'ECD-1', status: 'RELEASED', value: 1000, claimed: { FAIRS: 400 } },
  { ...EXPORT, line_id: 'e2', declaration_no: 'ECD-2', status: 'RELEASED', value: null, claimed: {} },
  { ...EXPORT, line_id: 'e3', declaration_no: 'ECD-3', status: 'DRAFT', value: 7, claimed: {} },
]
const PAY = [
  {
    ...{ declaration_id: 'd1', declaration_no: 'ICD-1', regime: 'HOME_USE', status: 'RELEASED', paid_on: null },
    ...{ payment_ref: null, currency: 'EGP', suspended: false },
    lines: [
      { line_id: 'l1', line_no: 1, item_code: 'YARN', description: 'Cotton', duty_estimate: 410, duty_paid: null },
      { line_id: 'l3', line_no: 2, item_code: null, description: null, duty_estimate: null, duty_paid: null },
    ],
  },
  {
    ...{ declaration_id: 'd2', declaration_no: null, regime: 'TEMPORARY', status: 'RELEASED', paid_on: null },
    ...{ payment_ref: null, currency: 'EGP', suspended: true, lines: [] },
  },
]
const lines = (call: { value: unknown }) => ({ PAY, DRW, EDF })[(call.value as { p_kind: 'PAY' }).p_kind]

async function open(tab?: string, home: Partial<Home> | typeof NO = {}, given: Record<string, unknown> = {}) {
  server = fakeDb({
    'rpc.fn_rcv_home': 'error' in home ? home : { ...HOME, ...home },
    'rpc.fn_rcv_lines': lines,
    ...given,
  })
  client.db = server.db
  page = await partOf(ClaimsClient, {})
  if (tab) await show(tab)
}
/** Opens a tab; some are fetched only then */
async function show(tab: string) {
  await page.press(tab)
  await act(() => vi.dynamicImportSettled())
}

describe('guarantees and claims', () => {
  it('says why nothing can be shown, and asks again', async () => {
    await open(undefined, NO)
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_rcv_home'] = HOME
    await page.press('TRY AGAIN')
    expect(page.text()).not.toContain('Not allowed')
    // 900 suspended, 700 guaranteed, of which 100 ended: 300 has no guarantee
    expect(page.text()).toContain('SUSPENDED WITHOUT A GUARANTEE300.00')
    expect(page.text()).toContain('Lots without a value: 2')
    expect(cells()).toEqual(expect.arrayContaining(['Guarantee ends', 'OVERDUE', 'Claim', '12']))
  })

  it('keeps what is on the screen when a later answer is refused', async () => {
    await open()
    server.answers['rpc.fn_rcv_home'] = NO
    await page.press('Two people for every claim')
    expect(server.last('rpc.fn_rcv_setting_save', 'call')).toEqual({ p_two_people: false })
    expect(page.text()).toContain('Not allowed')
    expect(page.text()).toContain('DEADLINES')
  })

  it('says that there is nothing yet, and what to switch on first', async () => {
    const none = { money: [], deadlines: [], claims: [], guarantees: [], sources: [], is_admin: false }
    await open(
      undefined,
      { ...none, on: { CST: true, DRW: false, EDF: false, FNL: false, TAD: false } },
      { 'rpc.fn_rcv_lines': [] },
    )
    expect(page.text()).toContain('No guarantees, claims or suspended duty yet.')
    await show('GUARANTEES')
    expect(page.text()).toContain('No guarantees yet.')
    await page.press('CLAIMS')
    expect(page.text()).toContain('Switch on Drawback or Export support in Settings')
    await page.press('PAID DUTY')
    expect(page.text()).toContain('No import declaration is lodged yet.')
    await show('LEGAL SOURCES')
    expect(page.text()).toContain('No legal sources yet.')
    expect(page.button('+ NEW SOURCE')).toBeUndefined()
  })

  it('says when a last day was told, and keeps on which days a message is wanted', async () => {
    await open()
    expect(cells()).toContain('2025-12-24')
    expect(page.button('SAVE')?.disabled).toBe(true)
    await fill('SEND A MESSAGE', '7, soon')
    expect(page.text()).toContain('Enter days from 0 to 365')
    expect(page.button('SAVE')?.disabled).toBe(true)
    await fill('SEND A MESSAGE', '14 2')
    await page.press('SAVE')
    expect(server.last('rpc.fn_last_day_setting_save', 'call')).toEqual({ p_days: [14, 2] })
    // an empty box is a choice: no messages
    await fill('SEND A MESSAGE', '')
    await page.press('SAVE')
    expect(server.last('rpc.fn_last_day_setting_save', 'call')).toEqual({ p_days: [] })
  })

  it('a guarantee is changed with what it has, and a refused save keeps the window', async () => {
    await open('GUARANTEES', {}, { 'rpc.fn_rcv_guarantee_save': NO })
    expect(page.text()).toContain('Expired')
    expect(cells()).toContain('300.00')
    await page.press('EDIT')
    await fill('AMOUNT', '1500')
    await page.press('SAVE')
    expect(sent('fn_rcv_guarantee_save')).toMatchObject({ id: 'g1', amount: '1500', kind: 'BANK', note: '' })
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_rcv_guarantee_save'] = 'g1'
    await page.press('SAVE')
    expect(page.text()).not.toContain('EDIT GUARANTEE')
    await page.press('+ NEW GUARANTEE')
    await fill('GUARANTEE NUMBER', 'LG-2')
    await page.press('SAVE')
    expect(sent('fn_rcv_guarantee_save')).toMatchObject({ id: '', guarantee_no: 'LG-2', currency: 'EGP' })
  })

  it('shows a change that waits for a second person; only the one who prepared it takes it back', async () => {
    const waits = { id: 'w1', kind: 'RELEASE', amount: 50, mine: true, by: 'Sara' }
    await open('GUARANTEES', { guarantees: [{ ...GUARANTEE, waits }] })
    expect(page.text()).toContain('Waits for a second person')
    expect(page.text()).toContain('50.00 · Sara')
    expect(page.button('USE OR RELEASE')).toBeUndefined()
    await page.press('TAKE BACK')
    expect(sent('fn_rcv_guarantee_step')).toEqual({ id: 'w1', action: 'TAKE_BACK' })
    await page.leave()
    await open('GUARANTEES', { guarantees: [{ ...GUARANTEE, waits: { ...waits, amount: null, mine: false } }] })
    expect(page.button('TAKE BACK')).toBeUndefined()
    expect(page.at.querySelector('a[href="/approvals"]')).not.toBeNull()
    await page.leave()
    // the Portal Super Admin takes the own change back or approves it
    await open('GUARANTEES', { guarantees: [{ ...GUARANTEE, waits: { ...waits, own_ok: true } }] })
    expect(page.button('TAKE BACK')).toBeDefined()
    expect(page.at.querySelector('a[href="/approvals"]')).not.toBeNull()
  })

  it('a use names its declaration; an extension asks for the new last day instead', async () => {
    await open('GUARANTEES')
    await page.press('USE OR RELEASE')
    await fill('AMOUNT', '20')
    await fill('IMPORT DECLARATION', 'd1')
    await page.press('SAVE')
    expect(sent('fn_rcv_guarantee_move_save')).toMatchObject({
      ...{ guarantee_id: 'g1', kind: 'USE', amount: '20', declaration_id: 'd1' },
    })
    await page.press('USE OR RELEASE')
    await fill('WHAT', 'EXTEND')
    expect(page.text()).not.toContain('IMPORT DECLARATION')
    await fill('NEW LAST DAY', '2027-12-31')
    await page.press('SAVE')
    expect(sent('fn_rcv_guarantee_move_save')).toMatchObject({ kind: 'EXTEND', new_expiry: '2027-12-31', amount: '' })
  })

  it('a guarantee is claimed, gets another amount or is replaced, and says what it covers', async () => {
    const other = { ...GUARANTEE, id: 'g2', guarantee_no: 'LG-2', covers: null, moves: [], used: 0 }
    const old: Guarantee = { ...other, id: 'g3', guarantee_no: 'LG-3', ended_on: '2026-01-01', ended_how: 'REPLACED' }
    const gone: Guarantee = { ...old, id: 'g4', guarantee_no: 'LG-4', ended_how: 'CANCELLED' }
    await open('GUARANTEES', { guarantees: [GUARANTEE, other, { ...old, replaced_with: 'LG-2' }, gone] })
    expect(page.text()).toContain('Replaced')
    expect(page.text()).toContain('Given back')
    const moved = () => sent('fn_rcv_guarantee_move_save')
    await page.press('USE OR RELEASE')
    // only what the guarantee covers can be chosen
    expect(page.box('THE AMOUNT STANDS FOR').textContent).not.toContain('Other charges')
    await fill('WHAT', 'CLAIM')
    expect(page.text()).toContain('It pays nothing here')
    await fill('AMOUNT', '30')
    await fill('THE AMOUNT STANDS FOR', 'VAT')
    await page.press('SAVE')
    expect(moved()).toMatchObject({ guarantee_id: 'g1', kind: 'CLAIM', amount: '30', component: 'VAT' })
    await page.press('USE OR RELEASE')
    await fill('WHAT', 'AMEND')
    await fill('NEW AMOUNT', '900')
    await page.press('SAVE')
    expect(moved()).toMatchObject({ kind: 'AMEND', amount: '900' })
    await page.press('USE OR RELEASE')
    await fill('WHAT', 'REPLACE')
    expect(page.box('THE NEW GUARANTEE').textContent).toBe('ChooseLG-2 · 1,000.00 EGP')
    await fill('THE NEW GUARANTEE', 'g2')
    await page.press('SAVE')
    expect(moved()).toMatchObject({ kind: 'REPLACE', other_id: 'g2' })
    await page.press('EDIT')
    await page.press('VAT')
    await page.press('Other charges')
    await page.press('SAVE')
    expect(sent('fn_rcv_guarantee_save')).toMatchObject({ covers: ['DUTY', 'CHARGE'] })
    await page.press('HISTORY')
    expect(cells().some(c => c?.includes('Duty'))).toBe(true)
    expect(page.text()).toContain('No papers yet.')
  })

  it('export money is written down and taken back, and expected support stays an estimate', async () => {
    const receipt = { id: 5, amount: 60, received_on: '2026-12-01', reference: 'S-1', note: null, reverses_id: null }
    const abroad = {
      ...{ declaration_id: 'x1', declaration_no: 'ECD-1', released_on: '2026-11-01', currency: 'USD', to: 'KE' },
      ...{ value: 100, received: 60, received_pct: 60, receipts: [{ ...receipt, reversed: false }] },
    }
    const maybe = {
      ...{ programme: 'Fairs', confirmed: false, apply_by: null, declaration_no: 'ECD-1', line_no: 1, goods: 'Shirts' },
      ...{
        released_on: '2026-11-01',
        currency: 'EGP',
        open_value: 5000,
        rate_pct: 4,
        several: true,
        expected: 300,
        trademark_pct: 2,
        ...{ local_pct: 40, local_share: 62.5 },
      },
      missing: null,
    }
    const expected = [
      ...[maybe, { ...maybe, line_no: 2, expected: 100, missing: 'MONEY' }],
      ...[
        { ...maybe, line_no: 3, expected: 70, missing: 'LATE' },
        { ...maybe, line_no: 4, open_value: null, expected: null, missing: 'VALUE', local_share: null },
      ],
    ]
    const more = { 'rpc.fn_edf_forecast': { exports: [abroad], expected } }
    await open('EXPORT MONEY & EXPECTED SUPPORT', {}, more)
    await vi.waitFor(() => expect(page.text()).toContain('Nothing missing: 300.00 EGP')) // the tab is fetched first
    expect(page.text()).toContain('All together: 400.00 EGP')
    expect(page.text()).toContain('Not enough money came in from abroad yet')
    expect(page.text()).toContain('Not confirmed')
    await page.press('+ MONEY RECEIVED')
    await fill('AMOUNT', '40')
    await fill('NUMBER OF THE PAPER OF THE BANK', 'S-2')
    await page.press('SAVE')
    expect(sent('fn_export_receipt_save')).toMatchObject({ declaration_id: 'x1', amount: '40', reference: 'S-2' })
    await page.press('HISTORY')
    await page.press('REVERSE')
    await labelled('Reason', 'another export')
    await page.press('REVERSE')
    expect(sent('fn_export_receipt_save')).toEqual({ reverses_id: 5, note: 'another export' })
  })

  it('declarations that cannot be read are not shown as an empty list', async () => {
    await open('GUARANTEES', {}, { 'rpc.fn_rcv_lines': NO })
    await page.press('USE OR RELEASE')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_rcv_lines'] = PAY
    await page.press('TRY AGAIN')
    expect(page.text()).not.toContain('Not allowed')
    expect(page.text()).toContain('ICD-1 · HOME_USE')
  })

  it('a movement is taken back with a reason, never without one', async () => {
    await open('GUARANTEES')
    await page.press('HISTORY')
    expect(cells()).toEqual(expect.arrayContaining(['New last day REVERSED', 'R1 · first', '2025-12-31']))
    await page.press('REVERSE')
    expect(page.button('REVERSE')?.disabled).toBe(true)
    await labelled('Reason', 'Wrong day')
    await page.press('REVERSE')
    expect(sent('fn_rcv_guarantee_move_save')).toEqual({
      ...{ guarantee_id: 'g1', kind: 'REVERSAL', reverses_id: 11, note: 'Wrong day' },
    })
  })

  it('a claim shows what is still open, and a step starts with the usual amount', async () => {
    await open('CLAIMS')
    // 100 claimed, 60 approved and 10 refused; 20 received and 5 written off
    expect(cells()).toEqual(expect.arrayContaining(['30.00', '35.00']))
    await page.press('OPEN')
    await page.press('Record money received')
    await fill('REFERENCE', 'BANK-3')
    await page.press('SAVE')
    expect(sent('fn_rcv_claim_event_save')).toMatchObject({
      ...{ claim_id: 'c1', action: 'RECEIVE', amount: '35', reference: 'BANK-3' },
    })
    expect(sent('fn_rcv_claim_event_save')).not.toHaveProperty('due_on')
    await page.press('Appeal')
    await fill('REASON', 'Papers were complete')
    await page.press('SAVE')
    expect(sent('fn_rcv_claim_event_save')).toMatchObject({ action: 'APPEAL', due_on: '2027-01-05', amount: '' })
  })

  it('an approval without a confirmed legal source asks why', async () => {
    await open('CLAIMS', { claims: [{ ...CLAIM, status: 'REVIEW' }] })
    await page.press('OPEN')
    await page.press('Approve')
    expect(page.text()).toContain('The legal source of this claim is not confirmed.')
    server.answers['rpc.fn_rcv_claim_event_save'] = NO
    await page.press('SAVE')
    expect(page.text()).toContain('Not allowed')
    expect(page.text()).toContain('DRW-1 · Approve')
  })

  it('duty back: what the claim itself holds is free, and only proven lines can be chosen', async () => {
    await open('CLAIMS', { claims: [{ ...CLAIM, status: 'DRAFT', claimed: 100 }] })
    await page.press('OPEN')
    await page.press('EDIT')
    // 200 proven, 150 claimed, 100 of them by this claim
    expect(cells()).toContain('150.00')
    expect(page.at.querySelector<HTMLInputElement>('[aria-label="Amount for ICD-2 / 1"]')?.disabled).toBe(true)
    await page.press('ALL')
    await page.press('SAVE')
    expect(sent('fn_rcv_claim_save').lines).toEqual([
      { ...PLAIN, declaration_line_id: 'l1', amount: '150', basis: '', rate_pct: '' },
    ])
  })

  it('duty back: one button takes everything that is proven, in one currency', async () => {
    const more = [
      { ...DRW[0], line_id: 'l8', declaration_no: 'ICD-8', entitled: 70, claimed: 0 },
      { ...DRW[0], line_id: 'l9', declaration_no: 'ICD-9', currency: 'USD', entitled: 70, claimed: 0 },
    ]
    await open('CLAIMS', {}, { 'rpc.fn_rcv_lines': [...DRW, ...more] })
    await page.press('+ CLAIM DUTY BACK')
    await page.press('CLAIM ALL THAT IS PROVEN')
    await page.press('SAVE')
    expect(sent('fn_rcv_claim_save').lines).toEqual([
      { ...PLAIN, declaration_line_id: 'l1', amount: '50', basis: '', rate_pct: '' },
      { ...PLAIN, declaration_line_id: 'l8', amount: '70', basis: '', rate_pct: '' },
    ])
  })

  it('export support: the programme decides what is left, and value times rate is the amount', async () => {
    await open('CLAIMS')
    await page.press('+ CLAIM EXPORT SUPPORT')
    expect(page.text()).toContain('Exchange rate missing')
    expect(page.text()).not.toContain('ECD-3')
    expect(cells()).toContain('1,000.00 USD')
    await fill('SUPPORT PROGRAMME', 'fairs')
    expect(cells()).toContain('600.00 USD')
    await labelled('Value for ECD-1 / 1 · SHIRT', '200')
    await labelled('Rate for ECD-1 / 1 · SHIRT', '8')
    expect(cells()).toContain('16.00')
    await labelled('Added for ECD-1 / 1 · SHIRT', '4')
    await labelled('Taken off for ECD-1 / 1 · SHIRT', '1.5')
    await labelled('Rule for ECD-1 / 1 · SHIRT', 'Article 4')
    expect(cells()).toContain('18.50')
    await page.press('SAVE')
    expect(sent('fn_rcv_claim_save')).toMatchObject({
      module: 'EDF',
      lines: [{ basis: '200', rate_pct: '8', addition: '4', deduction: '1.5', adjust_rule: 'Article 4' }],
    })
    await page.press('+ CLAIM EXPORT SUPPORT')
    await labelled('Value for ECD-1 / 1 · SHIRT', '200')
    await labelled('Value for ECD-1 / 1 · SHIRT', '')
    await page.press('SAVE')
    expect(sent('fn_rcv_claim_save').lines).toEqual([])
  })

  it('a programme of the list brings its rate, and leaves out exports outside its days', async () => {
    const programme = {
      ...{ id: 'p1', name: 'FAIRS', source_id: 's1', exports_from: '2026-07-01', exports_to: '2027-06-30' },
      ...{ apply_by: null, ceiling: null, currency: 'EGP', without_zones: false, conditions: null },
      ...{ regulation: 'Decree 1', article: null, verified_on: null },
      ...{ council: null, markets: null, collected_pct: null, local_pct: null },
      rates: [
        { sector: 'All goods', hs_prefix: null, rate_pct: 3 },
        { sector: 'Shirts', hs_prefix: '6205', rate_pct: 8 },
        { sector: 'Food', hs_prefix: '20', rate_pct: 5 },
      ],
    }
    const line = { ...EDF[0], claimed: {} }
    await open(
      'CLAIMS',
      { programmes: [programme], claims: [{ ...CLAIM, module: 'EDF', programme: 'FAIRS', due_on: null }] },
      {
        'rpc.fn_rcv_lines': [
          { ...line, hs_code: '6205.20', released_at: '2026-08-01T10:00:00Z' },
          { ...line, line_id: 'e4', declaration_no: 'ECD-4', hs_code: '6205.20', released_at: '2026-06-30T10:00:00Z' },
        ],
      },
    )
    expect(page.text()).toContain('FAIRS')
    await page.press('+ CLAIM EXPORT SUPPORT')
    expect(page.text()).toContain('ECD-4')
    await fill('SUPPORT PROGRAMME', 'fairs')
    expect(page.text()).not.toContain('ECD-4')
    await labelled('Value for ECD-1 / 1 · SHIRT', '200')
    // the closest rate comes first; the one of another kind of goods is not offered
    const rate = page.at.querySelector<HTMLSelectElement>('[aria-label="Rate for ECD-1 / 1 · SHIRT"]')
    expect(rate?.value).toBe('8')
    expect(rate?.textContent).not.toContain('Food')
    expect(cells()).toContain('16.00')
    await labelled('Rate for ECD-1 / 1 · SHIRT', '3')
    expect(cells()).toContain('6.00')
    // the rates of the list do not belong to a programme that is typed
    await fill('SUPPORT PROGRAMME', 'Other')
    await page.press('SAVE')
    expect(sent('fn_rcv_claim_save').lines).toEqual([
      { ...PLAIN, declaration_line_id: 'e1', amount: '', basis: '200', rate_pct: '' },
    ])
  })

  const MARKS = {
    trademarks: [
      {
        ...{ id: 't1', name: 'NILE STAR', registration_no: '900', registered_with: 'Trademark office' },
        ...{ registered_on: '2020-01-01', valid_to: null, note: 'Class 25' },
      },
    ],
    trademark_rates: [
      {
        ...{ id: 'r1', rate_pct: 1, exports_from: null, exports_to: '2026-10-31', source_id: 's9' },
        ...{ regulation: 'Fund', article: null, confirmed: false },
      },
      {
        ...{ id: 'r2', rate_pct: 2, exports_from: '2026-11-01', exports_to: null, source_id: 's9' },
        ...{ regulation: 'Fund', article: '4', confirmed: true },
      },
    ],
  }
  it('an own trademark adds what counts on the day of the export', async () => {
    const line = { ...EDF[0], claimed: {}, released_at: '2026-11-01T10:00:00Z', trademark_pct: 2 }
    const lines = [
      { ...line, trademark_id: 't1' },
      { ...line, line_id: 'e5', declaration_no: 'ECD-5', trademark_pct: 1 },
    ]
    await open('CLAIMS', MARKS, { 'rpc.fn_rcv_lines': lines })
    await page.press('+ CLAIM EXPORT SUPPORT')
    // the brand of the goods has the name of the trademark: it is chosen with the value
    await labelled('Value for ECD-1 / 1 · SHIRT', '200')
    await labelled('Rate for ECD-1 / 1 · SHIRT', '8')
    expect(cells()).toContain('20.00')
    await labelled('Value for ECD-5 / 1 · SHIRT', '100')
    await labelled('Rate for ECD-5 / 1 · SHIRT', '8')
    expect(cells()).toContain('8.00')
    await labelled('Trademark for ECD-5 / 1 · SHIRT', 't1')
    expect(cells()).toContain('9.00')
    await labelled('Trademark for ECD-1 / 1 · SHIRT', '')
    expect(cells()).toContain('16.00')
    await page.press('SAVE')
    expect(sent('fn_rcv_claim_save')).toMatchObject({
      lines: expect.arrayContaining([
        expect.objectContaining({ declaration_line_id: 'e5', trademark_id: 't1' }),
        expect.objectContaining({ declaration_line_id: 'e1', trademark_id: '' }),
      ]),
    })
  })

  it('trademarks and their rates are entered under the programmes', async () => {
    await open('SUPPORT PROGRAMMES', {
      ...MARKS,
      sources: [{ ...HOME.sources[0], id: 's9', module: 'EDF', regulation: 'Fund' }],
    })
    expect(page.text()).toContain('… – 2026-10-31')
    expect(page.text()).toContain('2026-11-01 – …')
    expect(page.text().match(/Not confirmed/g)).toHaveLength(1)
    await page.press('+ NEW TRADEMARK')
    await fill('TRADEMARK', 'DELTA')
    await fill('REGISTRATION NUMBER', '901')
    await fill('REGISTERED ON', '2025-02-01')
    await page.press('SAVE')
    expect(sent('fn_trademark_save')).toMatchObject({ id: '', name: 'DELTA', registration_no: '901' })
    await page.press('EDIT')
    expect(page.text()).toContain('EDIT TRADEMARK')
    await page.press('CANCEL')
    await page.press('EDIT RATES')
    await page.press('+ RATE')
    await page.press('REMOVE')
    await labelled('Rate %', '3')
    await labelled('Exports released from', '2027-07-01')
    await page.press('SAVE')
    expect(sent('fn_trademark_rates_save')).toEqual({
      rates: [
        { id: 2, rate_pct: '3', exports_from: '2027-07-01', exports_to: '', source_id: 's9' },
        { id: 3, rate_pct: '', exports_from: '', exports_to: '', source_id: 's9' },
      ],
    })
  })

  it('lines to claim that cannot be read say why', async () => {
    await open('CLAIMS', {}, { 'rpc.fn_rcv_lines': NO })
    await page.press('+ CLAIM DUTY BACK')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_rcv_lines'] = []
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('No import line with paid duty yet.')
  })

  it('an estimate is never shown as paid; each line gets what the receipt says', async () => {
    await open('PAID DUTY')
    expect(cells()).toEqual(expect.arrayContaining(['HOME USE', '410.00 EGP', '—', 'Suspended']))
    await page.press('RECORD PAYMENT')
    await fill('CUSTOMS RECEIPT', 'RC-5')
    await labelled('Paid duty for line 1', '395.5')
    await page.press('SAVE')
    expect(sent('fn_rcv_payment_save')).toMatchObject({
      ...{ declaration_id: 'd1', payment_ref: 'RC-5', currency: 'EGP' },
      lines: [
        { line_id: 'l1', tax_type: 'DUTY', amount: '395.5' },
        { line_id: 'l3', tax_type: 'DUTY', amount: '' },
      ],
    })
  })

  it('a legal source counts as confirmed only when a person ticks it', async () => {
    await open('LEGAL SOURCES')
    expect(page.text()).toContain('Not confirmed')
    await page.press('EDIT')
    await page.press('SAVE')
    expect(sent('fn_reg_source_save')).toMatchObject({ id: 's1', verified: false })
    await page.press('EDIT')
    await fill('WHERE FROM', 'SECONDARY')
    await page.press('I have read the law itself')
    await page.press('SAVE')
    expect(sent('fn_reg_source_save')).toMatchObject({ evidence: 'SECONDARY', verified: true })
    await page.press('+ NEW SOURCE')
    await fill('LAW', 'Law Y')
    await page.press('SAVE')
    expect(sent('fn_reg_source_save')).toMatchObject({ module: 'CST', regulation: 'Law Y', verified: false })
  })

  it('a source shows its status, for whom it counts, who signed and what it said before', async () => {
    const signed = {
      approved_name: 'Test Lawyer',
      approved_as: 'Lawyer',
      approval_ref: 'S-1',
      approved_on: '2026-12-01',
    }
    const full = {
      ...{ ...HOME.sources[0], ...signed, verified_on: '2026-11-30', status: 'APPROVED' },
      ...{ rate: '1.5 % a month', date_convention: 'A started month is a full month' },
      versions: [{ id: 1, day: '2026-11-30', why: 'Read in the Gazette', was: { rate: '1 %', effective_to: null } }],
    }
    await open('LEGAL SOURCES', { sources: [full, { ...HOME.sources[0], id: 's9' }], is_admin: true } as never)
    expect(page.text()).toContain('Professionally approved')
    expect(page.text()).toContain('Unverified')
    expect(page.text()).toContain('1.5 % a month · A started month is a full month')
    expect(page.text()).toContain('Test Lawyer, Lawyer · S-1')
    expect(page.text()).toContain('2026-11-30 · Read in the Gazette · 1 %')
    await page.press('EDIT')
    await fill('FORMULA', 'duty x rate')
    await fill('WHY IT CHANGES', 'Better words')
    await page.press('SAVE')
    expect(sent('fn_reg_source_save')).toMatchObject({ formula: 'duty x rate', why: 'Better words', verified: true })
    expect(sent('fn_reg_source_save')).not.toHaveProperty('versions')
  })

  it('missing evidence is a list of its own: asked, received, and with which paper', async () => {
    const gap = {
      ...{ id: 'e1', module: 'EDF', what: 'Rates', authority: 'Fund', effect: 'The list is empty', priority: 1 },
      ...{ status: 'RECEIVED', asked_on: '2026-12-01', received_on: '2026-12-20', reference: 'F-3' },
      ...{ source_id: null, note: null },
    }
    await open('LEGAL SOURCES', { gaps: [gap], is_admin: true } as never)
    expect(page.text()).toContain('2026-12-20 · F-3')
    await page.press('+ NEW LINE')
    await fill('WHAT IS MISSING', 'A form')
    await fill('AUTHORITY', 'Customs')
    await fill('PRIORITY', '1')
    await page.press('SAVE')
    expect(sent('fn_evidence_gap_save')).toMatchObject({ what: 'A form', authority: 'Customs', priority: 1 })
    await page.leave()
    await open('LEGAL SOURCES', { is_admin: false } as never)
    expect(page.text()).toContain('No evidence is missing.')
    expect(page.button('+ NEW LINE')).toBeUndefined()
  })

  it('which regimes go together: an answer is saved with its reason and source', async () => {
    const pair = { module_a: 'DRW', module_b: 'EDF', answer: 'REVIEW' }
    const PAIRS = {
      is_admin: true,
      pairs: [{ ...pair, id: 'p1', why: 'Not read yet', source_id: null, source: 'Law X', verified_on: null }],
      exports: [
        {
          ...{ id: 'x1', declaration_no: 'ECD-1', item_code: null, pairs: [pair] },
          uses: [{ module: 'DRW', refs: ['DRW-1', 'DRW-2'] }],
        },
      ],
    }
    await open('WHAT GOES TOGETHER', {}, { 'rpc.fn_pair_home': NO })
    await vi.waitFor(() => expect(page.text()).toContain('Not allowed')) // the tab is fetched first
    server.answers['rpc.fn_pair_home'] = PAIRS
    await page.press('TRY AGAIN')
    expect(cells()).toEqual(expect.arrayContaining(['Duty back (drawback) DRW-1, DRW-2', 'Law XNot confirmed']))
    await page.press('EDIT')
    await fill('ANSWER', 'EXCLUSIVE')
    await fill('LEGAL SOURCE', 's1')
    await fill('REASON', 'The law says so')
    server.answers['rpc.fn_pair_save'] = NO
    await page.press('SAVE')
    expect(page.at.querySelector('textarea')?.value).toBe('The law says so')
    server.answers['rpc.fn_pair_save'] = null
    await page.press('SAVE')
    expect(sent('fn_pair_save')).toEqual({ id: 'p1', answer: 'EXCLUSIVE', why: 'The law says so', source_id: 's1' })
    expect(page.at.querySelector('textarea')).toBeNull()
  })
})

describe('the papers of a claim', () => {
  const choose = async (name: string, size = 9) => {
    await labelled('Kind of paper', 'EXPORT')
    const box = page.at.querySelector<HTMLInputElement>('[aria-label="Paper of the claim"]')!
    const file = Object.defineProperty(new File(['x'], name), 'size', { value: size })
    Object.defineProperty(box, 'files', { value: [file], configurable: true })
    await act(async () => void box.dispatchEvent(new Event('change', { bubbles: true })))
  }
  const start = async (given: Record<string, unknown> = {}, home: Partial<Home> = {}) => {
    await open('CLAIMS', home, given)
    await page.press('OPEN')
  }

  it('shows them with their size, and opens one for 5 minutes', async () => {
    const shown = vi.spyOn(window, 'open').mockReturnValue(null)
    await start({ 'storage.createSignedUrl': { signedUrl: 'https://example.com/file' } })
    expect(cells()).toEqual(expect.arrayContaining(['Customs receipt', 'receipt.pdf 2.4 MB', '2026-12-02']))
    expect(page.text()).toContain('Taken out: wrong year')
    await page.press('receipt.pdf')
    expect(server.last('storage', 'createSignedUrl')).toEqual(['o1/claims/c1/1_receipt.pdf', 300])
    expect(shown).toHaveBeenCalledWith('https://example.com/file', '_blank', 'noopener')
    server.answers['storage.createSignedUrl'] = NO
    await page.press('receipt.pdf')
    expect(page.text()).toContain('Not allowed')
    expect(shown).toHaveBeenCalledTimes(1)
  })

  it('sends a file first, then puts it with the claim', async () => {
    await start()
    await choose('ECD 7 é.pdf')
    const [path] = server.last('storage', 'upload') as [string]
    expect(path).toMatch(/^o1\/claims\/c1\/\d+_ECD_7__\.pdf$/)
    expect(sent('fn_rcv_file_save')).toEqual({
      claim_id: 'c1',
      kind: 'EXPORT',
      file_name: 'ECD 7 é.pdf',
      storage_path: path,
    })
    expect(page.at.querySelector('[aria-label="Paper of the claim"]')).toBeNull()
  })

  it('leaves no file behind that the claim did not take', async () => {
    await start({ 'storage.upload': NO })
    await choose('a.pdf')
    expect(count('rpc.fn_rcv_file_save')).toBe(0)
    server.answers['storage.upload'] = null
    server.answers['rpc.fn_rcv_file_save'] = NO
    await choose('a.pdf')
    const [path] = server.last('storage', 'upload') as [string]
    expect(server.last('storage', 'remove')).toEqual([[path]])
  })

  it('refuses other files and files that are too large before they are sent', async () => {
    await start()
    await choose('run.exe')
    expect(page.text()).toContain('Choose a PDF, a picture, or a Word or Excel file')
    await choose('film.pdf', 51 * 1024 * 1024)
    expect(page.text()).toContain('The file is over 50 MB')
    expect(count('storage')).toBe(0)
  })

  it('takes no papers for a cancelled claim', async () => {
    await start({}, { claims: [{ ...CLAIM, status: 'CANCELLED', files: [] }] })
    expect(page.text()).toContain('No papers yet.')
    expect(page.at.querySelector('[aria-label="Kind of paper"]')).toBeNull()
  })
})

describe('the inbox of the legal registry', () => {
  const flash = vi.fn()
  const onDone = vi.fn()
  const choose = (file: File) =>
    act(async () => {
      const box = page.at.querySelector<HTMLInputElement>('input[type=file]')
      Object.defineProperty(box, 'files', { value: [file], configurable: true })
      box?.dispatchEvent(new Event('change', { bubbles: true }))
    })
  const inbox = async (given: Record<string, unknown> = {}) => {
    flash.mockClear()
    onDone.mockClear()
    server = fakeDb(given)
    page = await partOf(Inbox, { supabase: server.db as never, flash, onDone })
  }

  it('a file is stored once, also when the rest is refused first, and its box is empty afterwards', async () => {
    await inbox({ 'rpc.fn_lex_inbox_add': NO })
    expect(page.button('ADD TO INBOX')?.disabled).toBe(true)
    await choose(new File(['x'], 'decree 5/ل.pdf'))
    const box = page.at.querySelector('input[type=file]')
    await page.press('ADD TO INBOX')
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    expect(onDone).not.toHaveBeenCalled()
    server.answers['rpc.fn_lex_inbox_add'] = 1
    await page.press('ADD TO INBOX')
    expect(count('storage')).toBe(1)
    const [path] = server.last('storage', 'upload') as [string]
    expect(path).toMatch(/^\d+-decree_5[\w.-]*\.pdf$/)
    expect(server.last('rpc.fn_lex_inbox_add', 'call')).toMatchObject({ p_kind: 'document', p_file_path: path })
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(page.at.querySelector('input[type=file]')).not.toBe(box)
    expect(page.button('ADD TO INBOX')?.disabled).toBe(true)
  })

  it('a file that cannot be stored stops the message', async () => {
    await inbox({ 'storage.upload': NO })
    await choose(new File(['x'], 'a.pdf'))
    await page.press('ADD TO INBOX')
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    expect(count('rpc.fn_lex_inbox_add')).toBe(0)
  })

  it('a pasted message is a signal, a chosen kind stays', async () => {
    await inbox()
    await page.type('New rule', 'textarea')
    await page.press('ADD TO INBOX')
    expect(server.last('rpc.fn_lex_inbox_add', 'call')).toMatchObject({ p_kind: 'signal', p_content: 'New rule' })
    await page.type('bulk', 'select')
    await page.type('Many laws', 'textarea')
    await page.press('ADD TO INBOX')
    expect(server.last('rpc.fn_lex_inbox_add', 'call')).toMatchObject({ p_kind: 'bulk', p_file_path: null })
  })

  it('links are counted, sent together, and told apart from links that wait already', async () => {
    server = fakeDb({ 'rpc.fn_lex_links_add': 2 })
    const link = (id: string, status: string, url: string) => ({ id, status, url, uploaded_at: '2026-12-01' })
    page = await partOf(GiveLinks, {
      ...{ supabase: server.db as never, flash, onDone },
      items: [
        link('1', 'pending', 'https://a.example'),
        link('2', 'done', `https://b.example/${'x'.repeat(80)}`),
        link('3', 'failed', 'https://c.example'),
        link('4', 'done', ''),
      ] as never,
    })
    expect(page.text()).toMatch(/WAITING.*READ.*…/)
    expect(page.button('SEND LINK')?.disabled).toBe(true)
    await page.type('https://x.example, https://y.example\n', 'textarea')
    await page.press('SEND 2 LINKS')
    expect(server.last('rpc.fn_lex_links_add', 'call')).toEqual({
      ...{ p_urls: ['https://x.example', 'https://y.example'], p_note: '' },
    })
    expect(flash).toHaveBeenLastCalledWith('2 links sent — read on the next run')
    server.answers['rpc.fn_lex_links_add'] = 0
    await page.type('https://x.example', 'textarea')
    await page.press('SEND LINK')
    expect(flash).toHaveBeenLastCalledWith('Already waiting to be read')
    server.answers['rpc.fn_lex_links_add'] = NO
    await page.type('https://z.example', 'textarea')
    await page.press('SEND LINK')
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    expect(page.at.querySelector('textarea')?.value).toBe('https://z.example')
  })
})
