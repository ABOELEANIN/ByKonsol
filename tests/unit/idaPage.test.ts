// @vitest-environment jsdom
// INDUSTRIAL DEVELOPMENT AUTHORITY as a person uses it: licences, products, capacity, requirements, approvals, local content.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { IdaClient } from '@/features/development/components/IdaClient'
import type { Content, Licence, Need, NeedLine, Take } from '@/features/development/lib/ida'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>>
beforeEach(() => void vi.restoreAllMocks())
afterEach(() => page.leave())
const NO = { error: { message: 'Not allowed' } }
const sent = (fn: string) => (server.last(`rpc.fn_ida_${fn}`, 'call') as { p: Record<string, unknown> }).p
const cells = () => [...page.at.querySelectorAll('td')].map(td => td.textContent)

const SIGNED = { prepared_by: 'Mona', approved_by: 'Omar', reason: null, papers: [] }
const LICENCE: Licence = {
  ...SIGNED,
  ...{ id: 'l1', kind: 'INDUSTRIAL_REGISTER', licence_no: 'REG-1', version: 1, change_kind: null, site_code: 'F1' },
  ...{ authority: 'IDA', activity: 'Weaving', conditions: null, issued_on: '2024-01-01', valid_from: '2024-01-01' },
  ...{ valid_to: '2025-01-01', follow_up_on: '2024-06-01', status: 'ACTIVE' },
}
const TAKE: Take = {
  ...{ id: 't1', stage: 'SHIPPED', qty: 40, value: null, reference: 'PO-7', declaration_line_id: null },
  declaration_no: null,
  moves: [
    {
      ...{ id: 1, from_stage: null, to_stage: 'RESERVED', qty: 40, happened_on: '2026-02-01', reference: 'PO-7' },
      ...{ note: 'first', by: 'Mona' },
    },
  ],
}
const LINE: NeedLine = {
  ...{ id: 5, line_no: 1, category: 'RAW_MATERIAL', item_code: 'YARN', description: 'Cotton yarn', uom: 'KG' },
  ...{ parts: [{ product: 'SHIRT', qty: 90, figures: 'N-1' }], gross: 90, closing: 30, opening: 10, incoming: 5 },
  ...{ local_qty: 15, local_counted: false, net_procurement: 105, net_import: 90, qty: 100, value: 500 },
  ...{ currency: 'USD', used: 20, reserved: 40, free: 40, value_used: 0, takes: [TAKE] },
}
const NEED: Need = {
  ...SIGNED,
  ...{ id: 'n1', layer: 'INTERNAL', need_no: 'R-1', version: 1, source_id: null, site_code: null, plan: [] },
  ...{ first_day: '2026-01-01', last_day: '2026-12-31', status: 'APPROVED', application_no: null, submitted_on: null },
  ...{ acknowledged_no: null, acknowledged_on: null, document_no: null, document_on: null, invoice_no: null },
  ...{ binding: true, conditions: null, note: null, lines: [LINE] },
}
const APPROVAL: Need = {
  ...NEED,
  id: 'n2',
  layer: 'APPROVED',
  need_no: 'A-1',
  document_no: 'DOC-9',
  invoice_no: 'INV-3',
}
const CONTENT: Content = {
  ...SIGNED,
  ...{ id: 'c1', layer: 'CALCULATION', content_no: 'LC-1', version: 1, source_id: null, item_code: 'SHIRT' },
  ...{ description: null, product_no: 'P-1', site_code: null, recipe: 'v2', norm: null, measure: 'LOCAL_CONTENT' },
  ...{ purpose: 'PROCUREMENT', method: 'COMPONENTS', rule: null, currency: 'EGP', product_value: null, above: 40 },
  ...{ basis_value: null, below: 100, pct: 40, stated_pct: null, document_no: null, document_on: null },
  ...{ valid_from: null, valid_to: null, status: 'APPROVED', note: null },
  lines: [
    {
      ...{ line_no: 1, kind: 'COMPONENT', item_code: 'YARN', name: 'Yarn', value: 60, supplier: 'Nile', local_pct: 0 },
      ...{ supplier_local: true, made_in: 'IN', evidence: null, in_basis: true, left_out_why: null, local_value: 0 },
    },
    {
      ...{ line_no: 2, kind: 'SERVICE', item_code: null, name: 'Freight', value: 9, supplier: null, local_pct: 0 },
      ...{ supplier_local: null, made_in: null, evidence: null, in_basis: false, local_value: 0 },
      left_out_why: 'not in the rule',
    },
  ],
}
const HOME = {
  ...{ organization: 'o1', on: true, licences: [LICENCE], needs: [NEED, APPROVAL], contents: [CONTENT] },
  events: [
    {
      ...{ id: 7, licence_id: 'l1', kind: 'INSPECTION', happened_on: '2026-01-02', reference: 'V-1', by: 'Mona' },
      ...{ result: 'Two machines missing', next_on: '2026-01-20', done_on: null },
    },
  ],
  products: [
    {
      ...{ id: 'p1', licence_id: 'l1', product_no: 'P-1', name: 'Shirts', model: 'M', site_code: 'F1', uom: 'PC' },
      ...{ ended_on: null, goods: [{ item_code: 'SHIRT-10', units: 10 }] },
    },
  ],
  lines: [{ id: 'pl1', line_no: 'L-1', name: 'Sewing', site_code: null, ended_on: null }],
  sites: [{ code: 'F1', name: 'Factory one' }],
  customs: true,
  imports: [{ id: 'dl1', item_code: 'YARN', qty: 40, uom: 'KG', no: 'ICD-1', line: 1, status: 'LODGED' }],
}
const line = (product: string, practical: number, planned: number, available: number) => ({
  ...{ line_id: 'pl1', line_no: 'L-1', name: 'Sewing', site_code: null, product_id: product, product_no: product },
  ...{ product, uom: 'PC', shared: true, installed: null, designed: null, practical, planned, used_pct: 40, available },
})
const CAPACITY = {
  products: [
    {
      ...{ id: 'p1', product_no: 'P-1', name: 'Shirts', uom: 'PC', site_code: null, licensed: 300, registered: 300 },
      ...{ planned: 400, actual: 10, over: true },
    },
  ],
  lines: [line('P-1', 1000, 400, 600), line('P-2', 500, 0, 300)],
}

