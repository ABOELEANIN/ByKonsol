// @vitest-environment jsdom
// Compliance & disputes as a person uses the page: the register with its sixteen kinds, case files, findings and their actions.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ComplianceRegister } from '@/features/disputes'
import {
  countsOf,
  detailOf,
  type Dispute,
  disputeFields,
  type Finding,
  findingFields,
  type Home,
  KINDS,
  mandateState,
  pageOf,
  type Point,
  stepFields,
  tabOf,
  withActions,
} from '@/features/disputes/lib/disputes'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { backend } = vi.hoisted(() => ({ backend: { is: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const sent = (fn: string) => (server.last(`rpc.${fn}`, 'call') as { p: Record<string, unknown> }).p
const inRow = (says: string, name: string) =>
  act(async () => {
    const rows = [...page.at.querySelectorAll('tr')].filter(r => r.textContent?.includes(says))
    const button = rows.flatMap(r => [...r.querySelectorAll('button')]).find(b => b.textContent === name)
    if (!button) throw new Error(`No "${name}" beside "${says}"`)
    button.click()
  })

const point = (kind: string, detail: string, more: Partial<Point> = {}): Point => ({
  ...{ kind, detail, what: `${kind} 1`, due: null, amount: null, currency: null, of: 'x1' },
  ...{ shipment_id: null, shipment: null, ...more },
})
const dispute = (more: Partial<Dispute> = {}): Dispute => ({
  ...{ id: 'c1', no: 'DSP-0001', shipment_id: null, shipment: 'FIN-1', declaration: 'd1', line: 'l1' },
  ...{ declaration_no: 'ICD-1', line_no: 1, about: 'HS_CODE', subject: 'Another code', our_position: 'HS 690721' },
  ...{ customs_position: 'HS 690722', legal_basis: 'Article 7', amount: 250, currency: 'EGP', final_amount: null },
  ...{ opened_on: '2026-12-20', reference: 'C-7', appeal_until: '2026-12-30', responsible: 'u1', person: 'Mona' },
  ...{ stage: 'OPEN', status: 'OPEN', closed_on: null, outcome: null, steps: [], ...more },
})
const finding = (id: string, more: Partial<Finding> = {}): Finding => ({
  ...{ id, kind: 'FINDING', parent: null, about: 'DOCUMENTS', title: `Title ${id}`, found_by: 'AUDITOR' },
  ...{ found_on: '2026-12-20', reference: null, legal_basis: null, declaration: null, declaration_no: null },
  ...{ amount: null, currency: null, responsible: 'u1', person: 'Mona', due_on: '2027-01-20', note: null },
  ...{ done_on: null, done_how: null, ...more },
})
const home = (more: Partial<Home> = {}): Home => ({
  ...{ may: true, today: '2027-01-01', people: [{ id: 'u1', name: 'Mona' }] },
  rows: [
    point('GUARANTEE', 'DAY GUARANTEE', { due: '2026-12-31' }),
    point('OBLIGATION', 'PAYABLE', { amount: 90.5, currency: 'EGP', shipment: 'FIN-1' }),
    point('DISPUTE', 'STAGE OPEN', { of: 'c1' }),
    point('ACTION', 'FINDING DOCUMENTS', { of: 'f2' }),
  ],
  disputes: [dispute(), dispute({ id: 'c2', no: 'DSP-0002', status: 'LOST', declaration_no: null, line_no: null })],
  findings: [
    finding('f1'),
    finding('f2', { kind: 'ACTION', parent: 'f1' }),
    finding('f3', { done_on: '2026-12-25', done_how: 'Paid', amount: 5, currency: 'EGP' }),
  ],
  declarations: [{ id: 'd1', no: 'ICD-1', lines: [{ id: 'l1', line: 1, item: 'TILE' }] }],
  mandates: [
    { id: 'm1', broker: 'b1', name: 'Nile Clearing', no: 'M-1', from: '2026-01-01', until: '2026-12-31', note: null },
    { id: 'm2', broker: 'b2', name: 'Delta Clearing', no: 'M-2', from: '2026-06-01', until: null, note: 'Notary' },
    { id: 'm3', broker: 'b1', name: 'Nile Clearing', no: 'M-3', from: '2027-02-01', until: '2028-01-31', note: null },
  ],
  brokers: [
    { id: 'b1', name: 'Nile Clearing', open: true },
    { id: 'b2', name: 'Delta Clearing', open: true },
    { id: 'b3', name: 'Idle Clearing', open: false },
  ],
  ...more,
})

describe('the register', () => {
  it('has sixteen kinds and counts what is late', () => {
    expect(Object.keys(KINDS)).toHaveLength(16)
    const counts = countsOf(home().rows, '2027-01-01')
    expect(counts.find(c => c.kind === 'GUARANTEE')).toMatchObject({ all: 1, late: 1 })
    expect(counts.find(c => c.kind === 'LICENCE')).toMatchObject({ all: 0, late: 0 })
  })
  it('says what is wrong in words', () => {
    expect(detailOf(point('GUARANTEE', 'DAY GUARANTEE'))).toBe('Guarantee ends')
    expect(detailOf(point('X', 'DAY NEW'))).toBe('NEW')
    expect(detailOf(point('ACTION', 'FINDING RECORDS'))).toBe('Books and records')
    expect(detailOf(point('ACTION', 'FINDING NEW'))).toBe('NEW')
    expect(detailOf(point('DISPUTE', 'STAGE COURT'))).toBe('In court')
    expect(detailOf(point('DISPUTE', 'STAGE NEW'))).toBe('NEW')
    expect(detailOf(point('ORIGIN', 'NO_PROOF'))).toContain('proof of origin')
    expect(detailOf(point('ORIGIN', 'NEW'))).toBe('NEW')
  })
  it('opens the page that settles the point', () => {
    expect(pageOf(point('GUARANTEE', 'DAY GUARANTEE'))).toBe('/customs/claims')
    expect(pageOf(point('GUARANTEE', 'DAY NEW'))).toBe('/customs/control-tower')
    expect(pageOf(point('VALUATION', 'VALUE_DIFFERS', { of: 'd1' }))).toBe('/customs/finance?declaration=d1')
    expect(pageOf(point('OBLIGATION', 'PAYABLE', { shipment_id: 's1' }))).toBe('/customs/obligations')
    expect(pageOf(point('EXIT', 'NO_EVIDENCE', { shipment_id: 's1' }))).toBe('/shipments/s1')
    expect(pageOf(point('X', 'NEW'))).toBe('/customs')
    expect(pageOf(point('DISPUTE', 'STAGE OPEN'))).toBeNull()
    expect(pageOf(point('LICENCE', 'NO_MANDATE'))).toBeNull()
    expect(pageOf(point('LICENCE', 'DAY MANDATE'))).toBeNull()
  })
  it('opens the tab of this page that settles the point', () => {
    const tabs = ['DAY MANDATE', 'NO_MANDATE', 'STAGE OPEN', 'FINDING RECORDS'].map(tabOf)
    expect(tabs).toEqual(['MANDATES', 'MANDATES', 'DISPUTES', 'FINDINGS'])
  })
  it('knows whether a mandate counts today', () => {
    const at = (from: string, until: string | null) => mandateState({ from, until }, '2027-01-01')
    expect([at('2027-01-02', null), at('2026-01-01', '2026-12-31'), at('2026-01-01', '2027-01-01')]).toEqual([
      ...['LATER', 'OVER', 'VALID'],
    ])
  })
  it('puts every action below its finding', () => {
    expect(
      withActions([finding('a', { parent: 'b', kind: 'ACTION' }), finding('c'), finding('b')]).map(f => f.id),
    ).toEqual(['c', 'b', 'a'])
  })
  it('asks for more or less, as the step needs it', () => {
    const shown = (v: Record<string, string>) =>
      stepFields(v)
        .filter(f => !f.when || f.when(v))
        .map(f => f.key)
    expect(shown({ status: 'OPEN', stage: 'LOST' })).toContain('final_amount')
    expect(shown({ status: 'OPEN', stage: 'COURT' })).not.toContain('final_amount')
    expect(stepFields({ status: 'WON', stage: 'NOTE' })[0].options?.map(o => o.value)).toEqual(['REOPENED', 'NOTE'])
    const lines = disputeFields({ declaration: '' }, home()).find(f => f.key === 'line')
    expect(lines?.when?.({})).toBe(false)
    expect(findingFields({ kind: 'VIOLATION' }, home()).some(f => f.label === 'PENALTY')).toBe(true)
  })
})

describe('the page', () => {
  beforeEach(async () => {
    server = fakeDb({
      'rpc.fn_compliance_register': home(),
      'rpc.fn_dispute_save': 'c1',
      'rpc.fn_dispute_step': 's1',
      'rpc.fn_finding_save': 'f1',
    })
    backend.is = server.db
    page = await partOf(ComplianceRegister, {})
  })
  afterEach(() => page.leave())

  it('shows one kind after a press and all after the next', async () => {
    const kind = [...page.at.querySelectorAll('button')].find(b => b.textContent === 'Guarantees1')
    await act(async () => kind?.click())
    expect(page.at.querySelectorAll('tbody tr')).toHaveLength(1)
    await act(async () => kind?.click())
    expect(page.at.querySelectorAll('tbody tr')).toHaveLength(4)
    expect(page.text()).toContain('90.50 EGP')
  })
  it('goes from a point to its dispute or finding', async () => {
    await inRow('DISPUTE 1', 'OPEN')
    expect(page.text()).toContain('DISPUTES WITH CUSTOMS')
    await page.press('REGISTER (4)')
    await inRow('ACTION 1', 'OPEN')
    expect(page.text()).toContain('CORRECTIVE ACTIONS')
  })
  it('opens a dispute for a line of a declaration', async () => {
    await page.press('DISPUTES (1)')
    await page.press('+ OPEN A DISPUTE')
    await page.fill('DECLARATION NO', 'd1')
    await page.fill('LINE', 'l1')
    await page.fill('SUBJECT', 'Value too high')
    await page.fill('OUR POSITION', 'The invoice is right')
    await page.press('SAVE')
    expect(sent('fn_dispute_save')).toMatchObject({ declaration: 'd1', line: 'l1', subject: 'Value too high' })
  })
  it('keeps the case file and records the next step', async () => {
    await page.press('DISPUTES (1)')
    await inRow('DSP-0001', 'CASE FILE')
    expect(page.text()).toContain('HS 690722')
    expect(page.text()).toContain('No step yet.')
    await page.press('EDIT')
    await page.fill('SUBJECT', 'A better word')
    await page.press('SAVE')
    expect(sent('fn_dispute_save')).toMatchObject({ id: 'c1', subject: 'A better word', line: 'l1' })
    await page.press('+ NEXT STEP')
    await page.fill('REFERENCE', 'O-1')
    await page.press('SAVE')
    expect(sent('fn_dispute_step')).toMatchObject({ dispute: 'c1', stage: 'OBJECTED', reference: 'O-1' })
    await inRow('DSP-0001', 'CLOSE')
    expect(page.text()).not.toContain('CASE FILE DSP')
  })
  it('enters a finding, its action, and closes, opens and removes it', async () => {
    await page.press('FINDINGS AND ACTIONS (2)')
    await page.press('+ NEW LINE')
    await page.fill('WHAT WAS FOUND', 'No books')
    await page.press('SAVE')
    expect(sent('fn_finding_save')).toMatchObject({ kind: 'FINDING', title: 'No books', parent: '' })
    await inRow('Title f1', '+ ACTION')
    await page.fill('WHAT HAS TO BE DONE', 'Write them')
    await page.press('SAVE')
    expect(sent('fn_finding_save')).toMatchObject({ kind: 'ACTION', parent: 'f1', about: 'DOCUMENTS' })
    await inRow('Title f2', 'DONE')
    await page.fill('WHAT WAS DONE', 'Written')
    await page.press('SAVE')
    expect(sent('fn_finding_save')).toMatchObject({ id: 'f2', action: 'DONE', how: 'Written' })
    await inRow('Title f3', 'OPEN AGAIN')
    expect(sent('fn_finding_save')).toEqual({ id: 'f3', action: 'OPEN' })
    await inRow('Title f1', 'EDIT')
    await page.press('CANCEL')
    await inRow('Title f1', 'REMOVE')
    await page.type('Twice', '[aria-label=Reason]')
    await inRow('Title f1', 'REMOVE')
    expect(sent('fn_finding_save')).toEqual({ id: 'f1', action: 'REMOVE', why: 'Twice' })
  })
})

describe('mandates of customs brokers', () => {
  const show = async (own: Partial<Home>) => {
    server = fakeDb({ 'rpc.fn_compliance_register': home(own) })
    backend.is = server.db
    return partOf(ComplianceRegister, { tab: 'MANDATES' })
  }
  it('names who works without one, and enters, changes and removes it', async () => {
    page = await show({})
    expect(page.text()).toContain('Work now without a mandate that counts today: Nile Clearing')
    expect(page.text()).toContain('Until it is taken back')
    await page.press('+ NEW MANDATE')
    await page.fill('NUMBER OF THE MANDATE', 'M-4')
    await page.press('SAVE')
    expect(sent('fn_mandate_save')).toMatchObject({ broker: 'b1', no: 'M-4', until: '' })
    await inRow('M-2', 'EDIT')
    await page.press('SAVE')
    expect(sent('fn_mandate_save')).toMatchObject({ id: 'm2', broker: 'b2', from: '2026-06-01', note: 'Notary' })
    await inRow('M-3', 'REMOVE')
    await page.type('Wrong broker', '[aria-label=Reason]')
    await inRow('M-3', 'REMOVE')
    expect(sent('fn_mandate_save')).toEqual({ id: 'm3', action: 'REMOVE', why: 'Wrong broker' })
    await page.leave()
  })
  it('is empty without brokers, and without mandates', async () => {
    const none = await show({ mandates: [], brokers: [] })
    expect(none.text()).toContain('No customs broker yet.')
    expect(none.text()).not.toContain('+ NEW MANDATE')
    await none.leave()
    const idle = await show({ mandates: [], may: false, brokers: [{ id: 'b3', name: null, open: false }] })
    expect(idle.text()).toContain('Nothing was entered yet.')
    await idle.leave()
  })
})

describe('the page without rights or data', () => {
  it('shows closed cases and no buttons to a person who only sees', async () => {
    const steps = [{ id: 's', stage: 'LOST', on: '2026-12-22', reference: null, note: 'Court', by: 'Mona' }]
    const closed = dispute({ status: 'LOST', final_amount: 10, closed_on: '2026-12-22', outcome: 'Court', steps })
    backend.is = fakeDb({
      'rpc.fn_compliance_register': home({ may: false, rows: [], findings: [], disputes: [closed] }),
    }).db
    const own = await partOf(ComplianceRegister, {})
    expect(own.text()).toContain('Nothing is open.')
    await own.press('DISPUTES (0)')
    await own.press('CASE FILE')
    expect(own.text()).toContain('Decided against us')
    expect(own.text()).not.toContain('+ NEXT STEP')
    await own.press('FINDINGS AND ACTIONS (0)')
    expect(own.text()).toContain('Nothing was entered yet.')
    await own.leave()
  })
  it('says so when customs is off, and when there is no answer', async () => {
    backend.is = fakeDb({ 'rpc.fn_compliance_register': {} }).db
    const off = await partOf(ComplianceRegister, {})
    expect(off.text()).toContain('switched off')
    await off.leave()
    backend.is = fakeDb({ 'rpc.fn_compliance_register': { error: { message: 'Not allowed' } } }).db
    const none = await partOf(ComplianceRegister, {})
    expect(none.text()).toContain('Not allowed')
    await none.leave()
  })
})
