// @vitest-environment jsdom
// Port of filing, of loading and of discharge: on a declaration, in the list of places and in the numbers by place.
import { act, createElement, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { Places } from '@/features/customs/components/declaration/Places'
import { ByPlace } from '@/features/customs/components/places/ByPlace'
import { PlacesTab } from '@/features/customs/components/places/PlacesTab'
import type { Customs } from '@/features/customs/hooks/useCustoms'
import type { Dec } from '@/features/customs/lib/customs'
import { forForm } from '@/features/customs/lib/declaration'
import { isNeeded, needsReason, placeHint, purpose, type PlaceRow } from '@/features/customs/lib/places'

let page: Awaited<ReturnType<typeof partOf<object>>>
let server: ReturnType<typeof fakeDb>
const flash = vi.fn()
const openDeclaration = vi.fn()
const start = (answers: Record<string, unknown>) => {
  server = fakeDb(answers)
  client.db = server.db
}
const OFFICE: PlaceRow = {
  ...{ code: 'EGCAI', name: 'Cairo', name_ar: 'القاهرة', country: 'EG', country_name: 'Egypt', region: null },
  ...{ modes: 'Air, Road', office_code: '0214', own_code: 'C-1', own: true, confirmed: true },
}
beforeEach(() => vi.clearAllMocks())
afterEach(() => page?.leave())

describe('the rules of the three places', () => {
  it('an import needs filing and discharge, an export filing and loading', () => {
    const need = (decl_type: string) =>
      (['POF', 'POL', 'POD'] as const).filter(r => isNeeded({ decl_type, lines: [] }, r))
    expect([need('ICD'), need('ECD')]).toEqual([
      ['POF', 'POD'],
      ['POF', 'POL'],
    ])
    expect(purpose({ decl_type: 'ECD', lines: [] }, 'POF')).toBe('POF_EXPORT')
    expect(purpose({ decl_type: 'ICD', lines: [] }, 'POL')).toBe('POL')
  })

  it('only a place that is changed at customs needs a reason', () => {
    const kept = forForm({ status: 'LODGED', customs_office: 'EGCAI', discharge_place: 'EGALY', lines: [] })
    expect(needsReason(kept)).toBe(false)
    expect(needsReason({ ...kept, loading_place: 'CNSHA' })).toBe(false)
    expect(needsReason({ ...kept, discharge_place: 'EGSOK' })).toBe(true)
    expect(
      needsReason({ ...forForm({ status: 'DRAFT', customs_office: 'EGCAI', lines: [] }), customs_office: 'X' }),
    ).toBe(false)
  })

  it('a place shows its codes, or how it is reached', () => {
    expect(placeHint(OFFICE)).toBe('★ · C-1 · 0214')
    expect(placeHint({ ...OFFICE, own: false, own_code: null, office_code: null })).toBe('Air, Road')
  })
})

describe('the places of a declaration', () => {
  let dec: Dec
  const m = {
    home: { declarations: [{ id: 'i1', decl_type: 'ICD', declaration_no: 'ICD-7', status: 'RELEASED' }] },
  } as unknown as Customs
  const open = async (first: Dec) => {
    start({ 'rpc.fn_cst_places': [OFFICE] })
    const Form = () => {
      const [now, setDec] = useState(first)
      dec = now
      return createElement(Places, { m, dec: now, set: part => setDec(d => ({ ...d, ...part })) })
    }
    page = await partOf<object>(Form, {})
  }

  it('the port of discharge is copied to filing only by hand, and has to be confirmed', async () => {
    await open({ decl_type: 'ICD', discharge_place: 'EGALY', lines: [] })
    expect(dec.customs_office).toBeUndefined()
    await page.press('COPY THE PORT OF DISCHARGE TO FILING')
    expect(dec).toMatchObject({ customs_office: 'EGALY', filing_confirmed: false })
    await page.press('This declaration is really filed at the port of the goods')
    expect(dec.filing_confirmed).toBe(true)
  })

  it('the own places stand there before anything is typed', async () => {
    await open({ decl_type: 'ECD', lines: [] })
    const [box] = page.at.querySelectorAll('input')
    await act(async () => box!.focus())
    await act(() => new Promise(done => setTimeout(done, 280)))
    expect(server.last('rpc.fn_cst_places', 'call')).toMatchObject({ p_role: 'POF_EXPORT', p_q: '' })
    await act(async () => page.at.querySelector<HTMLElement>('[role=option]')!.click())
    expect(dec.customs_office).toBe('EGCAI')
    expect(page.at.textContent).not.toContain('This declaration is really filed')
  })

  it('goods that leave again name their import, and a changed place its reason', async () => {
    const place_changes = [{ place: 'POD', old: 'EGALY', new: 'EGSOK', reason: 'Ship', at: '2026-12-02', by: null }]
    await open({
      ...forForm({ decl_type: 'ECD', status: 'LODGED', loading_place: 'EGALY', lines: [] }),
      ...{ regime: 'RE_EXPORT', loading_place: 'EGSOK', place_changes: place_changes as Dec['place_changes'] },
    })
    await page.type('i1', 'select')
    expect(dec.original_ids).toEqual(['i1'])
    await page.press('ICD-7 ×')
    expect(dec.original_ids).toEqual([])
    await page.fill('WHY THE PLACE CHANGES', 'Ship went to Sokhna')
    expect(dec.place_reason).toBe('Ship went to Sokhna')
    expect(page.text()).toContain('2026-12-02 · POD · EGALY → EGSOK · Ship')
  })
})

describe('the tab PLACES', () => {
  const HOME = {
    places: [
      {
        ...{ place_code: 'EGCAI', name: 'Cairo', for_filing: true, for_loading: false, for_discharge: false },
        ...{ own_code: 'C-1', office_code: null, note: null, proof_ref: null, proof_on: null, proof_by: null },
        unconfirmed: ['POF_EXPORT'],
      },
    ],
    refused: [
      {
        id: 'd3',
        declaration_no: 'ICD-3',
        decl_type: 'ICD',
        status: 'DRAFT',
        place: 'POD',
        code: 'EGOLD',
        why: 'CLOSED',
      },
    ],
    open: [{ id: 'd1', declaration_no: null, decl_type: 'ICD', status: 'LODGED', missing: ['POF', 'POD'] }],
    differs: [
      {
        ...{ id: 'd2', declaration_no: 'ICD-2', decl_type: 'ICD', shipment: 'IM-1', place: 'POD' },
        ...{ declared: 'EGALY', shipped: 'EGSOK' },
      },
    ],
  }
  const m = { flash, openDeclaration } as unknown as Customs

  it('shows what lacks a place or differs, and opens it', async () => {
    start({ 'rpc.fn_cst_places_home': HOME })
    page = await partOf<object>(PlacesTab as never, { m })
    expect(page.text()).toContain('Port of filing is missingPort of discharge is missing')
    expect(page.text()).toContain('IM-1PODEGALYEGSOK')
    expect(page.text()).toContain('Filing of exports is not confirmed')
    expect(page.text()).toContain('Not in use any more')
    await page.press('OPEN')
    expect(openDeclaration).toHaveBeenCalledOnce()
  })

  it('a place is edited and saved; a refusal is told', async () => {
    let refuse = true
    start({
      'rpc.fn_cst_places_home': HOME,
      'rpc.fn_cst_place_save': () => (refuse ? { error: { message: 'Only a manager' } } : null),
    })
    page = await partOf<object>(PlacesTab as never, { m })
    await page.press('EDIT')
    await page.fill('CODE OF THE CUSTOMS OFFICE', '0214')
    await page.press('Goods are loaded here (POL)')
    await page.fill('PAPER THAT PROVES ITS USE', 'LTR-9')
    await page.fill('DAY OF THE PAPER', '2026-12-01')
    await page.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('Only a manager', false)
    refuse = false
    await page.press('SAVE')
    expect(server.last('rpc.fn_cst_place_save', 'call')).toMatchObject({
      p: {
        place_code: 'EGCAI',
        for_filing: true,
        for_loading: true,
        office_code: '0214',
        proof_ref: 'LTR-9',
        proof_on: '2026-12-01',
      },
    })
    expect(flash).toHaveBeenLastCalledWith('Saved')
  })

  it('a list that cannot be read says why', async () => {
    start({ 'rpc.fn_cst_places_home': { error: { message: 'Switched off' } } })
    page = await partOf<object>(PlacesTab as never, { m })
    expect(page.text()).toContain('Switched off')
  })
})

describe('numbers by place', () => {
  const ROW = {
    ...{ key: 'EGCAI', name: 'Cairo', currency: 'EGP', imports: 2, exports: 1, import_value: 1500, export_value: null },
    ...{ no_rate: 1, duty: 75, vat: 220.5, clear_days: 3.5, dwell_days: null },
    costs: [{ code: 'DDEM', currency: 'USD', amount: 40 }],
  }
  it('asks again for another grouping and other days', async () => {
    start({ 'rpc.fn_cst_places_report': [ROW, { ...ROW, key: null }] })
    page = await partOf<object>(ByPlace as never, { m: { supabase: server.db } })
    expect(page.text()).toContain('EGCAI · Cairo211,500.00—75.00220.50EGP3.5—DDEM 40.00 USD')
    expect(page.text()).toContain('Not filled in')
    expect(page.text()).toContain('without an exchange rate')
    await page.fill('NUMBERS BY', 'REGIME')
    await page.fill('FROM', '2026-01-01')
    expect(server.last('rpc.fn_cst_places_report', 'call')).toMatchObject({ p_by: 'REGIME', p_from: '2026-01-01' })
  })
})