async function open(tab?: string, home: object = {}, given: Record<string, unknown> = {}) {
  server = fakeDb({ 'rpc.fn_ida_home': { ...HOME, ...home }, 'rpc.fn_ida_capacity': CAPACITY, ...given })
  client.db = server.db
  page = await partOf(IdaClient, {})
  if (tab) await page.press(tab)
}
/** Presses a button that asks for a reason first */
const because = async (label: string, reason: string) => {
  await page.press(label)
  await page.type(reason, 'textarea, input[aria-label="Reason"], input[placeholder="Reason"]')
  await page.press(label)
}

describe('industrial development authority', () => {
  it('says why nothing can be shown, and that the module is off', async () => {
    await open(undefined, {}, { 'rpc.fn_ida_home': NO })
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_ida_home'] = { ...HOME, on: false, licences: [], events: [] }
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('switched off for this organization')
    expect(page.text()).toContain('No documents yet.')
    expect(page.text()).toContain('Nothing written down yet.')
  })

  it('tells for every list that it is empty', async () => {
    const none = { licences: [], events: [], needs: [], contents: [], products: [], lines: [] }
    await open('PRODUCTS AND LINES', none, { 'rpc.fn_ida_capacity': { products: [], lines: [] } })
    expect(page.text()).toContain('No production lines yet.')
    await page.press('CAPACITY')
    expect(page.text()).toContain('No capacity of a line for this year yet.')
    await page.press('IMPORTATION REQUIREMENTS')
    expect(page.text()).toContain('No importation requirements yet.')
    await page.press('APPROVALS IN USE')
    expect(page.text()).toContain('No approval holds yet.')
    await page.press('LOCAL CONTENT')
    expect(page.text()).toContain('No local content yet.')
  })

  it('a renewal is a new version with new days; a refused save keeps the window', async () => {
    await open(undefined, {}, { 'rpc.fn_ida_licence_save': NO })
    await page.press('SHOW')
    expect(page.text()).toContain('Weaving')
    await page.press('RENEWAL')
    expect(page.at.querySelector('[role=dialog]')?.textContent).not.toContain('KIND OF DOCUMENT')
    await page.fill('VALID TO', '2030-01-01')
    await page.press('SAVE')
    expect(sent('licence_save')).toMatchObject({
      ...{ id: '', previous_id: 'l1', change_kind: 'RENEWAL', licence_no: 'REG-1' },
      ...{ valid_from: '', valid_to: '2030-01-01' },
    })
    expect(page.text()).toContain('Not allowed')
    expect(page.button('SAVE')).toBeDefined()
  })

  it('offers for a licence only the steps of its status', async () => {
    const of = (status: string) => ({ licences: [{ ...LICENCE, status }] })
    await open(undefined, of('DRAFT'))
    await page.press('SHOW')
    expect(page.button('RENEWAL')).toBeUndefined()
    await page.press('APPROVE')
    expect(sent('licence_step')).toEqual({ id: 'l1', action: 'APPROVE', note: '' })
    server.answers['rpc.fn_ida_home'] = { ...HOME, ...of('SUSPENDED') }
    await page.press('ANSWERED')
    expect(sent('event_save')).toEqual({ id: 7 })
    expect(page.button('APPROVE')).toBeUndefined()
    expect(page.button('HOLDS AGAIN')).toBeDefined()
    expect(page.button('SUSPENDED')).toBeUndefined()
  })

  it('writes down a letter with the day its answer is due', async () => {
    await open()
    await page.press('+ WRITE DOWN')
    await page.fill('WHAT HAPPENED', 'LETTER_IN')
    await page.fill('DOCUMENT', 'l1')
    await page.fill('WHAT WAS SAID OR FOUND', 'Send the plan')
    await page.press('SAVE')
    expect(sent('event_save')).toMatchObject({ kind: 'LETTER_IN', licence_id: 'l1', result: 'Send the plan' })
  })

  it('a product keeps the goods sold as it; a line is changed by itself', async () => {
    await open('PRODUCTS AND LINES')
    expect(cells()).toContain('SHIRT-10 = 10 PC')
    expect(cells()).toContain('REG-1')
    await page.press('CHANGE')
    await page.fill('UNITS OF THE PRODUCT IN ONE', '12')
    await page.press('SAVE')
    expect(sent('product_save')).toMatchObject({
      ...{ id: 'p1', product_no: 'P-1', goods: [{ item_code: 'SHIRT-10', units: '12' }] },
    })
    await page.press('+ NEW LINE')
    await page.fill('NUMBER', 'L-2')
    await page.fill('NAME', 'Ironing')
    await page.press('SAVE')
    expect(sent('line_save')).toEqual({ line_no: 'L-2', name: 'Ironing' })
  })

  it('shows a shared line, what is over the licence, and how the free capacity came out', async () => {
    await open('CAPACITY')
    expect(page.text()).toContain('Over what is licensed or registered')
    expect(cells().filter(c => c?.includes('Shared'))).toHaveLength(2)
    await page.press('VIEW CALCULATION')
    expect(page.text()).toContain('400 ÷ 1,000 × 100')
    server.answers['rpc.fn_ida_capacity'] = NO
    await page.fill('YEAR', '2031') // another year than the one of now, or nothing changes
    expect(page.text()).toContain('Not allowed')
    const asked = server.calls.length
    await page.fill('YEAR', '20')
    expect(server.calls).toHaveLength(asked)
  })

  it('capacity of a product asks for no line, capacity of a line does', async () => {
    await open('CAPACITY')
    await page.press('+ SET CAPACITY')
    await page.fill('PRODUCTION LINE', 'pl1')
    await page.fill('KIND OF CAPACITY', 'LICENSED')
    expect(() => page.box('PRODUCTION LINE')).toThrow()
    await page.fill('REGISTERED PRODUCT', 'p1')
    await page.fill('QUANTITY FOR A YEAR', '300')
    await page.press('SAVE')
    expect(sent('capacity_save')).toMatchObject({ kind: 'LICENSED', product_id: 'p1', qty: '300' })
  })

  it('works the material out of the plan and keeps what was typed for it', async () => {
    const plan = { lines: [{ item_code: 'YARN', gross: 90, uom: 'KG', parts: LINE.parts }], without: ['SOCKS'] }
    const draft = { ...NEED, status: 'DRAFT', plan: [{ item_code: 'SHIRT', qty: '300' }] }
    await open('IMPORTATION REQUIREMENTS', { needs: [draft] }, { 'rpc.fn_ida_plan': NO })
    await page.press('SHOW')
    await page.press('CHANGE')
    await page.press('WORK OUT THE MATERIAL')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_ida_plan'] = plan
    await page.fill('USABLE STOCK AT THE START', '25')
    await page.press('WORK OUT THE MATERIAL')
    expect(page.text()).toContain('No consumption figures for: SOCKS')
    await page.press('SAVE')
    expect(sent('need_save')).toMatchObject({
      ...{ id: 'n1', layer: 'INTERNAL', plan: [{ item_code: 'SHIRT', qty: '300' }] },
      lines: [{ item_code: 'YARN', gross: '90', opening: '25', parts: LINE.parts }],
    })
  })

  it('a requirement becomes a submission, and a submission an approval', async () => {
    await open('IMPORTATION REQUIREMENTS')
    await page.press('SHOW')
    await page.press('VIEW CALCULATION')
    expect(page.text()).toContain('90 + 30 − 10 − 5')
    await page.press('MAKE A SUBMISSION')
    await page.fill('APPLICATION NUMBER', 'APP-1')
    server.answers['rpc.fn_ida_home'] = { ...HOME, needs: [{ ...NEED, layer: 'SUBMITTED', status: 'SENT' }] }
    await page.press('SAVE')
    expect(sent('need_save')).toMatchObject({ layer: 'SUBMITTED', source_id: 'n1', id: '', application_no: 'APP-1' })
    await page.press('SHOW')
    await page.press('ENTER THE APPROVAL')
    await page.press('The quantities are a limit')
    await page.press('SAVE')
    expect(sent('need_save')).toMatchObject({ layer: 'APPROVED', source_id: 'n1', binding: 'false' })
  })

  it('a submission is marked as sent; a paper without a limit says so', async () => {
    const sub = { ...NEED, layer: 'SUBMITTED', status: 'DRAFT' }
    await open('IMPORTATION REQUIREMENTS', { needs: [sub, { ...APPROVAL, binding: false }] })
    await page.press('SHOW')
    await page.press('MARK AS SENT')
    expect(sent('need_step')).toEqual({ id: 'n1', action: 'SEND', note: '' })
    await page.press('CLOSE')
    await page.press('+ APPROVAL OF THE AUTHORITY')
    await page.press('+ ADD MATERIAL')
    await page.press('✕')
    await page.press('SAVE')
    expect(sent('need_save')).toMatchObject({ layer: 'APPROVED', lines: [] })
  })

  it('a quantity is reserved from an approval and goes on to the import declaration', async () => {
    await open('APPROVALS IN USE')
    expect(cells()).toEqual(expect.arrayContaining(['A-1 · DOC-9', '100 KG', '20 KG', '40 KG']))
    await page.press('RESERVE')
    await page.fill('QUANTITY', '30')
    await page.fill('INVOICE', 'INV-3')
    await page.press('SAVE')
    expect(sent('take_save')).toMatchObject({ line_id: 5, qty: '30', invoice_no: 'INV-3' })
    await page.press('SHOW')
    expect(page.button('ON A DECLARATION')?.disabled).toBe(true)
    await page.fill('LINE OF THE IMPORT DECLARATION', 'dl1')
    await page.press('ON A DECLARATION')
    expect(sent('take_step')).toEqual({ id: 't1', action: 'DECLARE', qty: '40', declaration_line_id: 'dl1' })
    await because('ONE STEP BACK', 'wrong ship')
    expect(sent('take_step')).toEqual({ id: 't1', action: 'BACK', note: 'wrong ship' })
  })

  it('keeps bought here apart from made here, and a declaration apart from the calculation', async () => {
    await open('LOCAL CONTENT')
    await page.press('SHOW')
    expect(page.text()).toContain('Bought here, not made here')
    expect(page.text()).toContain('not in the rule')
    await page.press('VIEW CALCULATION')
    expect(page.text()).toContain('40 ÷ 100 × 100')
    await page.press('MAKE A DECLARATION')
    await page.press('SAVE')
    const saved = sent('content_save')
    expect(saved).toMatchObject({ layer: 'DECLARATION', source_id: 'c1', id: '', content_no: '' })
    expect(saved.lines).toHaveLength(2)
  })

  it('a certificate asks for the percentage on the paper; each method asks for its own value', async () => {
    const declared = {
      ...CONTENT,
      layer: 'DECLARATION',
      method: 'VALUE_LESS_FOREIGN',
      product_value: 100,
      stated_pct: 38,
    }
    await open('LOCAL CONTENT', { contents: [declared] })
    await page.press('SHOW')
    await page.press('ENTER THE CERTIFICATE')
    await page.fill('PERCENTAGE ON THE PAPER', '39')
    await page.fill('HOW IT IS WORKED OUT', 'VALUE_ADDED')
    expect(() => page.box('VALUE OF THE PRODUCT')).toThrow()
    await page.fill('BASIS OF THE RULE', '120')
    await page.press('SAVE')
    expect(sent('content_save')).toMatchObject({ layer: 'CERTIFICATE', stated_pct: '39', basis_value: '120' })
    server.answers['rpc.fn_ida_home'] = { ...HOME, contents: [{ ...declared, status: 'DRAFT' }] }
    await page.press('SHOW')
    await page.press('NEW VERSION')
    await page.press('SAVE')
    expect(sent('content_save')).toMatchObject({ previous_id: 'c1', id: '', document_no: '' })
    await page.press('SHOW')
    await page.press('APPROVE')
    expect(sent('content_step')).toEqual({ id: 'c1', action: 'APPROVE', note: '' })
  })
})
