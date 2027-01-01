// @vitest-environment jsdom
// No data is typed twice: customs profile of an item, the accepted HS code, a declaration and its shipment, versions of a paper (docs/adr/0098).
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ShipmentPart } from '@/features/clearance/components/ShipmentPart'
import type { Opened } from '@/features/clearance/hooks/useFiles'
import { groupsOf, type FromShipment } from '@/features/clearance/lib/shipment'
import ItemCustoms from '@/features/items/components/item/ItemCustoms'
import {
  otherCodes,
  profileForm,
  purposeName,
  toggled,
  type ItemCustoms as Customs,
} from '@/features/items/lib/customsProfile'
import DeclarationNewsCard from '@/features/shipments/components/detail/DeclarationNewsCard'
import HsAcceptedCard from '@/features/shipments/components/detail/HsAcceptedCard'
import { dutyOf, fieldName, moneyOf, placeOf, type HsLine } from '@/features/shipments/lib/customsCodes'
import type { Db } from '@/infra/supabase/types'
import type { Paper } from '@/shared/lib/papers'
import { PaperList, type PaperWork } from '@/shared/ui/PaperList'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/shipments/s1' }))
beforeEach(() => document.body.replaceChildren())

const line: HsLine = {
  ...{ line: 'l1', declaration: 'ICD-1', line_no: 1, item: 'PUMP-1', name: 'Water pump', value: 1000, currency: 'EUR' },
  ...{ company: '841370', accepted: null, on: null, reference: null, note: null, by: null, duty: 5 },
  ...{ duty_accepted: null, difference: null, differs: false, decision: null, why: null },
  ...{ decided_by: null, decided_at: null },
}
const other: HsLine = {
  ...{ ...line, accepted: '841381', on: '2026-12-20', duty_accepted: 12, difference: 70, differs: true },
}

it('the duty of both codes and the difference in money', () => {
  expect(dutyOf(line)).toBe('5 %')
  expect(dutyOf({ ...other, duty: null })).toBe('? / 12 %')
  expect(moneyOf(line)).toBeNull()
  expect(moneyOf(other)).toBe('+70.00 EUR')
  expect(moneyOf({ ...other, difference: -3, currency: null })).toBe('-3.00')
  expect(placeOf({ declaration: null, line: null, field: 'HS_CODE' })).toBe('—')
  expect(placeOf({ declaration: 'ICD-1', line: 2, field: 'HS_CODE' })).toBe('ICD-1 / 2')
  expect([fieldName('PRICE_OF'), fieldName('NEW_ONE')]).toEqual(['Price', 'NEW_ONE'])
})

it('Customs enters the code customs accepted, a manager decides about a dispute', async () => {
  const decided: HsLine = { ...other, decision: 'OPEN_DISPUTE', why: 'Our laboratory says so', decided_by: 'Mona' }
  const answers = [other, decided]
  const calls = fakeDb({ 'rpc.fn_hs_accepted_save': () => answers.shift() })
  now.db = calls.db
  const page = await partOf(HsAcceptedCard, { codes: { may: true, decides: true, lines: [line] } })
  await page.unfold()
  await page.press('ENTER THE CODE CUSTOMS ACCEPTED')
  const box = page.at.querySelector<HTMLInputElement>('input')
  expect(box?.value).toBe('841370')
  await page.type('841381', 'input')
  await page.press('SAVE')
  const sent = () => calls.last('rpc.fn_hs_accepted_save', 'call')
  expect(sent()).toMatchObject({ p: { line: 'l1', hs: '841381' } })
  expect(page.text()).toContain('The codes differ. A decision is open.')
  expect(page.button('OPEN A DISPUTE')?.disabled).toBe(true)
  await page.type('Our laboratory says so', 'textarea')
  await page.press('OPEN A DISPUTE')
  expect(sent()).toEqual({
    p: { line: 'l1', action: 'DECIDE', decision: 'OPEN_DISPUTE', why: 'Our laboratory says so' },
  })
  expect(page.text()).toContain('Mona')
  expect(page.button('OPEN A DISPUTE')).toBeUndefined()
  await page.press('CHANGE THE ACCEPTED CODE')
  await page.press('CANCEL')
  expect(page.button('SAVE')).toBeUndefined()
})

