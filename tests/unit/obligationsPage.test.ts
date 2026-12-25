// @vitest-environment jsdom
// CUSTOMS OBLIGATIONS as a person uses it: what is owed, its changes, releases for the local market, cover, treatment.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { ObligationsClient } from '@/features/obligations/components/ObligationsClient'
import type { Change, Charge, Home, ImportLine, Release, Releases } from '@/features/obligations/lib/obligations'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>>
beforeEach(() => void vi.restoreAllMocks())
afterEach(() => page.leave())
const NO = { error: { message: 'Not allowed' } }
const sent = (fn: string) => (server.last(`rpc.fn_${fn}`, 'call') as { p: Record<string, unknown> }).p
const cells = () => [...page.at.querySelectorAll('td')].map(td => td.textContent)

const CHARGE: Charge = {
  ...{ component: 'DUTY', provisional: true, paid_known: false, assessed: 1000, increased: 200, reduced: 50 },
  ...{ exempt: 50, paid: 600, discharged: 100, outstanding: 400, suspended: 0, deferred: 150, payable: 250 },
  ...{ disputed: 100, refunded: 30, recovery: 'DEPENDS', accounting: 'COST_OF_GOODS', account: '5100' },
}
const UNKNOWN: Charge = {
  ...{ ...CHARGE, component: 'VAT', provisional: false, paid_known: true, assessed: null, outstanding: null },
  ...{ suspended: null, deferred: null, payable: null, refunded: 0, recovery: null, accounting: null, account: null },
}
const LINE: ImportLine = {
  ...{ line_id: 'l1', declaration_id: 'd1', declaration_no: 'ICD-1', line_no: 1, item_code: 'YARN' },
  ...{ description: 'Cotton yarn', hs_code: '520512', regime: 'HOME_USE', status: 'RELEASED' },
  ...{ registered_on: '2026-01-02', released_on: '2026-01-05', customs_value: 5000, value_currency: 'USD' },
  ...{ currency: 'EGP', office: 'Cairo', discharge: 'Alexandria', parts: [CHARGE] },
}
const OTHER: ImportLine = {
  ...{ ...LINE, line_id: 'l2', declaration_no: null, regime: 'TRANSIT', item_code: null, customs_value: null },
  ...{ registered_on: null, value_currency: null, parts: [UNKNOWN] },
}
const CHANGE: Change = {
  ...{ id: 4, line_id: 'l1', component: 'DUTY', kind: 'DEFERRAL', amount: 150, happened_on: '2026-02-01' },
  ...{ until_day: '2026-03-01', reference: 'DEC-1', basis: null, rate_pct: null, rule: 'Decision 1', note: null },
  ...{ reverses_id: null, status: 'DRAFT', decided_why: null, declaration_no: 'ICD-1', line_no: 1 },
  ...{ currency: 'EGP', by: 'Mona', decider: null, reversed: false },
}
const HOME: Home = {
  ...{ organization: 'o1', me: 'u1', lines: [LINE, OTHER], moves: [CHANGE] },
  treatments: [
    {
      ...{ id: 1, component: 'VAT', regime: 'ANY', accounting: 'RECEIVABLE', recovery: 'YES', account: '1300' },
      ...{ basis: 'Letter of Finance', valid_from: '2026-01-01', by: 'Mona' },
    },
  ],
  cover: [
    {
      ...{ declaration_id: 'd1', declaration_no: 'ICD-1', regime: 'TEMP_ADMISSION', currency: 'EGP' },
      ...{ needed: 900, covered: 500, unsecured: 400, other_currency: true },
    },
  ],
}
const RELEASE: Release = {
  ...{ id: 'r1', move_no: 'RL-1', module: 'TAD', item_code: 'YARN', lot_no: 'LOT-1', machine_id: null, machine: null },
  ...{ qty: 40, uom: 'KG', authority_no: 'A-1', authority_on: '2026-02-01', new_line_id: 'n1', source_no: 'ICD-1' },
  ...{ source_line: 1, new_no: 'ICD-5', new_line: 1, new_status: 'RELEASED', currency: 'EGP', credit: 20 },
  ...{ credit_basis: 'Article 5', note: null, reason: null, status: 'DRAFT', done_on: null, prepared: 'Mona' },
  ...{ approver: null, papers: [] },
  taxes: [
    { tax_type: 'DUTY', amount: 100, paid: 80, provisional: false },
    { tax_type: 'VAT', amount: 14, paid: null, provisional: true },
  ],
}
const RELEASES: Releases = {
  moves: [RELEASE],
  lots: [
    {
      ...{ item_code: 'YARN', lot_no: 'LOT-2', module: 'TAD', deadline: '2026-12-01', balance: 90, free: 90 },
      ...{ uom: 'KG', name: 'Cotton yarn', declaration_no: 'ICD-1' },
    },
  ],
  machines: [
    {
      ...{ id: 'm1', name: 'Press', serial_no: 'SN-1', declaration_no: 'ICD-2', duty: 1000, currency: 'EGP' },
      ...{ month_pct: 2, credit: 20 },
    },
  ],
  declarations: [
    {
      ...{ line_id: 'n9', declaration_no: 'ICD-9', line_no: 1, item_code: 'YARN', description: null, quantity: 90 },
      ...{ uom: 'KG', status: 'RELEASED' },
    },
  ],
}

