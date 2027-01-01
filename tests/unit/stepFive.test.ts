// @vitest-environment jsdom
// STEP 5 by flow (docs/adr/0073): the card on a shipment, the page WAREHOUSE and the tab TO DECLARE of CUSTOMS.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import CustomsClient from '@/features/customs/components/CustomsClient'
import NextCard from '@/features/shipments/components/detail/NextCard'
import WarehouseClient from '@/features/shipments/components/WarehouseClient'
import {
  differs,
  saidOf,
  standOfNext,
  warehouseForm,
  warehouseSave,
  type AtCustoms,
  type Warehouse,
  type WarehouseRow,
} from '@/features/shipments/lib/next'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/warehouse' }))

const line = { id: 'l1', order: 'SO-1', line: 1, code: 'A', name: 'Towels', uom: 'PCS', qty: 40 }
const load: Warehouse = {
  ...{ kind: 'LOAD', state: 'OPEN', module: 'LOU', may: true, place: 'Our warehouse', vessel: 'ABC 123' },
  ...{ expected: '2026-12-29T00:00:00Z', equipment: null, at: null, by: null, paper: null, note: null, reopened: null },
  lines: [{ ...line, done: null, damaged: null, held: null }],
}
const loaded: Warehouse = {
  ...{ ...load, state: 'DONE', at: '2026-12-29T08:00:00Z', by: 'Sam', paper: 'GDN-1', note: 'One is wet' },
  lines: [{ ...load.lines[0], done: 39, damaged: 1 }],
}
const customs: AtCustoms = { kind: 'CUSTOMS', state: 'OPEN', module: 'FIN', on: true, declarations: [] }
const row: WarehouseRow = {
  ...{ id: 's1', ref: 'NIL-LOU-DOMT-0001', module: 'LOU', kind: 'LOAD', state: 'OPEN', at: null },
  ...{ party: 'Customer A', equipment: '(1/PUEGTM-SC42)', expected: '2026-12-29T00:00:00Z' },
}
let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown> = {}) => {
  calls = fakeDb(answers)
  now.db = calls.db
}
const sent = (fn: string) => calls.last(`rpc.${fn}`, 'call')
const card = async (next: Parameters<typeof NextCard>[0]['next']) => {
  const page = await partOf(NextCard, { shipmentId: 's1', next })
  await page.unfold()
  return page
}
beforeEach(() => {
  db()
  document.body.replaceChildren()
})

it('says where the step stands, with a day only for what is done', () => {
  expect(standOfNext(loaded)).toEqual({ name: 'WAREHOUSE', said: 'Loaded at the warehouse', at: loaded.at })
  expect(standOfNext(customs)).toEqual({ name: 'CUSTOMS', said: 'The shipment is with the customs team', at: null })
  const days = ['2026-12-20T00:00:00Z', '2026-12-22T00:00:00Z']
  const declarations = days.map(d => ({ id: d, no: null, status: 'RELEASED', lodged: null, released: d }))
  expect(standOfNext({ ...customs, state: 'DONE', declarations }).at).toBe(days[1])
  expect(standOfNext({ ...customs, state: 'DONE' }).at).toBeNull()
  expect(saidOf({ kind: 'UNLOAD', state: 'WAIT', module: 'LIN' })).toBe('Starts when STEP 4 is finished')
  expect(saidOf({ kind: 'CUSTOMS', state: 'WAIT', module: 'FIN' })).toBe('Starts when STEP 4 is finished')
  const ready = 'Starts when the goods are ready to be cleared for export'
  expect(saidOf({ kind: 'CUSTOMS', state: 'WAIT', module: 'FOU' })).toBe(ready)
})

it('proposes all of the goods and nothing damaged', () => {
  const form = warehouseForm(load, new Date('2026-12-30T10:00:00Z'))
  expect(form.lines).toEqual({ l1: { qty: '40', damaged: '0' } })
  expect(differs(load, form)).toBe(false)
  expect(differs(load, { ...form, lines: { l1: { qty: '40', damaged: '1' } } })).toBe(true)
  const saved = warehouseSave(form)
  expect(new Date(saved.at).toISOString()).toBe('2026-12-30T10:00:00.000Z')
  expect(saved.day).toBe(form.at.slice(0, 10))
  expect(warehouseSave({ ...form, at: '' })).toMatchObject({ at: '', day: '' })
})

