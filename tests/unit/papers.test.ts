import { describe, expect, it } from 'vitest'
import type { Claim, Guarantee, Source } from '@/features/claims/lib/claims'
import { claimFile, claimsFile, guaranteesFile, sourcesFile, sourcesToShow } from '@/features/claims/lib/files'
import {
  inTime,
  lateFor,
  named,
  programmeForm,
  programmeOf,
  ratesFor,
  withRate,
  type Programme,
} from '@/features/claims/lib/programmes'
import { licenceForm, licenceState, type Licence } from '@/features/zones/lib/licences'

const rates = [
  { sector: 'Any', hs_prefix: null, rate_pct: 2 },
  { sector: 'Food', hs_prefix: '11', rate_pct: 5 },
  { sector: 'Flour', hs_prefix: '1101', rate_pct: 6 },
  { sector: 'Steel', hs_prefix: '72', rate_pct: 8 },
]
const programme = {
  ...{ id: 'g', name: 'Rebate 1', source_id: 's', exports_from: '2026-07-01', exports_to: '2026-12-31' },
  ...{ apply_by: '2027-01-31', ceiling: null, currency: null, without_zones: true, conditions: null, rates },
} as Programme

describe('support programmes', () => {
  it('finds a programme however its name was typed', () => {
    expect(programmeOf([programme], ' REBATE 1 ')?.id).toBe('g')
    expect(programmeOf([programme], '')).toBeUndefined()
  })
  it('gives the rates of an HS code, the closest one first', () => {
    expect(ratesFor(programme, '1101.00').map(r => r.rate_pct)).toEqual([6, 5, 2])
    expect(ratesFor(programme, null).map(r => r.rate_pct)).toEqual([2])
  })
  it('counts exports of its days only, the first and the last one too', () => {
    const on = (day: string | null) => inTime(programme, day)
    expect([
      on('2026-06-30T10:00:00Z'),
      on('2026-07-01'),
      on('2026-12-31T23:00:00Z'),
      on('2027-01-01'),
      on(null),
    ]).toEqual([false, true, true, false, false])
    expect(inTime({ exports_from: '2026-07-01', exports_to: null }, '2030-01-01')).toBe(true)
  })
  it('knows a claim that is sent too late', () => {
    expect(lateFor([programme], { programme: 'Rebate 1' }, '2027-01-31')).toBe(false)
    expect(lateFor([programme], { programme: 'Rebate 1' }, '2027-02-01')).toBe(true)
    expect(lateFor(undefined, { programme: null }, '2027-02-01')).toBe(false)
  })
  it('drops the rates only when another programme of the list is named', () => {
    const f = { programme: 'Typed', lines: [{ rate_pct: '3' }] }
    expect(named(f, 'Typed 2', [programme]).lines).toEqual([{ rate_pct: '3' }])
    expect(named(f, 'rebate 1', [programme]).lines).toEqual([{ rate_pct: '' }])
  })
  it('opens with its rates, and adds one with a number of its own', () => {
    expect(programmeForm().rates).toHaveLength(1)
    const f = programmeForm(programme)
    expect(f).toMatchObject({ name: 'Rebate 1', ceiling: '', currency: 'EGP', without_zones: true })
    expect(withRate({ ...f, rates: f.rates.slice(2) }).rates.map(r => r.id)).toEqual([3, 4, 5])
    expect(f.rates[0]).toEqual({ id: 1, sector: 'Any', hs_prefix: '', rate_pct: '2' })
  })
})

describe('licences of a zone', () => {
  const state = (valid_from: string, valid_to: string | null) => licenceState({ valid_from, valid_to }, '2026-12-24')
  it('holds on its first and last day', () => {
    expect(state('2026-12-25', null)).toBe('LATER')
    expect(state('2026-12-24', null)).toBe('HOLDS')
    expect(state('2026-01-01', '2026-12-24')).toBe('ENDS')
    expect(state('2026-01-01', '2026-12-23')).toBe('OVER')
    expect(state('2026-01-01', '2027-02-22')).toBe('ENDS')
    expect(state('2026-01-01', '2027-02-23')).toBe('HOLDS')
  })
  it('shows empty boxes for what is not known', () => {
    expect(licenceForm({ licence_no: 'L', valid_to: null, goods: ['A'] } as Licence)).toMatchObject({
      ...{ licence_no: 'L', valid_to: '', goods: ['A'], regime: 'FREE_ZONE' },
    })
    expect(licenceForm().goods).toEqual([])
  })
})

describe('lists to download', () => {
  const claim = {
    ...{ claim_no: 'C-1', module: 'EDF', status: 'PART_APPROVED', currency: 'EGP', programme: 'Rebate 1' },
    ...{ claimed: 500000.3, approved: 450000.1, rejected: 0, received: 300000, written_off: 0 },
    lines: [{ declaration_no: 'E-1', line_no: 1, item_code: 'A', basis: 100, rate_pct: 5, amount: 5 }],
  } as Claim
  it('has the money of each claim, without the small errors of a computer', () => {
    expect(claimsFile([claim])[0]).toMatchObject({
      ...{ CLAIM: 'C-1', STATUS: 'Partly approved', CLAIMED: 500000.3, UNDECIDED: 50000.2, 'TO RECEIVE': 150000.1 },
      LINES: 1,
    })
    expect(claimFile(claim)).toEqual([expect.objectContaining({ DECLARATION: 'E-1', 'RATE %': 5, AMOUNT: 5 })])
  })
  it('has what is free of each guarantee', () => {
    const g = { guarantee_no: 'G', kind: 'BANK', scheme: 'ANY', amount: 1000, used: 300.1 } as Guarantee
    expect(guaranteesFile([g])[0]).toMatchObject({ KIND: 'Bank guarantee', FOR: 'Any regime', FREE: 699.9 })
  })
})

describe('legal sources to confirm', () => {
  const source = {
    ...{ id: 's', module: 'COO', authority: 'A', regulation: 'Protocol', article: '2', says: 'At most 60 %' },
    ...{ url: 'https://example.com/p', evidence: 'OFFICIAL', verified_on: null, note: null },
  } as Source
  const sources = [source, { ...source, id: 'q', module: 'QIZ', verified_on: '2026-12-24' }]
  it('shows all of them, one module, or the ones that wait for a person', () => {
    const ids = (shown: string) => sourcesToShow(sources, shown).map(s => s.id)
    expect([ids(''), ids('OPEN'), ids('QIZ'), ids('EDF')]).toEqual([['s', 'q'], ['s'], ['q'], []])
  })
  it('leaves room for the answer of the specialist', () => {
    expect(sourcesFile([source])[0]).toMatchObject({
      ...{ FOR: 'Certificate of origin', LAW: 'Protocol', 'WHERE FROM': 'Page of the authority' },
      ...{ CONFIRMED: null, 'RIGHT OR WRONG': '', REMARK: '' },
    })
  })
})
