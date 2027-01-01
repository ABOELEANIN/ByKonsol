// @vitest-environment jsdom
// Permanent exports, temporary exports, re-exports and re-imports: what stands on each page, and the proof that goods are the same.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { CrossingsClient } from '@/features/crossings'
import {
  counted,
  isLate,
  lastDay,
  openWaits,
  shown,
  unproven,
  type Abroad,
  type Crossing,
  type Declaration,
  type Home,
  type Proof,
} from '@/features/crossings/lib/crossings'
import { regimesFor } from '@/shared/lib/regimes'

let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
afterEach(() => page?.leave())

const abroad = (g: Partial<Abroad> = {}): Abroad => ({
  ...{ id: 1, item_code: 'PUMP', description: 'Pumps', marks: 'No 1 to 9', uom: 'PCE', quantity: 100, open: 10 },
  ...{ last_day: '2027-01-15', back: 60, coming: 0, sold: 30, ended: 0, ...g },
})
const proof = (p: Partial<Proof> = {}): Proof => ({
  ...{ id: 'p1', method: 'SERIAL_NUMBERS', paper_no: 'INSP-7', checked_on: '2027-01-02', note: 'All read' },
  ...{ undone_why: null, by: 'Mona', ...p },
})
const declaration = (d: Partial<Declaration> = {}): Declaration => ({
  ...{ id: 'd1', no: 'ECD-9', status: 'RELEASED', imports: ['ICD-3'], waits: [], ...d },
  lines: [{ id: 'l1', item_code: 'PUMP', description: 'Pumps', quantity: 100, uom: 'PCE' }],
})
const crossing = (c: Partial<Crossing> = {}): Crossing => ({
  ...{ file_id: 'f1', shipment_id: 's1', ref: 'EZN-FOU-1', party: 'Repair Ltd', route: 'EX03', use: 'REPAIR' },
  ...{ scenario: 'ERP', from_place: 'MAINLAND', to_place: 'OVERSEAS', closed: false, earlier_ref: null },
  ...{ state: 'GONE', released_on: '2026-12-01', left_on: '2026-12-02', left_paper: 'GATE-5' },
  ...{ left_packages: 9, released_packages: 9, why: null, return_of: null, declarations: [declaration()] },
  ...{ goods: [], taken: [], need_proof: true, proofs: [], ...c },
})
const home = (files: Crossing[], h: Partial<Home> = {}): Home => ({
  ...{ on: true, may: true, today: '2027-02-01', files, hidden: 0, no_route: 0, ...h },
})

describe('the rules of the four pages', () => {
  it('knows the nearest last day of what is still abroad', () => {
    const c = crossing({ goods: [abroad(), abroad({ last_day: '2026-12-31', open: 0 }), abroad({ last_day: null })] })
    expect(lastDay(c)).toBe('2027-01-15')
    expect(isLate(c, '2027-01-15')).toBe(false)
    expect(isLate(c, '2027-01-16')).toBe(true)
    expect(isLate(crossing(), '2027-01-16')).toBe(false)
  })
  it('asks for a proof until one stands, and no more once the file is closed', () => {
    expect(unproven(crossing())).toBe(true)
    expect(unproven(crossing({ proofs: [proof({ undone_why: 'Wrong paper' })] }))).toBe(true)
    expect(unproven(crossing({ proofs: [proof()] }))).toBe(false)
    expect(unproven(crossing({ closed: true }))).toBe(false)
    expect(unproven(crossing({ need_proof: false }))).toBe(false)
  })
  it('counts what an export allows and nobody sent in', () => {
    const waits = ['NOTHING_YET', 'BEING_WRITTEN', 'SENT_IN', 'FINISHED'].map(state => ({
      ...{ what: 'PROVES_DRW', state, no: null },
    }))
    const c = crossing({ declarations: [declaration({ waits })] })
    expect(openWaits(c)).toBe(2)
    expect(counted(home([c, crossing({ goods: [abroad()] })]))).toEqual({ late: 1, unproven: 2, waits: 2 })
  })
  it('finds a file by its organization, declaration and goods', () => {
    const rows = [crossing(), crossing({ file_id: 'f2', ref: 'EZN-FOU-2', party: null, state: 'PREPARED' })]
    expect(shown(rows, { state: '', words: '' })).toHaveLength(2)
    expect(shown(rows, { state: 'PREPARED', words: '' }).map(c => c.file_id)).toEqual(['f2'])
    expect(shown(rows, { state: '', words: 'icd-3 pumps repair' }).map(c => c.file_id)).toEqual(['f1'])
  })
  it('offers a regime only while its module is on; a permanent export always', () => {
    const codes = regimesFor('ECD', ['EXT', 'REX', 'RIM']).map(r => r.code)
    expect(codes).toContain('EXF')
    expect(codes).not.toContain('EXT')
    expect(codes).not.toContain('REX')
    expect(regimesFor('ICD', ['RIM']).map(r => r.code)).not.toContain('RIM')
  })
})