it('a shipment at customs leads into the customs module', async () => {
  const page = await card(customs)
  expect(page.at.querySelector('a')?.getAttribute('href')).toBe('/customs?shipment=s1')
  expect(page.text()).toContain('START THE ICD')
  await page.show({ shipmentId: 's1', next: { ...customs, module: 'FOU' } })
  expect(page.text()).toContain('START THE ECD')
  const declarations = [{ id: 'd1', no: 'EG-1', status: 'LODGED', lodged: '2026-12-29T00:00:00Z', released: null }]
  await page.show({ shipmentId: 's1', next: { ...customs, declarations } })
  expect(page.at.querySelector('a')?.getAttribute('href')).toBe('/customs?declaration=d1')
  await page.show({ shipmentId: 's1', next: { ...customs, on: false } })
  expect(page.text()).toContain('Customs is switched off for this organization')
  await page.show({ shipmentId: 's1', next: null })
  expect(page.text()).toBe('')
})

it('without the customs module Logistics records the release, with the paper of the broker', async () => {
  const release = { may: true, folder: 'org', at: null }
  const waits: AtCustoms = { ...customs, on: false, release }
  expect(saidOf(waits)).toBe('Waits for the release by customs')
  db({ 'rpc.fn_shipment_release_save': { ...waits, state: 'DONE' }, 'storage.upload': { path: 'x' } })
  const page = await card(waits)
  expect(page.button('SAVE')?.disabled).toBe(true)
  await page.type('BR-7', 'input[maxlength="100"]')
  const paper = page.at.querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(paper, 'files', { value: [new File(['x'], 'exit letter.pdf')] })
  await act(async () => void paper.dispatchEvent(new Event('change', { bubbles: true })))
  await page.press('SAVE')
  const given = sent('fn_shipment_release_save') as { p_shipment: string; p: Record<string, string> }
  expect(given).toMatchObject({ p_shipment: 's1', p: { reference: 'BR-7', name: 'exit letter.pdf' } })
  expect(given.p.path).toMatch(/^org\/releases\/s1\/\d+-exit_letter\.pdf$/)
  const at = '2026-12-29T08:00:00Z'
  const done: AtCustoms = {
    ...waits,
    state: 'DONE',
    release: { ...release, at, reference: 'BR-7', paper: 'a.pdf', path: 'p' },
  }
  expect(standOfNext(done).at).toBe(at)
  await page.show({ shipmentId: 's1', next: done })
  expect(page.text()).toContain('BR-7')
  await page.press('CORRECT IT')
  expect(page.button('SAVE')?.disabled).toBe(false)
  await page.show({
    shipmentId: 's1',
    next: { ...done, release: { ...done.release!, at: null, may: false }, state: 'OPEN' },
  })
  expect(page.button('SAVE')).toBeUndefined()
})

it('the warehouse enters the loading, with a note for what is different', async () => {
  db({ 'rpc.fn_warehouse_save': loaded })
  const page = await card(load)
  await page.press('ENTER THE LOADING')
  await page.type('', 'textarea')
  expect(page.button('SAVE')?.disabled).toBe(false)
  await page.type('39', 'input[type=number]')
  expect(page.button('SAVE')?.disabled).toBe(true)
  await page.type('One is wet', 'textarea')
  await page.press('SAVE')
  expect(sent('fn_warehouse_save')).toMatchObject({
    ...{ p_shipment: 's1', p: { note: 'One is wet', lines: { l1: { qty: '39', damaged: '0' } } } },
  })
  expect(page.text()).toContain('Loaded at the warehouse')
  expect(page.text()).toContain('GDN-1')
})

it('what was entered is opened again with a reason, and a refusal is shown', async () => {
  db({ 'rpc.fn_warehouse_reopen': { error: { message: 'This cannot be opened again' } } })
  const page = await card(loaded)
  await page.press('OPEN IT AGAIN')
  expect(page.button('OPEN IT AGAIN')?.disabled).toBe(true)
  await page.type('Counted wrong', 'textarea')
  await page.press('OPEN IT AGAIN')
  expect(sent('fn_warehouse_reopen')).toEqual({ p_shipment: 's1', p_why: 'Counted wrong' })
  expect(page.text()).toContain('This cannot be opened again')
  await page.press('CANCEL')
  expect(page.button('CANCEL')).toBeUndefined()
})

it('somebody who may only read has no buttons, and sees why goods are held', async () => {
  const held = [{ ...load.lines[0], held: 'order SO-1 line 1: the line is held' }]
  const page = await card({ ...load, kind: 'UNLOAD', may: false, lines: held, reopened: 'Wrong truck' })
  expect(page.button('ENTER THE UNLOADING')).toBeUndefined()
  expect(page.text()).toContain('the line is held')
  expect(page.text()).toContain('Wrong truck')
})

