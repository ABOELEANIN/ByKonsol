// @vitest-environment jsdom
// The customs profile of the company, the customs options of a shipment, the permit of the zone and the sources of a declaration line.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/x',
}))
import { PermitPart } from '@/features/clearance/components/PermitPart'
import { ProfileTab } from '@/features/clearance/components/ProfileTab'
import type { Opened } from '@/features/clearance/hooks/useFiles'
import { declaredAfter, type Permit, type Procedure } from '@/features/clearance/lib/permit'
import { nameOf, type Authorization, type Profile } from '@/features/clearance/lib/profile'
import type { Dec } from '@/features/customs/lib/customs'
import {
  fitting,
  follow,
  isAtCustoms,
  keyed,
  rowsOfChoices,
  sourced,
  take,
  takenOf,
  type Choices,
} from '@/features/customs/lib/sources'
import CustomsOptionsCard from '@/features/shipments/components/detail/CustomsOptionsCard'
import type { CustomsOptions } from '@/features/shipments/lib/customsOptions'

let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
afterEach(() => page?.leave())

describe('CUSTOMS PROFILE', () => {
  const line = (a: Partial<Authorization> = {}): Authorization => ({
    ...{ id: 'a1', kind: 'REGISTRATION', code: 'GOEIC', number: 'G-1', valid_from: '2026-01-01' },
    ...{ valid_until: '2027-01-01', document_ref: 'G.pdf', note: null, state: 'VALID', ended_why: null },
    ...{ ended_on: null, ...a },
  })
  const profile = (p: Partial<Profile> = {}): Profile => ({
    ...{ may: true, structure: { code: 'LLC', name: 'Limited' }, business: null, regime: { code: 'FZN' } },
    ...{ side: 'FREE_ZONE', zone: 'Nasr City', imports: [{ code: 'IMP' }], exports: [], always: ['IMF'] },
    securities: [{ kind: 'LETTER', n: 2, currency: 'EGP', amount: 50000 }],
    authorities: [{ value: 'GOEIC', label: 'Export and import control' }],
    programmes: [{ value: 'AEO', label: 'Trusted trader' }],
    rows: [line(), line({ id: 'a2', kind: 'PROGRAMME', code: 'AEO', state: 'ENDED', ended_why: 'Sold' })],
    elsewhere: [{ kind: 'ZONE', number: 'Z-7', until: null }],
    ...p,
  })
  const flash = vi.fn()
  const open = async (answer: Profile) => {
    const server = fakeDb({ 'rpc.fn_customs_profile': answer, 'rpc.fn_customs_profile_save': 'a1' })
    client.db = server.db
    page = await partOf(ProfileTab, { flash })
    return server
  }

  it('shows who the company is, what it may do and what is kept on another page', async () => {
    await open(profile())
    for (const words of ['LLC · Limited', 'FZN · Nasr City', 'Free zone', 'Not answered yet', 'Trusted trader'])
      expect(page.text()).toContain(words)
    for (const words of [
      'Sold',
      'Licence of the free zone',
      'Z-7',
      '50,000 EGP',
      'No other procedure is authorized yet.',
    ])
      expect(page.text()).toContain(words)
  })
  it('adds a registration and ends one with a reason', async () => {
    const server = await open(profile())
    await page.press('+ ADD A REGISTRATION')
    await page.fill('AUTHORITY', 'GOEIC')
    await page.fill('NUMBER', 'G-2')
    await page.press('SAVE')
    expect(server.last('rpc.fn_customs_profile_save', 'call')).toMatchObject({
      p: { kind: 'REGISTRATION', code: 'GOEIC', number: 'G-2', action: 'SAVE' },
    })
    await page.press('EDIT')
    expect(page.text()).toContain('Export and import control')
  })
  it('only shows to somebody who may not change it', async () => {
    await open(profile({ may: false, side: null, securities: [], elsewhere: [], rows: [] }))
    expect(page.button('+ ADD A PROCEDURE')).toBeUndefined()
    expect(page.text()).toContain('No guarantee, deposit or credit facility yet.')
    expect(page.text()).toContain('No registration yet.')
  })
  it('names a line that is no longer in a list by its code', () => {
    expect(nameOf(profile(), { kind: 'PROGRAMME', code: 'OLD' })).toBe('OLD')
    expect(nameOf(profile(), { kind: 'PROCEDURE', code: 'NONE' })).toBe('NONE')
  })
})