async function open(tab?: string, home: Partial<Home> = {}, releases: Partial<Releases> = {}, given: object = {}) {
  server = fakeDb({
    'rpc.fn_obl_home': { ...HOME, ...home },
    'rpc.fn_rgm_home': { ...RELEASES, ...releases },
    ...given,
  })
  client.db = server.db
  page = await partOf(ObligationsClient, {})
  if (tab) await page.press(tab)
}
/** Presses a button that asks for a reason first */
const because = async (label: string, reason: string) => {
  await page.press(label)
  await page.type(reason, '[aria-label="Reason"]')
  await page.press(label)
}

describe('customs obligations', () => {
  it('says why nothing can be shown', async () => {
    await open(undefined, {}, {}, { 'rpc.fn_rgm_home': NO })
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_rgm_home'] = { moves: [], lots: [], machines: [], declarations: [] }
    server.answers['rpc.fn_obl_home'] = { ...HOME, lines: [], moves: [], treatments: [], cover: [] }
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('Nothing is owed on imports.')
    for (const [tab, words] of [
      ['CHANGES', 'No changes yet.'],
      ['RELEASES FOR THE LOCAL MARKET', 'No releases for the local market yet.'],
      ['GUARANTEE COVER', 'Nothing needs a guarantee now.'],
      ['TREATMENT', 'No treatment set yet.'],
    ]) {
      await page.press(tab)
      expect(page.text()).toContain(words)
    }
  })

  it('keeps every number apart, shows how it came out, and never shows an unknown one as 0', async () => {
    await open()
    expect(cells().slice(0, 7)).toEqual(['EGP', '400.00', '0.00', '150.00', '250.00', '200.00', '1'])
    await page.press('OPEN')
    expect(page.text()).toContain('Estimate: customs has not said the amount yet.')
    expect(page.text()).toContain('Nobody has written down yet what was paid.')
    expect(page.text()).toContain('Cost of the goods · Comes back under conditions')
    expect(page.text()).toContain('Came back: 30.00')
    await page.press('VIEW CALCULATION')
    expect(page.text()).toContain('1,000.00 + 200.00 − 50.00 − 50.00 − 600.00 − 100.00')
    expect(page.text()).toContain('400.00 − 0.00 − 150.00')
    await page.press('CLOSE')
    await page.leave()
    await open(undefined, { lines: [OTHER] })
    await page.press('OPEN')
    expect(page.text()).toContain('Unknown: the declaration has no rate of exchange.')
    expect(page.text()).toContain('Not set')
    expect(cells().filter(c => c === '—').length).toBeGreaterThan(4)
  })

  it('also shows what is settled when asked', async () => {
    await open()
    expect(server.last('rpc.fn_obl_home', 'call')).toEqual({ p_open: true })
    await page.press('Also show what is settled')
    expect(server.last('rpc.fn_obl_home', 'call')).toEqual({ p_open: false })
  })

  it('writes a change down from the charge; a deferral asks until when', async () => {
    await open()
    await page.press('OPEN')
    await page.press('WRITE DOWN')
    expect(() => page.box('CUSTOMS WAITS UNTIL')).toThrow()
    await page.fill('WHAT CHANGES', 'DEFERRAL')
    await page.fill('CUSTOMS WAITS UNTIL', '2027-01-01')
    await page.fill('AMOUNT', '50')
    await page.fill('RECEIPT OR DECISION', 'DEC-2')
    server.answers['rpc.fn_obl_move_save'] = NO
    await page.press('SAVE')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_obl_move_save'] = 5
    await page.press('SAVE')
    expect(sent('obl_move_save')).toMatchObject({
      ...{ line_id: 'l1', component: 'DUTY', kind: 'DEFERRAL', amount: '50', until_day: '2027-01-01' },
      reference: 'DEC-2',
    })
    expect(page.button('SAVE')).toBeUndefined()
  })

  it('a second person approves or refuses a change; an approved one is only reversed', async () => {
    await open('CHANGES')
    expect(cells()).toContain('Customs waits until a day→ 2026-03-01')
    await page.press('APPROVE')
    expect(sent('obl_move_step')).toEqual({ id: 4, action: 'APPROVE' })
    const approved: Change = { ...CHANGE, status: 'APPROVED', decided_why: 'seen', decider: 'Omar' }
    const undone: Change = { ...approved, id: 5, reversed: true }
    server.answers['rpc.fn_obl_home'] = { ...HOME, moves: [approved, undone] }
    await because('REFUSE', 'wrong line')
    expect(sent('obl_move_step')).toEqual({ id: 4, action: 'REFUSE', note: 'wrong line' })
    expect(page.text()).toContain('Mona → Omar')
    expect([...page.at.querySelectorAll('button')].filter(b => b.textContent === 'REVERSE')).toHaveLength(1)
    await page.press('REVERSE')
    await page.fill('REASON', 'typed twice')
    await page.press('SAVE')
    expect(sent('obl_move_save')).toMatchObject({ reverses_id: '4', note: 'typed twice' })
    await page.press('+ WRITE DOWN')
    expect(page.box('LINE OF THE IMPORT DECLARATION').textContent).toContain('ICD-1 / 1 · YARN')
  })

  it('prepares a release of a lot, or of a machine with the credit that customs accepts', async () => {
    await open('RELEASES FOR THE LOCAL MARKET')
    await page.press('+ NEW RELEASE')
    await page.fill('NUMBER OF THIS RELEASE', 'RL-2')
    await page.fill('LOT OR MACHINE', '["YARN","LOT-2"]')
    await page.fill('QUANTITY', '30')
    await page.fill('NEW DECLARATION FOR HOME USE', 'n9')
    server.answers['rpc.fn_rgm_save'] = NO
    await page.press('SAVE')
    expect(sent('rgm_save')).toMatchObject({
      ...{ move_no: 'RL-2', item_code: 'YARN', lot_no: 'LOT-2', qty: '30', new_line_id: 'n9' },
    })
    expect(sent('rgm_save')).not.toHaveProperty('goods')
    await page.fill('LOT OR MACHINE', 'm1')
    expect(() => page.box('QUANTITY')).toThrow()
    expect(page.text()).toContain('One month of the charge of this machine is 20.00 EGP.')
    await page.fill('DUTY PAID BEFORE THAT COUNTS', '20')
    await page.fill('WHAT THIS CREDIT STANDS ON', 'Article 5')
    server.answers['rpc.fn_rgm_save'] = 'r2'
    await page.press('SAVE')
    expect(sent('rgm_save')).toMatchObject({ machine_id: 'm1', credit: '20', credit_basis: 'Article 5' })
  })

  it('a release is approved, then the goods are released on a day, and it can be taken back', async () => {
    await open('RELEASES FOR THE LOCAL MARKET')
    await page.press('SHOW')
    expect(page.text()).toContain('20.00 · Article 5')
    await page.press('VIEW CALCULATION')
    expect(page.text()).toContain('100.00 − 20.00 − 80.00')
    expect(page.button('RELEASE THE GOODS')).toBeUndefined()
    server.answers['rpc.fn_rgm_home'] = { ...RELEASES, moves: [{ ...RELEASE, status: 'APPROVED' }] }
    await page.press('APPROVE')
    expect(sent('rgm_step')).toEqual({ id: 'r1', action: 'APPROVE', note: '' })
    await page.type('2026-03-01', '[aria-label="Day of the release"]')
    server.answers['rpc.fn_rgm_home'] = { ...RELEASES, moves: [{ ...RELEASE, status: 'DONE', done_on: '2026-03-01' }] }
    await page.press('RELEASE THE GOODS')
    expect(sent('rgm_step')).toEqual({ id: 'r1', action: 'FINISH', day: '2026-03-01' })
    expect(page.button('CHANGE')).toBeUndefined()
    await because('REVERSE', 'wrong lot')
    expect(sent('rgm_step')).toEqual({ id: 'r1', action: 'REVERSE', note: 'wrong lot' })
  })

  it('an approved release keeps its lot and its paper; only the new declaration is still filled in', async () => {
    await open('RELEASES FOR THE LOCAL MARKET', {}, { moves: [{ ...RELEASE, status: 'APPROVED', taxes: [] }] })
    await page.press('SHOW')
    expect(page.text()).toContain('The new declaration has no duty or VAT yet.')
    await page.press('CHANGE')
    expect(() => page.box('LOT OR MACHINE')).toThrow()
    expect(page.box('NEW DECLARATION FOR HOME USE').value).toBe('n1')
    await page.press('SAVE')
    expect(sent('rgm_save')).toMatchObject({ id: 'r1', lot_no: 'LOT-1', new_line_id: 'n1' })
  })

  it('a machine in a draft stays the choice of its own release', async () => {
    const machine = { ...RELEASE, module: 'TMP', item_code: null, lot_no: null, qty: null, uom: null }
    const draft = {
      ...machine,
      machine_id: 'm7',
      machine: 'Loom',
      new_line_id: null,
      new_no: null,
      taxes: [],
      credit: 0,
    }
    await open('RELEASES FOR THE LOCAL MARKET', {}, { moves: [draft] })
    await page.press('SHOW')
    await page.press('CHANGE')
    expect(page.box('LOT OR MACHINE').value).toBe('m7')
    await page.fill('NOTE', 'stays')
    await page.press('SAVE')
    expect(sent('rgm_save')).toMatchObject({ id: 'r1', machine_id: 'm7', note: 'stays' })
  })

  it('tells what has no guarantee, and that one is in another currency', async () => {
    await open('GUARANTEE COVER')
    expect(cells()).toContain('400.00')
    expect(page.text()).toContain('A guarantee in another currency is in use too.')
    await page.press('VIEW CALCULATION')
    expect(page.text()).toContain('900.00 − 500.00')
  })

  it('Finance sets the treatment of each charge and what it stands on', async () => {
    await open('TREATMENT')
    expect(cells()).toContain('Money to get back')
    await page.press('+ NEW TREATMENT')
    await page.fill('REGIME', 'TEMP_IMPORT')
    await page.fill('IN THE BOOKS', 'EXPENSE')
    await page.fill('DOES IT COME BACK', 'NO')
    await page.fill('WHAT IT STANDS ON', 'Policy 7')
    await page.press('SAVE')
    expect(sent('obl_treatment_save')).toMatchObject({
      ...{ component: 'DUTY', regime: 'TEMP_IMPORT', accounting: 'EXPENSE', recovery: 'NO', basis: 'Policy 7' },
    })
  })
})
