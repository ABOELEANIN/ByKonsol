import { describe, expect, it } from 'vitest'
import {
  EMPTY_PARTNER,
  canLookUp,
  canSavePartner,
  countryStillThere,
  listArgs,
  morePendingToFind,
  partnerToSave,
  rolesByNumber,
  shownRows,
  toggleRole,
} from '@/features/partners/lib/partnerList'
import type { Counts, ListRow } from '@/features/partners/components/partnersShared'

const row = (id: string, approval_status = 'approved') => ({ id, approval_status }) as ListRow
const counts = { roles: { VND: 2, CUS: 9 }, countries: [{ code: 'EG', name: 'Egypt', n: 3 }] } as unknown as Counts

describe('the list of external organizations', () => {
  it('asks for everything when nothing is chosen', () => {
    const f = { tenant: 't', role: '', country: '', orgType: '', category: '', q: '' }
    expect(listArgs(f, null, 100)).toEqual({
      p_tenant: 't',
      p_role: null,
      p_country: null,
      p_q: null,
      p_after: null,
      p_limit: 100,
      p_type: null,
      p_category: null,
    })
    expect(
      listArgs({ ...f, role: 'VND', country: 'EG', orgType: 'MFG', category: 'VOCC', q: 'x' }, 'C9', 500),
    ).toMatchObject({
      p_role: 'VND',
      p_country: 'EG',
      p_type: 'MFG',
      p_category: 'VOCC',
      p_q: 'x',
      p_after: 'C9',
      p_limit: 500,
    })
  })

  it('looks further for those that wait for approval until all are found or the list ends', () => {
    const rows = [row('a'), row('b', 'pending')]
    expect(shownRows(rows, false)).toHaveLength(2)
    expect(shownRows(rows, true).map(r => r.id)).toEqual(['b'])
    expect(morePendingToFind(rows, 'C2', 2)).toBe(true)
    expect(morePendingToFind(rows, 'C2', 1)).toBe(false)
    expect(morePendingToFind(rows, null, 2)).toBe(false)
  })

  it('keeps a country only while it is in the numbers, and puts the largest role first', () => {
    expect(countryStillThere('EG', counts)).toBe('EG')
    expect(countryStillThere('FR', counts)).toBe('')
    expect(countryStillThere('', counts)).toBe('')
    expect(rolesByNumber(counts)).toEqual([
      ['CUS', 9],
      ['VND', 2],
    ])
    expect(rolesByNumber(null)).toEqual([])
  })
})

describe('adding an external organization', () => {
  const full = { ...EMPTY_PARTNER, name: 'Nile Mills', tax: '100-261-175', place: { area: 'DOMESTIC', zone: '' } }

  it('needs a name, a country, a role, and a tax ID or the answer that there is none', () => {
    expect(canSavePartner(full)).toBe(true)
    expect(canSavePartner({ ...full, tax: '', noTax: true })).toBe(true)
    expect(canSavePartner({ ...full, name: '  ' })).toBe(false)
    expect(canSavePartner({ ...full, country: 'E' })).toBe(false)
    expect(canSavePartner({ ...full, roles: [] })).toBe(false)
    expect(canSavePartner({ ...full, tax: '' })).toBe(false)
    // in Egypt also where it is, and which zone (docs/adr/0084)
    expect(canSavePartner({ ...full, place: { area: '', zone: '' } })).toBe(false)
    expect(canSavePartner({ ...full, place: { area: 'FREE_ZONE', zone: ' ' } })).toBe(false)
    expect(canSavePartner({ ...full, country: 'CN', place: { area: '', zone: '' } })).toBe(true)
    // a logistics company or a customs broker works in the zones too (docs/adr/0106); a chamber of commerce is not asked
    const nowhere = { ...full, place: { area: '', zone: '' } }
    expect(canSavePartner({ ...nowhere, roles: ['LSP'] })).toBe(false)
    expect(canSavePartner({ ...nowhere, roles: ['CHM', 'BRK'] })).toBe(false)
    expect(canSavePartner({ ...nowhere, roles: ['CHM'], type: 'LSP' })).toBe(false)
    expect(canSavePartner({ ...nowhere, roles: ['CHM'] })).toBe(true)
  })

  it('looks a tax ID up only with a whole country code', () => {
    expect(canLookUp('100-261-175', 'EG')).toBe(true)
    expect(canLookUp('100-261-175', 'E')).toBe(false)
    expect(canLookUp('', 'EG')).toBe(false)
  })

  it('sends empty fields as empty, and leaves the type of a found organization alone', () => {
    const f = { ...full, type: 'MFG', noTax: true, code: 'C1' }
    expect(partnerToSave(f, 't', null)).toEqual({
      tenant_id: 't',
      name: 'Nile Mills',
      legal_name_local: null,
      country: 'EG',
      tax: '',
      partner_code: 'C1',
      alias: null,
      org_type: 'MFG',
      roles: ['VND'],
      area: 'DOMESTIC',
      zone: '',
    })
    expect(partnerToSave(f, 't', { org_id: 'o', name: 'n', is_tenant: false }).org_type).toBeNull()
  })

  it('adds and removes a role', () => {
    expect(toggleRole(['VND'], 'CUS')).toEqual(['VND', 'CUS'])
    expect(toggleRole(['VND', 'CUS'], 'VND')).toEqual(['CUS'])
  })
})
