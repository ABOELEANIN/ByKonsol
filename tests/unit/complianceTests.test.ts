import { describe, expect, it } from 'vitest'
import { blockOf, OWN_LINES } from '@/features/compliance/lib/block'
import {
  besides,
  changes,
  choices,
  compared,
  fits,
  flatRows,
  NO_FILTER,
  shown,
  type Defect,
  type FullRun,
  type Result,
  type Step,
  type Test,
} from '@/features/compliance/lib/evidence'
import { evidenceFile } from '@/features/compliance/lib/evidenceFile'
import { loadExcel } from '@/shared/lib/excel'

const test = (id: string, more: Partial<Test> = {}): Test => ({
  ...{ id, module: 'FNL', rule_id: 'R-FNL-01', requirement: '40A.2', scenario: 'F02', title: `Test ${id}` },
  ...{ purpose: 'Money', inputs: '100,800', owner: 'Finance', severity: 'CRITICAL', earlier: null },
  ...{ source: 'tests/db/compliance/20_year.sql', kit: 'abc', ...more },
})
const step = (expected: object, actual: object, n = 1): Step =>
  ({ n, actor: 'Finance', action: `Step ${n}`, channel: 'API', expected, actual, ok: true, records: null }) as Step
const result = (id: string, steps: Step[], more: Partial<Result> = {}): Result => ({
  ...{
    test_id: id,
    test: test(id),
    status: 'VERIFIED PASS',
    blocked_why: null,
    steps,
    ms: 12,
    at: '2026-12-26T10:00:00Z',
  },
  ...more,
})
const run = (results: Result[], more: Partial<FullRun> = {}) =>
  ({
    ...{ id: 'r1', run_no: 7, place: 'TEST', kind: 'ALL', what: null, status: 'DONE', asked_name: 'Asker' },
    ...{ asked_at: '2026-12-26', versions: { commit: 'c', kit: 'k', rules: '1', migration: 'm' }, gate: null },
    ...{ review: null, reviewed_name: null, passed: 1, failed: 0, blocked: 0, results, ...more },
  }) as FullRun
const defect = (more: Partial<Defect> = {}) =>
  ({
    ...{ id: 'd', defect_no: 3, test_id: 'F02', severity: 'CRITICAL', status: 'CLOSED', found_no: 5, retest_no: 7 },
    ...{ cause: 'Wrong rate', change: 'Rate read by date', responsible: 'Dana', ...more },
  }) as Defect

describe('expected against actual', () => {
  it('shows how far a number is off, one cent included', () => {
    expect(compared(step({ charge: 2016 }, { charge: 2016.01 }))[0]).toMatchObject({ same: false, difference: '0.01' })
    expect(compared(step({ charge: 2016 }, { charge: 2016 }))[0]).toMatchObject({ same: true, difference: '0' })
  })
  it('does not take a missing figure, or a figure as text, for the expected one', () => {
    expect(compared(step({ charge: 0 }, {}))[0]).toMatchObject({ same: false, difference: 'DIFFERENT' })
    expect(compared(step({ charge: 5 }, { charge: '5' }))[0]?.same).toBe(false)
  })
  it('compares lists and answers as a whole', () => {
    expect(compared(step({ lots: [1, 2], ok: true }, { lots: [1, 2], ok: true })).every(c => c.same)).toBe(true)
    expect(compared(step({ lots: [1, 2] }, { lots: [2, 1] }))[0]?.same).toBe(false)
  })
  it('keeps what was read back beside the expected fields', () => {
    expect(besides(step({ ok: false }, { ok: false, code: 'OVER', note: null }))).toEqual([['code', 'OVER']])
    expect([shown(null), shown(1600), shown([1])]).toEqual(['—', '1600', '[1]'])
  })
})