describe('CUSTOMS OPTIONS of a shipment', () => {
  const options = (c: Partial<CustomsOptions> = {}): CustomsOptions => ({
    ...{ may: true, proposed: 'IMF', asked: null },
    registers: [
      { code: 'GOEIC', until: '2026-12-01' },
      { code: 'NTRA', until: null },
    ],
    options: [
      { regime: 'IMF', state: 'FITS', why: [] },
      { regime: 'TAD', state: 'APPROVAL', why: ['PROFILE', 'SOMETHING'] },
      { regime: 'FZN', state: 'OUT', why: ['SIDE'] },
    ],
    ...c,
  })
  it('shows what fits and why not, and asks for a reason where an approval is needed', async () => {
    const asked = { regime: 'TAD', why: 'For export', on: '2027-01-01', by: null }
    const server = fakeDb({ 'rpc.fn_customs_option_ask': null, 'rpc.fn_customs_options': options({ asked }) })
    client.db = server.db
    page = await partOf(CustomsOptionsCard, { shipmentId: 's1', options: options() })
    await page.unfold()
    expect(page.text()).toContain('Proposed by the app')
    expect(page.text()).toContain('It is not in the customs profile of the company.')
    expect(page.text()).toContain('The registration with this authority has expired.')
    expect(page.text()).toContain('is missing in the customs profile')
    await page.press('EDIT')
    expect(page.text()).not.toContain('REASON')
    await page.type('TAD', 'select')
    expect(page.text()).toContain('REASON *')
    await page.type('For export', 'input')
    await page.press('SAVE')
    expect(server.last('rpc.fn_customs_option_ask', 'call')).toEqual({
      p: { shipment: 's1', regime: 'TAD', reason: 'For export' },
    })
    expect(page.text()).toContain('LOGISTICS ASKED FOR')
    expect(page.text()).toContain('For export · 2027-01-01')
  })
  it('stands on no shipment without customs', async () => {
    page = await partOf(CustomsOptionsCard, { shipmentId: 's1', options: null })
    expect(page.text()).toBe('')
  })
})

describe('the permit of the zone', () => {
  const procedure = (p: Partial<Procedure> = {}): Procedure => ({
    ...{ no: 1, procedure: 'IMPORT', process: 'From abroad', name: 'Goods for the project', declares: ['ICD'] },
    ...{ temporary: false, fits: true, ...p },
  })
  const permit = (p: Partial<Permit> = {}): Permit => ({
    ...{ now: null, authority: 'Zone authority' },
    procedures: [procedure(), procedure({ no: 2, procedure: 'STORAGE', process: 'Inside', fits: false, declares: [] })],
    ...p,
  })
  const opened = (p: Permit | null, savePermit = vi.fn()) =>
    ({
      file: { file: { id: 'f1' }, permit: p, facts: { submitted: false } },
      home: { may_prepare: true },
      busy: false,
      savePermit,
    }) as unknown as Opened

  it('leads through the three linked lists and saves the permit', async () => {
    const save = vi.fn()
    page = await partOf(PermitPart, { m: opened(permit(), save) })
    expect(page.box('CUSTOMS PROCEDURE').textContent).not.toContain('Storage')
    await page.fill('CUSTOMS PROCEDURE', 'IMPORT')
    await page.fill('CUSTOMS PROCESS', 'From abroad')
    await page.fill('DECLARATION PROCEDURE', '1')
    expect(page.text()).toContain('An ICD follows this permit.')
    expect(page.button('SAVE THE PERMIT')?.disabled).toBe(true)
    await page.fill('PERMIT NUMBER', 'P-1')
    await page.fill('ISSUED ON', '2027-01-01')
    await page.press('SAVE THE PERMIT')
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ name: '1', no: 'P-1', authority: 'Zone authority' }))
    await page.press('Show also the procedures of other movements')
    expect(page.box('CUSTOMS PROCEDURE').textContent).toContain('Storage')
  })
  it('warns of a permit that has ended, and is not there without a zone', async () => {
    const now = { procedure: 1, authority: 'Zone authority', no: 'P-0', issued_on: '2026-01-01' }
    const late = permit({ now: { ...now, valid_until: '2026-02-01', paper: null, by: null, late: true } })
    page = await partOf(PermitPart, { m: opened(late) })
    expect(page.text()).toContain('This permit is no longer valid. Enter the new one.')
    await page.leave()
    page = await partOf(PermitPart, { m: opened(null) })
    expect(page.text()).toBe('')
  })
  it('says what is declared on a permit', () => {
    expect(declaredAfter(undefined)).toBeNull()
    expect(declaredAfter(procedure({ declares: null }))).toContain('not confirmed yet')
    expect(declaredAfter(procedure({ declares: [] }))).toContain('only stored')
    expect(declaredAfter(procedure({ declares: ['ECD'] }))).toBe('An ECD follows this permit.')
    expect(declaredAfter(procedure({ declares: ['ECD', 'ICD'] }))).toContain('An ECD and an ICD')
  })
})

