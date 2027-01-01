// @vitest-environment jsdom
// The 12 regimes, the three questions of an import line, the filter of the declarations, and the entitlements to drawback.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { Drawback } from '@/features/claims/components/Drawback'
import type { Right } from '@/features/claims/lib/drawback'
import { DeclarationFilter } from '@/features/customs/components/DeclarationFilter'
import { LineClearance } from '@/features/customs/components/declaration/LineClearance'
import { filtered, lacking, NO_FILTER, openProposal, wayAsked } from '@/features/customs/lib/clearance'
import type { Line } from '@/features/customs/lib/customs'
import { REGIMES, regimesFor, regimeWords, someRegimes } from '@/shared/lib/regimes'

let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
afterEach(() => page?.leave())
const line = (l: object) => l as Line

describe('the 12 regimes', () => {
  it('an ICD offers those of an import, an ECD those of an export', () => {
    expect(REGIMES).toHaveLength(12)
    expect(regimesFor('ICD').map(r => r.code)).toEqual(['FNL', 'TAD', 'DRW', 'TMP', 'FZN', 'EZN', 'BWH', 'TRN', 'RIM'])
    expect(regimesFor('ECD').map(r => r.code)).toEqual(['TRN', 'EXF', 'EXT', 'REX'])
  })
  it('have one name everywhere', () => {
    expect(regimeWords('HOME_USE')).toBe('FNL · Permanent Import / Final Release')
    expect([regimeWords('OLD'), regimeWords(null)]).toEqual(['OLD', ''])
    expect(someRegimes('EXPORT', 'DRAWBACK').map(r => r.code)).toEqual(['DRW', 'EXF'])
  })
})

describe('what happens to the duty of a line', () => {
  it('only what nobody answered is proposed', () => {
    const proposal = { purpose: 'RAW', treatment: 'SUSPENSION', guaranteed: true }
    expect(openProposal(line({ proposal }))).toEqual({
      ...{ import_purpose: 'RAW', treatment: 'SUSPENSION', guaranteed: true },
    })
    expect(openProposal(line({ proposal, import_purpose: 'MAC', treatment: 'STANDARD' }))).toBeNull()
    expect(openProposal(line({ proposal: { purpose: null, treatment: null, guaranteed: false } }))).toBeNull()
    expect(openProposal(line({}))).toBeNull()
  })
  it.each([
    [{ treatment: 'PARTIAL_EXEMPTION' }, 'Enter the share of the duty.'],
    [{ treatment: 'CONDITIONAL_EXEMPTION' }, 'Enter the condition.'],
    [{ treatment: 'REFUNDABLE' }, 'The proof is missing.'],
    [{ treatment: 'PREFERENTIAL', preference_ref: 'EUR1' }, null],
    [{ treatment: 'SUSPENSION' }, 'The last day is missing.'],
    [{ treatment: 'SUSPENSION', treatment_until: '2027-06-01' }, null],
    [{ treatment: 'STANDARD' }, null],
    [{}, null],
  ])('%o lacks: %s', (l, missing) => expect(lacking(line(l))).toBe(missing))

  it('a person confirms the proposal, or answers alone', async () => {
    let l = line({ proposal: { purpose: 'RAW', treatment: 'SUSPENSION', guaranteed: true } })
    const props = () => ({ line: l, set: (part: Partial<Line>) => void (l = { ...l, ...part }) })
    const at = await partOf(LineClearance, props())
    page = at
    expect(page.text()).toContain('The app proposes:')
    await page.press('CONFIRM')
    expect(l).toMatchObject({ import_purpose: 'RAW', treatment: 'SUSPENSION', guaranteed: true })
    await at.show(props())
    expect(page.text()).not.toContain('The app proposes:')
    expect(page.text()).toContain('The last day is missing.')
    l = line({ treatment: 'PARTIAL_EXEMPTION', treatment_at: '2027-01-02T10:00:00Z', treatment_who: 'Mona' })
    await at.show(props())
    expect(page.text()).toContain('DECISION OR ARTICLE')
    expect(page.text()).toContain('SHARE OF THE DUTY TAKEN AWAY, %')
    expect(page.text()).toContain('Mona')
    l = line({ treatment: 'CONDITIONAL_EXEMPTION' })
    await at.show(props())
    expect(page.text()).toContain('CONDITION')
  })
})