it('somebody who only reads gets no buttons, and a shipment without an ICD says so', async () => {
  const page = await partOf(HsAcceptedCard, { codes: { may: false, decides: false, lines: [other] } })
  await page.unfold()
  expect(page.button('OPEN A DISPUTE')).toBeUndefined()
  expect(page.button('CHANGE THE ACCEPTED CODE')).toBeUndefined()
  const none = await partOf(HsAcceptedCard, { codes: { may: true, decides: true, lines: [] } })
  await none.unfold()
  expect(none.text()).toContain('No import declaration is at customs yet.')
  expect((await partOf(HsAcceptedCard, { codes: null })).text()).toBe('')
})

it('what changed on the shipment after the declaration', async () => {
  const place = { declaration: 'ICD-1', line: 1 }
  const page = await partOf(DeclarationNewsCard, {
    news: {
      now: [{ ...place, field: 'PRICE_OF', draft: false, declared: '2', shipment: '4' }],
      changes: [
        ...[
          { ...place, field: 'QUANTITY_OF', before: '200', after: '180', followed: true, at: '2026-12-20', by: 'Mona' },
        ],
        ...[{ ...place, field: 'ACID_NUMBER', before: null, after: '12', followed: false, at: '2026-12-21', by: null }],
      ],
    },
  })
  await page.unfold()
  for (const words of ['2 / 4', 'At customs: it changes only', '200 / 180', 'The draft followed', 'Customs was told'])
    expect(page.text()).toContain(words)
  expect((await partOf(DeclarationNewsCard, { news: { now: [], changes: [] } })).text()).toBe('')
})

const profile = {
  ...{ hs: '841370', origin: 'IT', manufacturer: 'Pump Works', purpose: 'EQP', authorities: ['GOEIC'], until: null },
  ...{ note: null, by: 'Mona', at: '2026-12-01', state: 'COUNTS_NOW' as const },
}
const customs: Customs = {
  ...{ item: 'PUMP-1', hs: '841370', origin: 'IT', may: true, profiles: [] },
  authorities: [
    { code: 'GOEIC', name: 'Export and Import Control' },
    { code: 'NTRA', name: 'Telecom Authority' },
  ],
  accepted: [{ declaration: 'ICD-1', line: 1, on: '2026-12-20', declared: '841370', accepted: '841381' }],
}

it('a new profile begins with the item or with the last one', () => {
  expect(profileForm(customs)).toMatchObject({ hs: '841370', origin: 'IT', manufacturer: '', authorities: [] })
  const late = { ...profile, until: '2026-11-30', state: 'NOT_VALID' as const }
  expect(profileForm({ ...customs, profiles: [late] })).toMatchObject({ manufacturer: 'Pump Works', until: '' })
  expect(profileForm({ ...customs, hs: null, origin: null })).toMatchObject({ hs: '', origin: '' })
  expect(toggled(['GOEIC'], 'GOEIC')).toEqual([])
  expect(toggled(['GOEIC'], 'NTRA')).toEqual(['GOEIC', 'NTRA'])
  expect(purposeName('NO_SUCH')).toBeNull()
  expect(purposeName('EQP')).toContain('EQP')
  expect(otherCodes(customs)).toBe(1)
})

it('a manager approves the customs profile of an item once', async () => {
  const calls = fakeDb({
    'rpc.fn_item_customs': customs,
    'rpc.fn_item_customs_save': {
      ...customs,
      profiles: [profile, { ...profile, at: '2026-10-01', state: 'REPLACED_BY' }],
    },
  })
  const [flash, onSaved] = [vi.fn(), vi.fn()]
  const page = await partOf(ItemCustoms, { db: calls.db as unknown as Db, item: 'PUMP-1', flash, onSaved })
  expect(page.text()).toContain('No customs profile is approved for this item yet.')
  expect(page.text()).toContain('Customs took another code.')
  await page.press('APPROVE A CUSTOMS PROFILE')
  await page.fill('MANUFACTURER', 'Pump Works')
  await page.press('Export and Import Control')
  await page.press('APPROVE THE PROFILE')
  expect(calls.last('rpc.fn_item_customs_save', 'call')).toMatchObject({
    p: { item: 'PUMP-1', hs: '841370', origin: 'IT', manufacturer: 'Pump Works', authorities: ['GOEIC'] },
  })
  expect(onSaved).toHaveBeenCalledWith('841370')
  expect(page.text()).toContain('A newer profile took its place')
  await page.press('APPROVE A NEW PROFILE')
  await page.press('CANCEL')
  expect(page.button('APPROVE THE PROFILE')).toBeUndefined()
})