it('the page WAREHOUSE has what waits and what is done in tabs, and opens one shipment', async () => {
  const done: WarehouseRow = {
    ...row,
    id: 's2',
    ref: 'NIL-LIN-DOMT-0002',
    module: 'LIN',
    kind: 'UNLOAD',
    state: 'DONE',
  }
  db({ 'rpc.fn_warehouse_home': { may: true, rows: [row, { ...done, at: loaded.at }] }, 'rpc.fn_shipment_next': load })
  const page = await partOf(WarehouseClient, { companyName: 'Nile' })
  expect(page.text()).toContain('NOTHING HERE NOW')
  await page.press('TO LOAD1')
  await act(async () => page.at.querySelector<HTMLButtonElement>('button[aria-expanded=false]')?.click())
  expect(sent('fn_shipment_next')).toEqual({ p_shipment: 's1' })
  expect(page.text()).toContain('Our warehouse')
  await page.press('DONE1')
  expect(page.text()).toContain('NIL-LIN-DOMT-0002')
  expect(page.text()).not.toContain('Our warehouse')
})

it('a list that cannot be read says why', async () => {
  db({ 'rpc.fn_warehouse_home': { error: { message: 'Not allowed' } } })
  const page = await partOf(WarehouseClient, { companyName: 'Nile' })
  expect(page.text()).toContain('Not allowed')
})

const home = { on: true, declarations: [], invoices: [], shipments: [] }
const started = { decl_type: 'ICD', regime: 'HOME_USE', status: 'DRAFT', shipment_id: 's1', currency: 'USD', lines: [] }

it('the tab TO DECLARE starts a declaration of a shipment', async () => {
  const waits = {
    id: 's1',
    ref: 'NIL-FIN-OFCL-0001',
    party: 'Mill A',
    pol: 'CNSHA',
    pod: 'EGALY',
    eta: null,
    ata: null,
  }
  db({
    ...{ 'rpc.fn_cst_home': home, 'rpc.fn_customs_start': started },
    'rpc.fn_customs_waiting': [
      { ...waits, module: 'FIN' },
      { ...waits, id: 's2', module: 'FOU' },
    ],
  })
  const page = await partOf(CustomsClient, { companyName: 'Nile' })
  await page.press('TO DECLARE')
  await page.unfold()
  expect(page.text()).toContain('NIL-FIN-OFCL-0001')
  expect(page.button('START THE ECD')).toBeDefined()
  await page.press('START THE ICD')
  expect(sent('fn_customs_start')).toEqual({ p_shipment: 's1' })
})

it('the page CUSTOMS opens what the shipment asked for', async () => {
  db({ 'rpc.fn_cst_home': home, 'rpc.fn_customs_start': started, 'rpc.fn_cst_declaration_get': started })
  await partOf(CustomsClient, { companyName: 'Nile', opened: { shipment: 's1' } })
  expect(sent('fn_customs_start')).toEqual({ p_shipment: 's1' })
  await partOf(CustomsClient, { companyName: 'Nile', opened: { declaration: 'd1' } })
  expect(sent('fn_cst_declaration_get')).toEqual({ p_id: 'd1' })
})

it('CUSTOMS starts a declaration for one regime, for a container, filed by hand', async () => {
  const waits = { needed: false, lines: [], refused: [], custody: [], containers: ['TSTU1000003', 'TSTU1000019'] }
  db({
    ...{ 'rpc.fn_cst_home': home, 'rpc.fn_customs_start': { ...started, filed_by: 'NAFEZA', containers: [] } },
    ...{ 'rpc.fn_declaration_choices': waits, 'rpc.fn_cst_declaration_save': started },
  })
  const page = await partOf(CustomsClient, {
    companyName: 'Nile',
    opened: { shipment: 's1', regime: 'TEMP_IMPORT' },
  })
  expect(sent('fn_customs_start')).toEqual({ p_shipment: 's1', p_regime: 'TEMP_IMPORT' })
  await vi.waitFor(() => expect(document.body.textContent).toContain('TSTU1000019'))
  const boxes = [...document.body.querySelectorAll<HTMLInputElement>('fieldset input[type=checkbox]')]
  expect(boxes.map(b => b.checked)).toEqual([false, false])
  expect(document.body.textContent).not.toContain('WHY BY HAND')
  await page.fill('FILED', 'MANUAL')
  expect(document.body.textContent).toContain('WHY BY HAND')
})
it('the card of customs says how much is released and starts the next declaration', async () => {
  const at = { kind: 'CUSTOMS' as const, state: 'OPEN' as const, module: 'FIN', on: true }
  expect(saidOf({ ...at, released: 2, declared: 3 })).toBe('Partly released: 2 of 3')
  const declared = { id: 'd1', no: 'D-1', status: 'RELEASED', lodged: null, released: '2026-12-05' }
  const next = { ...at, released: 1, declared: 1, goods_left: true, declarations: [declared] }
  const page = await partOf(NextCard, { shipmentId: 's1', next })
  await page.unfold()
  expect(page.text()).toContain('Goods are left without a declaration')
  const links = [...page.at.querySelectorAll('a')].map(a => a.getAttribute('href'))
  expect(links).toEqual(['/customs?declaration=d1', '/customs?shipment=s1'])
})