describe('filters and comparing runs', () => {
  const line = { test: test('F02'), status: 'VERIFIED FAIL' as const, at: '2026-12-26T10:00:00Z' }
  it('filters by module, rule, scenario, outcome, day and words', () => {
    const ok = (f: Partial<typeof NO_FILTER>) => fits({ ...NO_FILTER, ...f })(line)
    expect([ok({}), ok({ module: 'FNL' }), ok({ words: ' f02' }), ok({ from: '2026-12-26' })]).toEqual([
      true,
      true,
      true,
      true,
    ])
    expect([ok({ module: 'EZN' }), ok({ rule: 'R-X' }), ok({ scenario: 'P01' })]).toEqual([false, false, false])
    expect([ok({ status: 'BLOCKED' }), ok({ from: '2026-12-27' }), ok({ words: 'zone' })]).toEqual([
      false,
      false,
      false,
    ])
    expect(fits({ ...NO_FILTER, from: '2026-12-01' })({ ...line, at: null })).toBe(false)
    expect(choices([test('A'), test('B'), test('C', { module: 'EZN' })], 'module')).toEqual(['FNL', 'EZN'])
  })
  it('finds other outcomes, other figures and tests that one run does not have', () => {
    const a = run([result('A', [step({ x: 1 }, { x: 1 })]), result('B', [step({ x: 1 }, { x: 1 })]), result('C', [])])
    const b = run([
      result('A', [step({ x: 1 }, { x: 1 })]),
      result('B', [step({ x: 2 }, { x: 2 })]),
      result('D', [], { status: 'BLOCKED' }),
    ])
    expect(changes(a, b).map(c => [c.id, c.before, c.after, c.figures])).toEqual([
      ['B', 'VERIFIED PASS', 'VERIFIED PASS', 'OTHER FIGURES'],
      ['C', 'VERIFIED PASS', 'NOT RUN', '—'],
      ['D', 'NOT RUN', 'BLOCKED', '—'],
    ])
  })
})

describe('the evidence of a test', () => {
  const good = result('F02', [step({ charge: 2016 }, { charge: 2016, code: 'DUE' })])
  const wrong = result('F03', [step({ charge: 2016 }, { charge: 2015 })], { status: 'VERIFIED FAIL' })
  const blocked = result('F04', [], { status: 'BLOCKED', blocked_why: 'No rate' })
  const part = (r: Result, head: string, d: Defect[] = []) => blockOf(run([r]), r, d).find(p => p.head === head)?.lines

  it('has the ten parts in the fixed order', () => {
    expect(blockOf(run([good]), good, []).map(p => p.head)).toEqual(
      'TEST,PURPOSE,DEMO INPUTS,STEPS,EXPECTED,ACTUAL,DIFFERENCE,OUTCOME,EVIDENCE,CORRECTION'.split(','),
    )
  })
  it('says what is off, what blocked it, and what was corrected', () => {
    expect(part(good, 'DIFFERENCE')).toEqual(['1. none'])
    expect(part(good, 'ACTUAL')).toEqual(['1. charge = 2016', '1. code: DUE'])
    expect(part(wrong, 'DIFFERENCE')).toEqual(['1. charge: -1'])
    expect(part(blocked, 'OUTCOME')).toContain('No rate')
    expect(part(good, 'CORRECTION')).toEqual([OWN_LINES[1]])
    expect(part(good, 'CORRECTION', [defect(), defect({ test_id: 'F03' })])).toEqual([
      '3 · CRITICAL · CLOSED · 5 · 7 · Wrong rate · Rate read by date · Dana',
    ])
  })
  it('gives one flat line for each compared field, and one for a test without steps', () => {
    const rows = flatRows(run([]), [good, wrong, blocked])
    expect(rows.map(r => [r.test, r.expected, r.actual, r.difference, r.same])).toEqual([
      ['F02', '2016', '2016', '0', true],
      ['F03', '2016', '2015', '-1', false],
      ['F04', '', '', '', ''],
    ])
    expect(rows[2]?.action).toBe('No rate')
  })
  it('writes the Excel file with summary, blocks and flat list, right to left for Arabic', async () => {
    const all = [good, wrong, blocked]
    const say = (t: string) => t
    const blob = await evidenceFile(run(all, { review: 'ACCEPTED', reviewed_name: 'Rev' }), all, [], { say, rtl: true })
    const Excel = await loadExcel()
    const book = new Excel.Workbook()
    await book.xlsx.load(await blob.arrayBuffer())
    expect(book.worksheets.map(s => s.name)).toEqual(['SUMMARY', 'EVIDENCE', 'FLAT LIST'])
    expect(book.worksheets[0]?.views[0]?.rightToLeft).toBe(true)
    expect(book.worksheets[2]?.rowCount).toBe(4)
    expect(JSON.stringify(book.worksheets[1]?.getSheetValues())).toContain('charge: -1')
  })
})