describe('where the goods of a declaration line come from', () => {
  const choices: Choices = {
    needed: true,
    lines: [
      {
        ...{ id: 'o1', shipment_id: 's1', shipment: 'EZN-FIN-1', here: true, order_no: 'PO-1', line_no: 2 },
        ...{ revision_id: 7, version: 3, item_code: 'PUMP', description: 'Pumps', uom: 'PCE', on_shipment: 10 },
        ...{ held: 1, why: null, released: 0, filed: 2, drafts: 0, left: 7 },
      },
    ],
    refused: [
      {
        ...{ id: 'r1', case_no: 'RF-1', item_code: 'VALVE', lot_no: 'L1', uom: 'PCE', original: 5, permission: null },
        ...{ import_no: null, import_line: 1, order_no: null, why: 'NO_PERMISSION', filed: 0, drafts: 0, left: 5 },
      },
    ],
    custody: [
      {
        ...{ id: 'c1', import_no: 'ICD-1', import_line: 4, item_code: 'PUMP', uom: 'PCE', lot_no: null },
        ...{ original: 9, filed: 1, left: 8 },
      },
    ],
  }
  const rows = rowsOfChoices(choices)

  it('names an order, a refusal and an import', () => {
    expect(rows.map(r => r.name)).toEqual(['PO-1 / 2 · v3', 'RF-1 · L1 ·  / 1', 'ICD-1 / 4'])
    expect(fitting({ hs_code: '', item_code: ' pump' }, rows).map(r => r.id)).toEqual(['o1', 'c1'])
    expect(fitting({ hs_code: '' }, rows)).toHaveLength(3)
  })
  it('adds up what is taken, and teaches the line its goods', () => {
    let d: Dec = { lines: [{ hs_code: '8413' }, { hs_code: '8481' }] } as Dec
    d = take(d, 0, rows[0], '0.1')
    d = take(d, 0, rows[2], '0.2')
    expect(d.lines[0]).toMatchObject({ quantity: 0.3, item_code: 'PUMP', description: 'Pumps', uom: 'PCE' })
    expect(takenOf(d.lines[0], rows[0])).toBe('0.1')
    expect(takenOf(d.lines[1], rows[0])).toBe('')
    expect(sourced(d.lines[0])).toBe('ALL')
    expect(sourced({ ...d.lines[0], quantity: 5 })).toBe('DIFFERS')
    d = take(take(d, 0, rows[0], ''), 0, rows[2], '')
    expect(sourced(d.lines[0])).toBe('NONE')
    expect(d.lines[0].quantity).toBe(0.2)
  })
  it('keeps the two quantities of a line with one source the same', () => {
    const one = { hs_code: '', quantity: 4, sources: [{ shipment_line_id: 'o1', qty: 3 }] }
    expect(follow(one).sources?.[0].qty).toBe(4)
    expect(follow({ ...one, quantity: undefined }).sources?.[0].qty).toBe('')
    expect(follow({ ...one, quantity: 3 }).sources).toBe(follow({ ...one, quantity: 3 }).sources ?? one.sources)
    expect(follow({ hs_code: '' })).toEqual({ hs_code: '' })
  })
  it('sends the same form with the same key', () => {
    const d = { lines: [], before: { status: 'SUBMITTED' } } as unknown as Dec
    expect(keyed(d).request_key).toBe(keyed(d).request_key)
    expect(isAtCustoms(d)).toBe(true)
    expect(isAtCustoms({ lines: [] } as unknown as Dec)).toBe(false)
  })
})
