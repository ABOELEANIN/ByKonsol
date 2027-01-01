// @vitest-environment jsdom
// OPEN STEPS and the permits of authorities (docs/adr/0088): the words and pages of a step, and what a permit still covers.
import { describe, expect, it } from 'vitest'
import { authorityName, leftOn, permitFields, permitForm, stateOf, type Permit } from '@/features/steps/lib/permits'
import { ofTeam, stepName, stepPage, teamName, urgency, type OpenStep } from '@/features/steps/lib/steps'

const step = (more: Partial<OpenStep>): OpenStep => ({
  ...{ kind: 'ITEM', step: 'INVOICE', team: 'LOGISTICS', ref: 'A-1', detail: null, page: 'FILE', of: 'f1', due: null },
  ...more,
})
const permit = (more: Partial<Permit> = {}): Permit => ({
  ...{ id: 'p', authority: 'NFSA', authority_name: null, kind: 'IMPORT', no: 'N-1', issued_on: '2026-12-01' },
  ...{ valid_until: null, paper: 'n.pdf', covers: null, item: null, quantity: null, uom: null, holder: null },
  ...{ holder_name: null, late: null, ended_on: null, ended_why: null, papers: [], uses: [] },
  ...more,
})
const use = (quantity: number, back_why: string | null = null) => ({
  ...{ id: quantity, shipment_id: 's', shipment: 'S', item: 'X', uom: 'KG', on: '2027-01-01', by: null },
  ...{ quantity, back_why },
})

describe('an open step', () => {
  it('says what to do in words', () => {
    expect(stepName(step({}))).toBe('Commercial invoice, or a paper that shows the value')
    expect(stepName(step({ kind: 'STORE', step: 'RECEIVE' }))).toBe('Enter the GRN and the lot numbers')
    expect(stepName(step({ kind: 'FILE', step: 'ROUTE' }))).toBe('Choose the route of the customs file')
    expect(stepName(step({ kind: 'BACK', step: 'HS' }))).toBe('Correct the data that Customs sent back')
    expect(stepName(step({ kind: 'CHECK' }))).toBe('Data confirmed by Customs')
    expect(stepName(step({ kind: 'PERMIT', step: 'ENDED' }))).toBe('Permit ended')
    expect(stepName(step({ kind: 'PERMIT', step: 'ENTERED' }))).toBe('Permit entered')
    expect(stepName(step({ kind: 'DAY', step: 'PERMIT' }))).toBe('Permit or approval ends')
    expect(stepName(step({ step: 'NEW_ONE' }))).toBe('NEW_ONE')
    expect(teamName('WAREHOUSE')).toBe('Warehouse')
  })
  it('opens the page where it is done', () => {
    expect(stepPage(step({}))).toBe('/customs/files?file=f1')
    expect(stepPage(step({ page: 'SHIPMENT', of: 's1' }))).toBe('/shipments/s1?tab=INVOICES')
    expect(stepPage(step({ page: 'WAREHOUSE' }))).toBe('/warehouse')
    expect(stepPage(step({ page: 'TAX', of: 'd1' }))).toBe('/customs/finance?declaration=d1')
    expect(stepPage(step({ page: 'COST' }))).toBe('/customs/landed-cost')
    expect(stepPage(step({ page: 'DAY', of: 'LICENCE' }))).toBe('/customs/zones')
    expect(stepPage(step({ page: 'DAY', of: 'SOMETHING' }))).toBe('/customs/control-tower')
    expect(stepPage(step({ page: 'DAY', of: 'PERMIT' }))).toBeNull()
    expect(stepPage(step({ page: null, of: null }))).toBeNull()
  })
  it('is late after its day, and soon a week before', () => {
    expect(urgency(null, '2027-01-10')).toBeNull()
    expect(urgency('2027-01-09', '2027-01-10')).toBe('late')
    expect(urgency('2027-01-17', '2027-01-10')).toBe('soon')
    expect(urgency('2027-01-18', '2027-01-10')).toBeNull()
  })
  it('belongs to one team', () => {
    const rows = [step({}), step({ team: 'FINANCE' })]
    expect(ofTeam(rows, '')).toHaveLength(2)
    expect(ofTeam(rows, 'FINANCE')).toEqual([rows[1]])
  })
})

describe('a permit', () => {
  it('opens empty, or as it was kept', () => {
    expect(permitForm()).toMatchObject({ id: '', authority: '', quantity: '' })
    expect(permitForm(permit({ quantity: 5, uom: 'KG' }))).toMatchObject({
      id: 'p',
      quantity: '5',
      uom: 'KG',
      valid_until: '',
    })
  })
  it('asks for the name of an authority that is not on the list', () => {
    const name = permitFields([{ code: 'NFSA', name: 'Food' }]).find(f => f.key === 'authority_name')
    expect(name?.when?.({ authority: 'OTHER' })).toBe(true)
    expect(name?.when?.({ authority: 'NFSA' })).toBe(false)
    expect(authorityName(permit(), [{ code: 'NFSA', name: 'Food' }])).toBe('Food')
    expect(authorityName(permit({ authority_name: 'A ministry' }), [])).toBe('A ministry')
    expect(authorityName(permit(), [])).toBe('NFSA')
  })
  it('counts what is left, without what was taken back', () => {
    expect(leftOn(permit())).toBeNull()
    expect(leftOn(permit({ quantity: 10, uses: [use(3), use(4, 'Wrong goods')] }))).toBe(7)
  })
  it('is valid, too late or ended', () => {
    expect(stateOf(permit())).toBe('Valid')
    expect(stateOf(permit({ late: true }))).toBe('Too late')
    expect(stateOf(permit({ late: true, ended_on: '2027-01-01' }))).toBe('Ended')
  })
})
