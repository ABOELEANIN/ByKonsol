import { describe, expect, it } from 'vitest'
import {
  claimForm,
  colorOf,
  daysOf,
  dutyLeft,
  labelIn,
  lineName,
  newClaim,
  STATUSES,
  stepLabel,
  stepsFor,
  support,
  toReceive,
  uncovered,
  undecided,
  usualAmount,
  valueLeft,
  withLine,
  type Claim,
  type DutyLine,
  type ExportLine,
} from '@/features/claims/lib/claims'
import { marksOn, withTrademarkRate } from '@/features/claims/lib/trademarks'

const claim = (part: Partial<Claim>) =>
  ({
    claimed: 0,
    approved: 0,
    rejected: 0,
    received: 0,
    written_off: 0,
    recognised: 0,
    status: 'SUBMITTED',
    ...part,
  }) as Claim
const steps = (status: string, module: Claim['module'] = 'DRW') => stepsFor({ status, module }).map(s => s.action)

describe('claims for duty back and export support', () => {
  it('keeps claimed, approved, refused and received apart', () => {
    // scenario 4 of the owner's programme: 500,000 claimed, 450,000 approved, 300,000 received
    const c = claim({ claimed: 500_000, approved: 450_000, received: 300_000, status: 'PART_APPROVED' })
    expect([toReceive(c), undecided(c)]).toEqual([150_000, 50_000])
    expect([usualAmount(c, 'RECEIVE'), usualAmount(c, 'WRITE_OFF'), usualAmount(c, 'DECIDE')]).toEqual([
      150_000, 150_000, 50_000,
    ])
    expect(usualAmount(c, 'APPEAL')).toBe(0)
    // Finance books what was claimed and not refused, whether it is approved yet or not
    expect(usualAmount({ ...c, rejected: 20_000, recognised: 400_000 }, 'RECOGNISE')).toBe(80_000)
  })
  it('an appeal is about what was refused', () => {
    const c = claim({ claimed: 100, approved: 60, rejected: 40, status: 'APPEALED' })
    expect(usualAmount(c, 'DECIDE')).toBe(40)
    expect(usualAmount({ ...c, status: 'PART_APPROVED' }, 'DECIDE')).toBe(0)
  })
  it('offers only the steps that fit', () => {
    expect(steps('DRAFT')).toEqual(['REVIEW', 'CANCEL'])
    expect(steps('REVIEW')).toEqual(['APPROVE', 'BACK', 'CANCEL'])
    expect(steps('APPROVED')).toEqual(['RECEIVE', 'CLOSE', 'WRITE_OFF'])
    expect(steps('APPROVED', 'EDF')).toEqual(['RECEIVE', 'RECOGNISE', 'CLOSE', 'WRITE_OFF'])
    expect(steps('REJECTED')).toEqual(['APPEAL', 'CLOSE'])
    expect([...steps('CLOSED'), ...steps('CANCELLED')]).toEqual([])
    expect([stepLabel('REVERSE'), stepLabel('DECIDE'), stepLabel('X')]).toEqual([
      'Reversed',
      'Record the decision',
      'X',
    ])
    expect([labelIn(STATUSES, 'READY'), labelIn(STATUSES, 'NEW')]).toEqual(['Approved by us', 'NEW'])
  })
  it('counts what is left of an import line, without its own saved amount', () => {
    // scenario 2: 100,000 paid and proven, 75,000 claimed
    const l = { entitled: 100_000, claimed: 75_000 } as DutyLine
    expect([dutyLeft(l), dutyLeft(l, 35_000)]).toEqual([25_000, 60_000])
    expect(dutyLeft({ entitled: 0, claimed: 5 } as DutyLine)).toBe(0)
  })
  it('counts the value of an export line once per programme', () => {
    const l = { value: 1000, claimed: { REBATE: 400 } as Record<string, number> } as ExportLine
    expect([valueLeft(l, ' rebate '), valueLeft(l, 'rebate', 400), valueLeft(l, 'Other')]).toEqual([600, 1000, 1000])
    expect(valueLeft({ value: null, claimed: {} } as unknown as ExportLine, 'x')).toBe(0)
    const none = { addition: '', deduction: '', trademark_pct: '' }
    expect(support({ basis: '1000', rate_pct: '8', ...none })).toBe(80)
    expect(support({ basis: '333.33', rate_pct: '10', ...none })).toBe(33.33)
    expect(support({ basis: 'x', rate_pct: '', ...none })).toBe(0)
    const both = { basis: '1000', rate_pct: '8', addition: '20.10', deduction: '5.05' }
    expect(support({ ...both, trademark_pct: '' })).toBe(95.05)
    // an own trademark adds its share of the same value
    expect(support({ ...both, trademark_pct: '2' })).toBe(115.05)
    expect(support({ basis: '333.33', rate_pct: '10', ...none, trademark_pct: '1' })).toBe(36.66)
  })
  it('changes, adds and removes one line', () => {
    const one = withLine(newClaim('EDF'), 'a', { basis: '10' })
    const two = withLine(withLine(one, 'a', { rate_pct: '5' }), 'b', { amount: '1' })
    const none = { addition: '', deduction: '', adjust_rule: '', trademark_id: '', trademark_pct: '' }
    expect(two.lines).toEqual([
      { ...none, declaration_line_id: 'a', amount: '', basis: '10', rate_pct: '5' },
      { ...none, declaration_line_id: 'b', amount: '1', basis: '', rate_pct: '' },
    ])
    expect(withLine(two, 'a', null).lines.map(l => l.declaration_line_id)).toEqual(['b'])
  })
  it('opens a saved claim with empty boxes for what is not known', () => {
    const c = claim({
      ...{ id: '1', module: 'DRW', claim_no: 'D-1', programme: null, due_on: '2026-12-31' },
      lines: [
        {
          declaration_line_id: 'a',
          amount: 5,
          basis: null,
          rate_pct: null,
          addition: 0,
          deduction: 2,
          adjust_rule: 'Art. 4',
        },
      ] as Claim['lines'],
    })
    expect(claimForm(c)).toMatchObject({
      programme: '',
      due_on: '2026-12-31',
      lines: [
        {
          declaration_line_id: 'a',
          amount: '5',
          basis: '',
          rate_pct: '',
          addition: '',
          deduction: '2',
          adjust_rule: 'Art. 4',
        },
      ],
    })
  })
  it('counts suspended duty without a guarantee; one that has ended does not cover', () => {
    expect(uncovered({ suspended: 100, guarantee_used: 80, guarantee_expired: 30 })).toBe(50)
    expect(uncovered({ suspended: 100, guarantee_used: 180, guarantee_expired: 0 })).toBe(0)
    expect([colorOf(-1), colorOf(0), colorOf(30), colorOf(31)]).toEqual(['red', 'orange', 'orange', 'sec'])
  })
  it('names a line by its declaration', () => {
    expect(lineName({ declaration_no: 'ECD-1', line_no: 2, item_code: 'A' })).toBe('ECD-1 / 2 · A')
    expect(lineName({ declaration_no: null, line_no: 1, item_code: null })).toBe('— / 1')
  })
})

