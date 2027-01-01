// Where both sides are and what the authority of a zone allows (docs/adr/0084).
import { describe, expect, it } from 'vitest'
import { placeGiven, withArea } from '@/features/company/lib/place'
import { canSavePartner, EMPTY_PARTNER, partnerToSave } from '@/features/partners/lib/partnerList'
import { shownOf } from '@/features/customs/lib/modules'
import {
  declaredAfter,
  linkedLists,
  permitForm,
  permitReady,
  permitToSave,
  withLevel,
  type Permit,
  type Procedure,
} from '@/features/clearance/lib/permit'

describe('the place of an organization', () => {
  it('is the mainland, or a zone with its name', () => {
    expect(placeGiven({ area: '', zone: '' })).toBe(false)
    expect(placeGiven({ area: 'DOMESTIC', zone: '' })).toBe(true)
    expect(placeGiven({ area: 'FREE_ZONE', zone: ' ' })).toBe(false)
    expect(placeGiven({ area: 'ECONOMIC_ZONE', zone: 'Zone E' })).toBe(true)
  })
  it('loses the name of the zone with the zone', () => {
    const inA = { area: 'FREE_ZONE', zone: 'Zone A' }
    expect(withArea(inA, 'DOMESTIC')).toEqual({ area: 'DOMESTIC', zone: '' })
    expect(withArea(inA, 'ECONOMIC_ZONE').zone).toBe('Zone A')
  })
  it('is asked only of an organization in Egypt', () => {
    const f = { ...EMPTY_PARTNER, name: 'Mill', noTax: true }
    expect(canSavePartner(f)).toBe(false)
    expect(canSavePartner({ ...f, country: 'TR' })).toBe(true)
    expect(partnerToSave({ ...f, country: 'TR' }, 't', null)).not.toHaveProperty('area')
    const placed = { ...f, place: { area: 'DOMESTIC', zone: '' } }
    expect(canSavePartner(placed)).toBe(true)
    expect(partnerToSave(placed, 't', null)).toMatchObject({ area: 'DOMESTIC', zone: '' })
  })
  it('of the own organization is told under LIN and LOU only when it is in a zone', () => {
    expect(shownOf({ regime: { side: 'FREE_ZONE' } }).zoned).toBe(true)
    expect(shownOf({ regime: { side: 'MAINLAND' } }).zoned).toBe(false)
    expect(shownOf(null).zoned).toBe(false)
  })
})

const line = (no: number, procedure: string, process: string, more: Partial<Procedure> = {}): Procedure => ({
  ...{ no, procedure, process, name: `Name ${no}`, declares: ['ICD'], temporary: false, fits: true },
  ...more,
})
const LIST = [
  line(1, 'IMPORT', 'From Local Market'),
  line(2, 'IMPORT', 'From Outside the Country', { fits: false }),
  line(3, 'IMPORT', 'From Local Market'),
  line(17, 'EXPORT', 'Re-export', { fits: false }),
]
const permit: Permit = { now: null, authority: 'GAFI', procedures: LIST }

describe('the permit of the zone', () => {
  it('opens empty with the proposed authority, or as it was kept', () => {
    expect(permitForm(permit)).toMatchObject({ authority: 'GAFI', name: '', no: '' })
    const kept = { procedure: 17, authority: 'SCZONE', no: 'P-1', issued_on: '2026-12-01', by: null, late: false }
    expect(permitForm({ ...permit, now: { ...kept, valid_until: null, paper: null } })).toEqual({
      ...{ procedure: 'EXPORT', process: 'Re-export', name: '17', authority: 'SCZONE', no: 'P-1' },
      ...{ issued_on: '2026-12-01', valid_until: '', paper: '' },
    })
  })
  it('links the three lists, and shows first what fits the movement', () => {
    let v = withLevel(permitForm(permit), 'procedure', 'IMPORT')
    expect(linkedLists(LIST, v, false)).toMatchObject({ procedures: ['IMPORT'], processes: ['From Local Market'] })
    expect(linkedLists(LIST, v, true).processes).toEqual(['From Local Market', 'From Outside the Country'])
    v = withLevel(withLevel(v, 'process', 'From Local Market'), 'name', '3')
    expect(linkedLists(LIST, v, false).names.map(p => p.no)).toEqual([1, 3])
    expect(withLevel(v, 'procedure', 'EXPORT')).toMatchObject({ process: '', name: '' })
  })
  it('says which declarations follow', () => {
    const after = (declares: Procedure['declares']) => declaredAfter(line(1, 'IMPORT', 'x', { declares }))
    expect(after(['ICD', 'ECD'])).toBe('An ECD and an ICD follow this permit.')
    expect(after(['ECD'])).toBe('An ECD follows this permit.')
    expect(after(['ICD'])).toBe('An ICD follows this permit.')
    expect(after([])).toContain('no declaration follows')
    expect(after(null)).toContain('customs broker')
    expect(declaredAfter(undefined)).toBeNull()
  })
  it('is saved with its number and its day', () => {
    const v = { ...permitForm(permit), name: '3', no: ' P-9 ', issued_on: '2026-12-30' }
    expect(permitReady(v)).toBe(true)
    expect(permitReady({ ...v, no: ' ' })).toBe(false)
    expect(permitToSave('f1', v)).toEqual({
      ...{ id: 'f1', procedure: '3', authority: 'GAFI', no: 'P-9' },
      ...{ issued_on: '2026-12-30', valid_until: null, paper: null },
    })
  })
})