describe('the pages', () => {
  const open = async (code: 'EXF' | 'EXT' | 'REX' | 'RIM', answer: Home) => {
    const server = fakeDb({ 'rpc.fn_regime_home': answer, 'rpc.fn_same_goods_save': 'p2' })
    client.db = server.db
    page = await partOf(CrossingsClient, { code })
    return server
  }
  it('shows what came back, what was sold abroad and what is late', async () => {
    const server = await open('EXT', home([crossing({ goods: [abroad()] })], { no_route: 3 }))
    expect(server.last('rpc.fn_regime_home', 'call')).toEqual({ p_code: 'EXT' })
    expect(page.text()).toContain('TEMPORARY EXPORTS')
    expect(page.text()).toContain('Past the last day: 1')
    expect(page.text()).toContain('Customs files without a route yet: 3')
    await page.unfold()
    expect(page.text()).toContain('60 PCE')
    expect(page.text()).toContain('ERP · Export for Repair')
    expect(page.text()).toContain('GATE-5')
  })
  it('writes a proof down and takes it back with a reason', async () => {
    const server = await open('EXT', home([crossing({ proofs: [proof()] })]))
    await page.unfold()
    await page.press('+ PROOF OF THE SAME GOODS')
    await page.fill('HOW THE GOODS ARE RECOGNISED', 'PHOTOS')
    await page.fill('NUMBER OF THE PAPER', 'PH-1')
    await page.press('SAVE')
    expect(server.last('rpc.fn_same_goods_save', 'call')).toEqual({
      p: { file: 'f1', method: 'PHOTOS', paper_no: 'PH-1', checked_on: '2027-02-01', note: '' },
    })
    expect(page.button('TAKE BACK')).toBeTruthy()
  })
  it('names the export declaration of goods that came back, and who sees only', async () => {
    const taken = [
      {
        ...{ id: 1, item_code: null, description: 'Pumps', marks: null, quantity: 60, uom: 'PCE' },
        ...{ declaration: 'ECD-9', line: 2, from: 'EZN-FOU-1' },
      },
    ]
    const back = crossing({
      ...{ route: 'IM07', taken, scenario: null, earlier_ref: 'ECD-9', why: 'Repaired' },
      return_of: { id: 's0', ref: 'EZN-FOU-1' },
    })
    await open('RIM', home([back], { may: false, hidden: 4 }))
    await page.unfold()
    expect(page.text()).toContain('ECD-9 / 2')
    expect(page.text()).toContain('Repaired')
    expect(page.text()).toContain('The oldest 4 finished files are not in this list.')
    expect(page.button('+ PROOF OF THE SAME GOODS')).toBeUndefined()
  })
  it('shows what waits for a permanent export, and an empty list', async () => {
    const waits = [{ what: 'SETTLES_TAD', state: 'SENT_IN', no: 'APP-1' }]
    const sale = crossing({ route: null, need_proof: false, declarations: [declaration({ waits })] })
    await open('EXF', home([sale]))
    expect(page.text()).toContain('No route chosen yet')
    await page.unfold()
    expect(page.text()).toContain('Temporary admission')
    expect(page.text()).toContain('APP-1')
    await page.leave()
    await open('REX', home([]))
    expect(page.text()).toContain('No re-export here.')
  })
})
