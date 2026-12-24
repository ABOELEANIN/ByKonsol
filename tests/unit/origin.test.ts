import { describe, expect, it } from 'vitest'
import {
  choices,
  endingSoon,
  hasAlternatives,
  labelIn,
  KINDS,
  proofForm,
  proofPayload,
  qty,
  registerFile,
  stateName,
  stepsFor,
  withLine,
  type Home,
  type Proof,
} from '@/features/origin/lib/origin'

const line = { item_code: 'YARN', quantity: 5, uom: 'KG', lot_no: 'A|1', consumption_id: null, determination_id: null }
const proof = (p: Partial<Proof>) => ({ status: 'CONFIRMED', days_left: 5, lines: [line], ...p }) as Proof

describe('a proof of origin', () => {
  it('is never called "rule met" when no rule stands behind it', () => {
    expect(stateName({ direction: 'ISSUED', scheme_code: 'X', state: 'QUALIFIED' })).toBe('Rule met')
    expect(stateName({ direction: 'RECEIVED', scheme_code: 'X', state: 'QUALIFIED' })).toBe('Verified')
    expect(stateName({ direction: 'ISSUED', scheme_code: null, state: 'CONDITIONAL' })).toBe('Not verified yet')
    expect(stateName({ direction: 'RECEIVED', scheme_code: null, state: 'EXPIRED' })).toBe('Expired')
  })
  it('offers the steps of its status only', () => {
    const steps = (status: Proof['status']) => stepsFor({ status }).map(s => s.action)
    expect(steps('DRAFT')).toEqual(['CONFIRM', 'REVOKE'])
    expect(steps('CONFIRMED')).toEqual(['VERIFY', 'SUSPEND', 'REVOKE'])
    expect(steps('SUSPENDED')).toEqual(['RESUME', 'REVOKE'])
    expect(steps('REVOKED')).toEqual([])
  })
  it('warns of confirmed proofs that end soon, the first one on top', () => {
    const list = [
      proof({ id: 'later', days_left: 30 }),
      proof({ id: 'today', days_left: 0 }),
      proof({ id: 'far', days_left: 31 }),
      proof({ id: 'over', days_left: -1 }),
      proof({ id: 'open', days_left: null }),
      proof({ id: 'draft', status: 'DRAFT' }),
    ]
    expect(endingSoon(list).map(p => p.id)).toEqual(['today', 'later'])
  })
  it('goes to the database with an export number, or with the goods and lot it came with', () => {
    const received = proofForm(proof({ direction: 'RECEIVED' }), '2026-12-24')
    expect(received.issued_on).toBe('2026-12-24')
    expect(proofPayload(received).lines).toEqual([{ item_code: 'YARN', lot_no: 'A|1', quantity: '5' }])
    const issued = withLine(proofForm({ lines: [{ ...line, lot_no: null, consumption_id: 7 }] }, '2026-12-24'))
    expect(issued.lines.map(l => l.id)).toEqual([1, 2])
    expect(proofPayload(issued).lines[0]).toEqual({ consumption_id: '7', quantity: '5', ex_works: '' })
  })
  it('names exports and lots in its lists, and unknown codes as they are', () => {
    const home = {
      exports: [
        {
          consumption_id: 7,
          item_code: 'SHIRT',
          quantity: 1000,
          uom: 'PCS',
          as_of: '2026-12-01',
          declaration_no: null,
        },
      ],
      lots: [{ item_code: 'YARN', lot_no: 'A|1', quantity: 5 }],
    } as Home
    expect(choices(home, 'ISSUED')).toEqual([{ value: '7', label: 'SHIRT · 1,000 PCS · 2026-12-01' }])
    expect(choices(home, 'RECEIVED')).toEqual([{ value: 'YARN|A|1', label: 'YARN · A|1 · 5' }])
    expect([labelIn(KINDS, 'NEW'), labelIn(KINDS, null), qty(null)]).toEqual(['NEW', '—', '—'])
  })
  it('says that one set of rules is enough only when there are several', () => {
    expect(hasAlternatives([{ rule_set: 'A' }, { rule_set: 'B' }])).toBe(true)
    expect(hasAlternatives([{ rule_set: '*' }, { rule_set: 'A' }, { rule_set: 'A' }])).toBe(false)
  })
  it('has one row per line of goods in its file', () => {
    const rows = registerFile([proof({ proof_no: 'P-1', lines: [line, { ...line, lot_no: 'B' }] })])
    expect(rows.map(r => `${r.NUMBER} ${r.LOT}`)).toEqual(['P-1 A|1', 'P-1 B'])
  })
})