it('a refused profile says why and keeps the form', async () => {
  const calls = fakeDb({
    'rpc.fn_item_customs': customs,
    'rpc.fn_item_customs_save': { error: { message: 'This HS code is not in the list' } },
  })
  const [flash, onSaved] = [vi.fn(), vi.fn()]
  const page = await partOf(ItemCustoms, { db: calls.db as unknown as Db, item: 'PUMP-1', flash, onSaved })
  await page.press('APPROVE A CUSTOMS PROFILE')
  await page.press('APPROVE THE PROFILE')
  expect(flash).toHaveBeenCalledWith('This HS code is not in the list', false)
  expect(onSaved).not.toHaveBeenCalled()
  expect(page.button('APPROVE THE PROFILE')).toBeDefined()
})

const from: FromShipment = {
  ...{ shipment: 's1', reference: 'FIN-OFCL-0001', incoterm: 'FOB', mode: 'OFRT', load: 'OFCL', from: 'ITGOA' },
  ...{ to: 'EGALY', carrier: 'Blue Line', vessel: 'Aurora', voyage: '12', bill: 'BL-1', acid: '123', ucr: null },
  ...{ company: 'Nile Pumps', regime: 'MNLD', facility: null, party: 'Pump Works', makers: ['Pump Works'] },
  ...{ dates: { etd: null, atd: '2026-12-01', eta: '2026-12-20', ata: null } },
  ...{ units: [{ container_no: 'ABCU1234567', size: 'CNDYGP-20ST', seal_no: null, gross_kg: 900 }] },
  ...{ packages: { packages: 10, net_kg: 800, gross_kg: 900 }, lists: ['PL-1'] },
  ...{ invoices: [{ no: 'INV-1', on: '2026-11-30', currency: 'EUR', value: 1000 }] },
  documents: [{ name: 'Invoice of the vendor', state: 'APPROVED', at: '2026-12-01' }],
}
const opened = { file: { file: { id: 'f1' } } } as unknown as Opened

it('the customs file shows the shipment as it is now', async () => {
  const facts = Object.fromEntries(groupsOf({ ...from, dates: null, units: null, packages: null }).flatMap(g => g[1]))
  expect(facts).toMatchObject({ 'Vessel or flight': 'Aurora · 12', Packages: null, Departed: null })
  now.db = fakeDb({ 'rpc.fn_file_shipment': from }).db
  const page = await partOf(ShipmentPart, { m: opened })
  for (const words of ['Blue Line', 'INV-1', 'ABCU1234567', 'Invoice of the vendor', 'PL-1', 'OPEN THE SHIPMENT'])
    expect(page.text()).toContain(words)
  now.db = fakeDb({ 'rpc.fn_file_shipment': { error: { message: 'Not yours' } } }).db
  expect((await partOf(ShipmentPart, { m: opened })).text()).toContain('Not yours')
})

it('a paper gets a newer version, and the older one stays to read', async () => {
  const paper = { kind: 'OTHER', size_bytes: 2048, added_on: '2026-12-01', by: 'Mona', removed_why: null }
  const add = vi.fn().mockResolvedValue(true)
  const work = { busy: false, add, open: vi.fn(), remove: vi.fn() } as unknown as PaperWork
  const papers = [
    { ...paper, id: 2, file_name: 'second.pdf', version: 2, replaced: false },
    { ...paper, id: 1, file_name: 'first.pdf', version: 1, replaced: true },
  ] as Paper[]
  const props = { papers, kinds: [{ value: 'OTHER', label: 'Other' }], work, label: 'PAPERS', empty: 'None' }
  const page = await partOf(PaperList, props)
  expect(page.text()).toContain('Version 2')
  expect(page.text()).toContain('A newer version took its place')
  const boxes = [...page.at.querySelectorAll<HTMLInputElement>('input[aria-label^="New version of"]')]
  expect(boxes.map(b => b.getAttribute('aria-label'))).toEqual(['New version of second.pdf'])
  const file = new File(['x'], 'third.pdf')
  Object.defineProperty(boxes[0], 'files', { value: [file] })
  await act(async () => void boxes[0].dispatchEvent(new Event('change', { bubbles: true })))
  expect(add).toHaveBeenCalledWith('OTHER', file, 2)
})
