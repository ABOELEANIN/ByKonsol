// @vitest-environment jsdom
// Compliance and finance pages in an organization without the module Customs (docs/adr/0127).
import { beforeEach, expect, it, vi } from 'vitest'
import { importLabel, onDeclaration } from '@/features/development/lib/ida'
import { ClaimsClient } from '@/features/claims/components/ClaimsClient'
import { useCustody } from '@/features/customs/hooks/useCustody'
import { SettlementsClient } from '@/features/settlements/components/SettlementsClient'
import NextCard from '@/features/shipments/components/detail/NextCard'
import { exportForm, type AtCustoms, type ExportRecord } from '@/features/shipments/lib/next'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
const go = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  ...{ useRouter: () => go, usePathname: () => '/', useSearchParams: () => new URLSearchParams('tab=GUARANTEES') },
}))

let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown> = {}) => {
  calls = fakeDb({ 'rpc.fn_modules_get': { off: [], modules: [{ code: 'CST', enabled: false }] }, ...answers })
  now.db = calls.db
}
beforeEach(() => {
  db()
  document.body.replaceChildren()
})

const record: ExportRecord = {
  ...{ saved: false, no: null, currency: 'USD', rate: null, base: 'EGP', ucrd: true },
  lines: [{ id: 'l1', code: 'TSH-1', name: 'T-shirts', qty: 500, uom: 'PCS', hs: '6109100000', value: 4200 }],
}
const released = (x: ExportRecord | null, may = true): AtCustoms => ({
  ...{ kind: 'CUSTOMS', state: 'DONE', module: 'FOU', on: false, declarations: [] },
  release: { may, folder: 'org', at: '2026-12-29T08:00:00Z', reference: 'BR-7', export: x },
})
const card = async (x: ExportRecord | null, may = true) => {
  const page = await partOf(NextCard, { shipmentId: 's1', next: released(x, may) })
  await page.unfold()
  return page
}
const fill = async (page: Awaited<ReturnType<typeof card>>, label: string, value: string) => {
  const box = [...page.at.querySelectorAll('label')]
    .find(l => l.firstElementChild?.textContent === label)
    ?.querySelector('input')
  box?.setAttribute('data-now', label)
  await page.type(value, `[data-now="${label}"]`)
}

it('Logistics types the released export declaration under the release', async () => {
  db({ 'rpc.fn_export_record_save': released({ ...record, saved: true }) })
  const page = await card(record)
  expect(page.button('SAVE')?.disabled).toBe(true)
  await fill(page, 'NUMBER OF THE EXPORT DECLARATION *', '46-1')
  await fill(page, 'EXCHANGE RATE TO EGP', '48.5')
  await fill(page, 'VALUE', '4300')
  await page.press('SAVE')
  expect(calls.last('rpc.fn_export_record_save', 'call')).toEqual({
    p_shipment: 's1',
    p: { no: '46-1', currency: 'USD', rate: '48.5', lines: { l1: { hs: '6109100000', value: '4300' } } },
  })
  expect(go.refresh).toHaveBeenCalled()
  await fill(page, 'CURRENCY *', 'egp')
  expect(page.text()).not.toContain('EXCHANGE RATE TO')
})

it('says why it cannot be saved', async () => {
  const page = await card({ ...record, ucrd: false })
  await fill(page, 'NUMBER OF THE EXPORT DECLARATION *', '46-1')
  expect(page.text()).toContain('Enter the UCRD number of this shipment first')
  expect(page.button('SAVE')?.disabled).toBe(true)
})

it('shows what was saved, and lets only who may correct it', async () => {
  const left = { ...record.lines[0], id: 'l2', name: 'Samples', value: null }
  const saved = { ...record, saved: true, no: '46-1', rate: 48.5, lines: [...record.lines, left] }
  const page = await card(saved)
  expect(page.text()).toContain('46-1')
  expect(page.text()).toContain('4,200.00')
  expect(page.text()).not.toContain('Samples')
  expect([...page.at.querySelectorAll('button')].filter(b => b.textContent === 'CORRECT IT')).toHaveLength(2)
  expect((await card(saved, false)).text()).not.toContain('CORRECT IT')
  expect((await card(record, false)).text()).not.toContain('EXPORT DECLARATION')
  expect((await card(null)).text()).not.toContain('EXPORT DECLARATION')
  expect(exportForm({ ...saved, lines: [left] }).lines).toEqual({ l2: { hs: '6109100000', value: '' } })
})

it('GUARANTEES & CLAIMS shows what export support needs', async () => {
  const on = { CST: false, DRW: false, EDF: true, FNL: false, TAD: false }
  const lists = Object.fromEntries(
    ['money', 'guarantees', 'claims', 'deadlines', 'sources', 'programmes', 'trademarks', 'gaps'].map(k => [k, []]),
  )
  db({ 'rpc.fn_rcv_home': { ...lists, on, organization: 'o1', notice_days: [30], two_people: false } })
  const page = await partOf(ClaimsClient, {})
  for (const tab of ['CLAIMS', 'SUPPORT PROGRAMMES', 'REPORTS']) expect(page.text()).toContain(tab)
  for (const tab of ['PAID DUTY', 'TEMPORARY ADMISSION', 'MACHINERY']) expect(page.text()).not.toContain(tab)
  expect(page.text()).toContain('DEADLINES')
})

it('CUSTOMS SETTLEMENTS shows the exceptions only', async () => {
  db({
    'rpc.fn_stl_home': { error: { message: 'Customs is off' } },
    'rpc.fn_exc_home': { organization: 'o1', exceptions: [], waiting: [] },
  })
  const page = await partOf(SettlementsClient, {})
  expect(page.text()).toContain('WAITS FOR AN EXCEPTION')
  expect(page.text()).not.toContain('FOUND BY THE YEARLY REPORT')
})

it('CUSTODY starts with what an export used', async () => {
  const c = await screenOf(() => useCustody({ companyName: 'Nile' }))
  expect([c.now.is.customs, c.now.is.tab]).toEqual([false, 'EXP'])
})

it('an approval is used by a lot of a GRN', () => {
  const lot = {
    id: 'LOT:F-1',
    lot: 'F-1',
    item_code: 'A',
    qty: 5,
    uom: 'KG',
    no: 'GRN-7',
    line: null,
    status: 'RELEASED',
  }
  expect(importLabel(lot)).toBe('GRN-7 · F-1')
  expect(importLabel({ ...lot, lot: undefined, no: null, line: 2 })).toBe('— / 2')
  expect([onDeclaration(true).action, onDeclaration(false).action]).toEqual(['ON A DECLARATION', 'RECEIVED WITH A GRN'])
})
