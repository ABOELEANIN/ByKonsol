// ENGINEERING HEALTH: how a value is judged, and that nothing is shown that was not measured.
import { describe, expect, it } from 'vitest'
import criteriaFile from '../../docs/engineering/criteria.json'
import fr from '@/infra/i18n/dict/fr.json'
import { SECTIONS, countOf, healthRows, healthText, stateOf, trendLine, worstOf } from '@/features/admin/lib/health'
import { codeMeasures, lastOf, scoreOf } from '@/features/admin/lib/healthCode'

const measured = (key: string, value: number | null) => ({
  ...{ key, value, n: 1, measured_at: '2026-12-23T00:00:00Z', previous: null, previous_on: null, trend: null },
})

describe('stateOf', () => {
  it.each([
    ['high', 99.9, 99.9, 'ON TARGET'],
    ['high', 99.9, 99.8, 'HIGH'],
    ['low', 0, 0, 'ON TARGET'],
    ['low', 0, 1, 'HIGH'],
    ['low', 0, null, 'NOT MEASURED'],
    ['low', 0, undefined, 'NOT MEASURED'],
    ['low', null, 12, 'INFORMATION'],
    ['low', null, null, 'NOT MEASURED'],
  ] as const)('%s, target %s, value %s: %s', (best, target, value, state) =>
    expect(stateOf({ best, target, risk: 'HIGH' }, value)).toBe(state),
  )
})

describe('healthRows', () => {
  it('has the 16 sections, each measure once, and a source for each', () => {
    expect(SECTIONS).toHaveLength(16)
    const all = SECTIONS.flatMap(s => s.measures)
    expect(new Set(all.map(m => m.key)).size).toBe(all.length)
    expect(all.filter(m => !m.source || (m.target != null && !m.step))).toEqual([])
  })
  it('says NOT MEASURED for everything when nothing was measured', () => {
    const rows = healthRows([]).flatMap(s => s.rows)
    expect(rows.every(r => r.state === 'NOT MEASURED' && r.value === null)).toBe(true)
  })
  it('puts a value in its row, and shows the most serious state of a section', () => {
    const availability = healthRows([measured('uptime.pct', 100), measured('jobs.pct', 98)])[1].rows
    expect(availability.map(r => r.state)).toEqual(['ON TARGET', 'HIGH'])
    expect(worstOf(availability)).toBe('HIGH')
    expect(countOf(availability, ['ON TARGET', 'LOW'])).toBe(1)
    expect(worstOf([])).toBe('NOT MEASURED')
  })
  it('has every word in the dictionaries', () => {
    const words = SECTIONS.flatMap(s => [s.title, ...s.measures.flatMap(m => [m.name, m.source, m.step])]).filter(
      Boolean,
    )
    expect(words.filter(w => !(w in fr))).toEqual([])
  })
})

describe('healthText', () => {
  it.each([
    ['', null, '—'],
    ['s', 2500, '2.50 s'],
    ['shift', 100, '0.10'],
    ['%', 99.95, '99.95%'],
    ['MB', 1234.5, '1,234.5 MB'],
    ['', 0, '0'],
  ] as const)('%s %s: %s', (unit, value, text) => expect(healthText(unit, value)).toBe(text))
})

describe('trendLine', () => {
  it('needs two values, puts the highest on top, and stays in the middle when nothing changed', () => {
    expect(trendLine([null, 5])).toBe('')
    expect(trendLine([1, null, 3, 2])).toBe('0,18 50,2 100,10')
    expect(trendLine([4, 4])).toBe('0,10 100,10')
  })
})

describe('the measures of the source code', () => {
  it('count the score as the scorecard does', () => {
    const list = ['pass', 'partial', 'fail', 'unverified'].map((status, i) => ({ id: `A-${i}`, weight: 4, status }))
    expect(scoreOf(list)).toBe(6)
    const score = codeMeasures().find(m => m.key === 'score.total')
    expect(score).toMatchObject({ value: scoreOf(criteriaFile.criteria), measured_at: criteriaFile.measuredAt })
  })
  it('take the value of an earlier day as the previous one', () => {
    const points = [1, 2, 3].map((value, i) => ({ on: ['2026-12-21', '2026-12-22', '2026-12-22'][i], value }))
    expect(lastOf('k', points)).toMatchObject({ value: 3, previous: 1, previous_on: '2026-12-21', trend: [1, 2] })
    expect(lastOf('k', points.slice(0, 1))).toMatchObject({ value: 1, previous: null, trend: [] })
  })
  it('belong to a measure on the screen', () => {
    const keys = SECTIONS.flatMap(s => s.measures.map(m => m.key))
    expect(codeMeasures().filter(m => !keys.includes(m.key))).toEqual([])
  })
})