describe('days before a last day', () => {
  it('reads what a person types, and says when it is no list of days', () => {
    expect(daysOf('30, 7, 1')).toEqual([30, 7, 1])
    expect(daysOf('30 7;1')).toEqual([30, 7, 1])
    expect(daysOf('30، 7')).toEqual([30, 7])
    expect(daysOf('  ')).toEqual([])
    expect(daysOf('7, soon')).toBeNull()
    expect(daysOf('-1')).toBeNull()
  })
})

describe('own trademarks', () => {
  const mark = (id: string, registered_on: string, valid_to: string | null) => ({
    ...{ id, name: id, registration_no: '1', registered_with: null, registered_on, valid_to, note: null },
  })
  it('count when their registration held on the day customs released the export', () => {
    const list = [mark('old', '2020-01-01', '2026-10-31'), mark('new', '2026-10-31', null)]
    const on = (day: string | null) => marksOn(list, day).map(t => t.id)
    expect([on('2026-10-30T09:00:00Z'), on('2026-10-31T09:00:00Z')]).toEqual([['old'], ['old', 'new']])
    expect([on('2026-11-01T09:00:00Z'), on(null)]).toEqual([['new'], []])
  })
  it('a new rate starts with the source of the last one', () => {
    expect(withTrademarkRate({ rates: [] }).rates).toEqual([
      { id: 1, rate_pct: '', exports_from: '', exports_to: '', source_id: '' },
    ])
  })
})
