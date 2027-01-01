import { describe, expect, it } from 'vitest'
import {
  atRisk,
  entryForm,
  facilityForm,
  labelIn,
  missingWords,
  periodForm,
  quarterEnd,
  ruleForm,
  ruleName,
  statement,
  STATES,
  tone,
  withExport,
  type Entry,
  type Export,
  type Facility,
  type Home,
  type Period,
  type Result,
  type Rule,
} from '@/features/qiz/lib/qiz'

const result = (state: string) =>
  ({ exports: 1000, exports_outside: 0, inputs_unproven: 0, rules: [], state }) as Result
const period = {
  ...{ id: 'p', facility_id: 'f', facility: 'Mill', first_day: '2026-01-01', last_day: '2026-03-31' },
  ...{ currency: 'USD', status: 'OPEN', note: null, days_left: 4, result: result('NOT_MET') },
} as Period
const input = {
  ...{ id: 'e', kind: 'INPUT', content: 'ISRAEL', day: '2026-02-01', partner: 'Supplier', document_ref: 'I-1' },
  ...{ description: null, amount: 5000, currency: 'EGP', fx_rate: 0.02, evidence_ref: null, evidence_until: null },
  ...{ declaration_line_id: null, direct_shipment: null, value: 100, state: 'NO_EVIDENCE', missing: null },
} as Entry

describe('a period of a qualified zone', () => {
  it('begins the day after the last one of the same factory, in its currency', () => {
    const home = {
      facilities: [{ id: 'f' }, { id: 'g' }],
      periods: [period, { ...period, first_day: '2025-10-01', last_day: '2025-12-31', currency: 'EGP' }],
    } as Home
    expect(periodForm(home)).toMatchObject({
      facility_id: 'f',
      first_day: '2026-04-01',
      last_day: '2026-06-30',
      currency: 'USD',
    })
    expect(periodForm(home, 'g')).toMatchObject({ first_day: '', currency: 'USD' })
    expect(periodForm({ facilities: [], periods: [] } as unknown as Home).facility_id).toBe('')
  })
  it('ends a period with its calendar quarter', () => {
    const ends = ['2026-01-01', '2026-06-30', '2026-11-15', '2028-02-29', ''].map(quarterEnd)
    expect(ends).toEqual(['2026-03-31', '2026-06-30', '2026-12-31', '2028-03-31', ''])
  })
  it('is at risk only while it is open and would fail', () => {
    expect(atRisk(period)).toBe(true)
    expect(atRisk({ ...period, status: 'CLOSED' })).toBe(false)
    expect(atRisk({ ...period, result: result('CONDITIONAL') })).toBe(false)
    expect(atRisk({ ...period, result: result('NOT_ASSESSED') })).toBe(false)
  })
  it('never colours a result with a condition as met', () => {
    expect(['MET', 'CONDITIONAL', 'EVIDENCE_MISSING', 'NOT_MET'].map(tone)).toEqual(['good', 'open', 'open', 'bad'])
    expect(labelIn(STATES, 'CONDITIONAL')).toBe('Met, rule not confirmed')
    expect(labelIn(STATES, 'NEW_CODE')).toBe('NEW_CODE')
    expect(ruleName('ISRAELI_CONTENT')).toBe('ISRAELI CONTENT')
  })
  it('has a statement with its rules first and then every entry', () => {
    const rule = { rule_code: 'R', counts: ['ISRAEL'], min_pct: 10, counted: 0, open: 100, base: 1000, needed: 100 }
    const rows = statement(
      {
        ...period,
        result: { ...result('x'), rules: [{ ...rule, difference: -100, share: 0, state: 'EVIDENCE_MISSING' }] },
      },
      [input],
    )
    expect(rows[0]).toMatchObject({ factory: 'Mill', line: 'RULE', name: 'R', required_pct: 10, difference: -100 })
    expect(rows[1]).toMatchObject({ line: 'INPUT', name: 'ISRAEL', document: 'I-1', amount: 5000, value: 100 })
  })
})

describe('the forms', () => {
  it('show what is saved, and empty boxes for the rest', () => {
    expect(facilityForm({ name: 'Mill', zone: null } as Facility)).toMatchObject({ name: 'Mill', zone: '', id: '' })
    expect(ruleForm({ min_pct: 11.7, counts: ['EGYPT'] } as Rule)).toMatchObject({ min_pct: '11.7', counts: ['EGYPT'] })
    expect(ruleForm().counts).toEqual([])
    expect(entryForm(period, 'INPUT', input)).toMatchObject({ amount: '5000', fx_rate: '0.02', direct_shipment: '' })
    expect(entryForm(period, 'EXPORT')).toMatchObject({ period_id: 'p', currency: 'USD', amount: '', kind: 'EXPORT' })
  })
  it('take over what the declaration of an export says, and keep the rest', () => {
    const f = { ...entryForm(period, 'EXPORT'), partner: 'Buyer', day: '2026-01-05' }
    const x = { id: 'l', declaration_no: 'X', item_code: 'SHIRT', day: null, amount: 70, currency: 'EUR' } as Export
    expect(withExport(f, x)).toMatchObject({
      ...{ declaration_line_id: 'l', amount: '70', currency: 'EUR', description: 'SHIRT' },
      ...{ partner: 'Buyer', day: '2026-01-05' },
    })
    expect(withExport({ ...f, declaration_line_id: 'l' }, undefined).declaration_line_id).toBe('')
  })
  it('name the papers that an export still lacks', () => {
    expect(missingWords({ missing: ['SALE', 'DIRECT'] } as Entry)).toEqual(['Evidence of the sale', 'Direct shipment'])
    expect(missingWords(input)).toEqual([])
  })
})