it('the declarations of one regime, procedure, purpose or treatment', async () => {
  const rows = [
    { regime: 'HOME_USE', procedure: 'LRF', purposes: ['RAW'], treatments: ['STANDARD'] },
    { regime: 'HOME_USE', procedure: 'FNL', purposes: ['MAC'], treatments: [] },
    { regime: 'EXPORT', direction: 'EXPORT' },
  ]
  expect(filtered(rows, NO_FILTER)).toHaveLength(3)
  expect(filtered(rows, { ...NO_FILTER, regime: 'HOME_USE', procedure: 'LRF' })).toEqual([rows[0]])
  expect(filtered(rows, { ...NO_FILTER, purpose: 'MAC' })).toEqual([rows[1]])
  expect(filtered(rows, { ...NO_FILTER, treatment: 'STANDARD' })).toEqual([rows[0]])
  expect(filtered(rows, { ...NO_FILTER, way: wayAsked('EXPORT') })).toEqual([rows[2]])
  expect(wayAsked('SOMETHING')).toBe('')
  const set = vi.fn()
  const at = await partOf(DeclarationFilter, { of: { ...NO_FILTER, regime: 'EXPORT' }, set })
  page = at
  await page.press('SHOW ALL')
  expect(set).toHaveBeenCalledWith(NO_FILTER)
  await at.show({ of: NO_FILTER, set })
  expect(page.text()).not.toContain('SHOW ALL')
})

describe('the entitlement to drawback', () => {
  const right = (r: Partial<Right>): Right => ({
    ...{ line_id: 'l1', declaration_no: 'D-1', line_no: 1, item_code: 'A', description: 'Goods', currency: 'EGP' },
    ...{ paid: 1000, proven: 0.625, entitled: 625, claimed: 100, received: 50, rest: 525, last_day: '2027-06-01' },
    ...{ opened_at: null, opened_by: null, note: null, closed_at: null, closed_why: null, ...r },
  })
  const open = async (home: object | null, on = true) => {
    const server = fakeDb({ 'rpc.fn_drawback_rights': home, 'rpc.fn_drawback_right_save': null })
    client.db = server.db
    const say = { flash: vi.fn(), after: vi.fn() }
    page = await partOf(Drawback, { on, ...say })
    return { ...say, sent: () => server.last('rpc.fn_drawback_right_save', 'call') }
  }
  it('opens a paid line, and closes it only with a reason', async () => {
    const lines = [
      right({}),
      right({ line_id: 'l2', opened_at: '2027-01-01', opened_by: 'Mona' }),
      right({ line_id: 'l3', opened_at: '2027-01-01', closed_at: '2027-01-02', closed_why: 'Sold here' }),
    ]
    const m = await open({ may: true, lines })
    for (const words of ['62.5%', 'Not opened yet', 'Mona', 'Sold here', 'OPEN AGAIN'])
      expect(page.text()).toContain(words)
    await page.press('OPEN')
    expect(m.sent()).toEqual({ p: { line_id: 'l1', action: 'OPEN', note: '' } })
    expect(m.flash).toHaveBeenCalledWith('Saved', true)
    expect(m.after).toHaveBeenCalled()
  })
  it('shows no buttons to who may only look', async () => {
    await open({ may: false, lines: [right({})] })
    expect(page.at.querySelectorAll('td button')).toHaveLength(0)
  })
  it('says why it is empty', async () => {
    await open({ may: true, lines: [] })
    expect(page.text()).toContain('No drawback line with paid duty yet.')
    page.leave()
    await open({ may: true, lines: [] }, false)
    expect(page.text()).toContain('Switch on Drawback in Settings')
  })
})
