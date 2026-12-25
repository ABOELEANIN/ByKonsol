// @vitest-environment jsdom
// INDUSTRIAL CONTROL AUTHORITY as a person uses it: figures in layers, production, comparison, mass balance, disagreements.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, saved } = vi.hoisted(() => ({ client: { db: {} as object }, saved: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/shared/lib/download', () => ({ downloadCsv: saved }))
import { IcaClient } from '@/features/industrial/components/IcaClient'
import type { Home } from '@/features/industrial/hooks/useIca'
import type { Dispute, Figures } from '@/features/industrial/lib/ica'
import type { Compared, Move, Order } from '@/features/industrial/lib/making'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>>
beforeEach(() => {
  vi.restoreAllMocks()
  saved.mockReset()
})
afterEach(() => page.leave())
const NO = { error: { message: 'Not allowed' } }
const sent = (fn: string) => (server.last(`rpc.fn_ica_${fn}`, 'call') as { p: Record<string, unknown> }).p
const cells = () => [...page.at.querySelectorAll('td')].map(td => td.textContent)

const STANDARD: Figures = {
  ...{ id: 'f1', layer: 'STANDARD', norm_no: 'N-1', version: 2, source_id: null, item_code: 'SHIRT', uom: 'PC' },
  ...{ description: 'Shirt', site_code: null, basis_qty: 100, yield_pct: 81, recipe_id: null, status: 'APPROVED' },
  stages: [
    { name: 'Cutting', yield_pct: 90 },
    { name: 'Sewing', yield_pct: 90 },
  ],
  ...{ valid_from: '2026-01-01', valid_to: null, application_no: null, submitted_on: null, document_no: null },
  ...{ document_on: null, study_ref: null, conditions: null, justification: 'Measured', note: null, reason: null },
  ...{ prepared_by: 'Mona', approved_by: 'Omar', verified_by: null, verified_at: null, verified_how: null },
  ...{ mine: false, papers: [] },
  lines: [
    {
      ...{ line_no: 1, item_code: 'FABRIC', description: null, stage: null, method: 'PER_BATCH', batch_qty: 50 },
      ...{ loss_basis: 'GROSS', losses: [{ code: 'CUT', pct: 20, recoverable: true }], loss_pct: 20, net_qty: 80 },
      ...{ gross_qty: 100, uom: 'M', note: null },
    },
  ],
}
const MOVE: Move = {
  ...{ id: 1, kind: 'ISSUE', item_code: 'FABRIC', lot_no: 'LOT-1', stage: null, loss_code: null, output_code: null },
  ...{ qty: 100, uom: 'M', moved_on: '2026-02-01', reference: 'S-1', reason: null, reverses_id: null, undone: false },
  by: 'Mona',
}
const ORDER: Order = {
  ...{ id: 'o1', order_no: 'MO-1', batch_no: null, item_code: 'SHIRT', description: null, site_code: 'F1' },
  ...{ uom: 'PC', planned: 90, started_on: '2026-02-01', status: 'OPEN', produced: null, finished_on: null },
  ...{ note: null, reason: null, finished_by: null },
  moves: [
    MOVE,
    { ...MOVE, id: 2, kind: 'SCRAP', loss_code: 'CUT', qty: 15 },
    { ...MOVE, id: 3, kind: 'RETURN', qty: 9, undone: true },
    { ...MOVE, id: 4, kind: 'RETURN', qty: 9, reverses_id: 3, reason: 'typed wrong' },
  ],
}
const DISPUTE: Dispute = {
  ...{ id: 'd1', item_code: 'SHIRT', submission_no: 'S-1', material: 'FABRIC', kinds: ['LOWER_CONSUMPTION'] },
  ...{ submitted_gross: 100, accepted_gross: 95, uom: 'M', status: 'OPEN', position: null, justification: null },
  ...{ impact: null, currency: null, opened_on: '2026-03-01', reason: 'Too high', events: [] },
}
const HOME: Home = {
  ...{ organization: 'org', on: true, norms: [STANDARD], orders: [ORDER], disputes: [DISPUTE] },
  kinds: [
    { code: 'CUT', name: 'Cutting loss', bucket: 'SCRAP', recoverable: true },
    { code: 'DUST', name: 'Dust', bucket: 'WASTE', recoverable: false },
    { code: 'AGAIN', name: 'Sewn again', bucket: 'REWORK', recoverable: false },
  ],
  treatments: [
    {
      ...{ id: 't1', loss_code: 'CUT', party: 'ICA', accepted: false, physically_recoverable: true, basis: 'GROSS' },
      ...{ commercially_recoverable: true, stock_treatment: 'SCRAP_STOCK', cost_treatment: 'PRODUCT_COST' },
      ...{ customs_treatment: 'DEDUCT', approved_pct: 12, disposal: null, evidence: 'D-1', valid_from: '2026-01-01' },
    },
  ],
  uses: [{ id: 'u1', item_code: 'SHIRT', purpose: 'CUSTOMS', recipe_id: 4, version: 3, valid_from: '2026-01-01' }],
  scrap: [
    { item_code: 'FABRIC', uom: 'M', made: 15, gone: 5, left: 10 },
    { item_code: 'THREAD', uom: 'M', made: 1, gone: 1, left: 0 },
  ],
  sites: [{ code: 'F1', name: null }],
  lots: [{ item_code: 'FABRIC', lot_no: 'LOT-1', regime: 'TEMPORARY_ADMISSION', qty: 100, icd: 'ICD-1' }],
}
const COMPARED: Compared = {
  ...{ item_code: 'SHIRT', site_code: null, material: 'FABRIC', uom: 'M', produced: 90, standard: 90, submitted: 90 },
  ...{ accepted: 86, actual: 99, actual_relevant: 95, accepted_relevant: 86, standard_yield: 80, accepted_yield: 85 },
  ...{ actual_yield: 78, actual_loss: 20, accepted_loss: 12, submission_variance: 0, acceptance_variance: 4 },
  ...{ disagreement: 4, operational_variance: 9, settlement_variance: 9, yield_variance: -7, loss_variance: 8 },
  ...{ kinds: [{ code: 'CUT', standard: 20, submitted: 20, accepted: 12, actual: 15 }], flags: ['OVER_ACCEPTED'] },
}
const MASS = {
  ...{ key: 'MO-1', item_code: 'FABRIC', uom: 'M', orders: 1, opening: 0, issued: 100, added: 0, returned: 0 },
  ...{ content: 80, closing: 0, scrap: 15, waste: 0, loss: 0, by_product: 0, other_out: 0, unexplained: 5 },
}

async function open(tab?: string, home: Partial<Home> = {}, given: Record<string, unknown> = {}) {
  server = fakeDb({
    ...{ 'rpc.fn_ica_home': { ...HOME, ...home }, 'rpc.fn_ica_compare': [COMPARED], 'rpc.fn_ica_balance': [MASS] },
    'rpc.fn_ica_recipes': [],
    ...given,
  })
  client.db = server.db
  page = await partOf(IcaClient, {})
  if (tab) await page.press(tab)
}

describe('industrial control authority', () => {
  it('says why nothing can be shown, that the module is off, and that lists are empty', async () => {
    await open(undefined, {}, { 'rpc.fn_ica_home': NO })
    expect(page.text()).toContain('Not allowed')
    const none = { norms: [], orders: [], disputes: [], uses: [], scrap: [] }
    server.answers['rpc.fn_ica_home'] = { ...HOME, ...none, on: false }
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('switched off for this organization')
    expect(page.text()).toContain('No consumption figures yet.')
    await page.press('PRODUCTION')
    expect(page.text()).toContain('No production orders yet.')
    expect(page.text()).toContain('No recoverable scrap yet.')
    await page.press('DISAGREEMENTS')
    expect(page.text()).toContain('No disagreements.')
    await page.press('BILLS OF MATERIAL')
    expect(page.text()).toContain('No purposes set yet.')
  })

  it('shows how a gross quantity came out, and makes a submission as a copy', async () => {
    await open()
    await page.press('SHOW')
    await page.press('VIEW CALCULATION')
    expect(page.text()).toContain('80 ÷ (1 − 20 %)')
    await page.press('MAKE A SUBMISSION')
    expect(page.text()).toContain('Made from N-1, version 2. The original stays as it is.')
    expect(page.text()).toContain('Net: 80 · Gross: 100')
    await page.fill('APPLICATION NUMBER', 'APP-1')
    await page.press('SAVE')
    expect(sent('norm_save')).toMatchObject({
      ...{ id: '', layer: 'SUBMITTED', source_id: 'f1', application_no: 'APP-1', basis_qty: '100' },
      lines: [{ item_code: 'FABRIC', qty: '80', batch_qty: '50', losses: [{ code: 'CUT', pct: '20' }] }],
    })
  })

  it('a new version keeps the one before; stages multiply; no loss means no kinds of loss', async () => {
    await open(undefined, {}, { 'rpc.fn_ica_norm_save': NO })
    await page.press('SHOW')
    await page.press('NEW VERSION')
    expect(page.text()).toContain('All stages together: 81 %')
    await page.type('50', '[aria-label="Yield in percent"]')
    expect(page.text()).toContain('All stages together: 45 %')
    await page.fill('THE LOSS IS', 'YIELD')
    expect(page.text()).toContain('Gross: 177.777778')
    await page.press('+ ADD LOSS')
    await page.fill('THE LOSS IS', 'NONE')
    await page.press('+ ADD STAGE')
    await page.press('+ ADD MATERIAL')
    await page.press('SAVE')
    const p = sent('norm_save')
    expect(p).toMatchObject({ previous_id: 'f1', id: '', layer: 'STANDARD' })
    expect(p.stages).toHaveLength(3)
    expect((p.lines as { losses: unknown[] }[]).map(l => l.losses)).toEqual([[], []])
    expect(page.text()).toContain('Not allowed')
  })

  it('copies the lines of a bill of material into a new standard', async () => {
    const line = { item_code: 'THREAD', qty: 3, uom: 'M', method: 'PER_UNIT', loss_basis: 'NONE', losses: [] }
    const recipe = { recipe_id: 4, version: 3, status: 'ACTIVE', effective_from: '2026-01-01', base_qty: 10 }
    const draft: Figures = { ...STANDARD, status: 'DRAFT' }
    await open(undefined, { norms: [draft] }, { 'rpc.fn_ica_recipes': [{ ...recipe, lines: [line] }] })
    await page.press('SHOW')
    await page.press('APPROVE')
    expect(sent('norm_step')).toEqual({ id: 'f1', action: 'APPROVE', note: '' })
    await page.press('CHANGE')
    await page.fill('COPY FROM A BILL OF MATERIAL', '4')
    await page.press('SAVE')
    expect(sent('norm_save')).toMatchObject({
      ...{ id: 'f1', recipe_id: '4', basis_qty: '10', lines: [{ item_code: 'THREAD', qty: '3' }] },
    })
  })

  it('offers each layer only its own steps', async () => {
    await open(undefined, { norms: [{ ...STANDARD, layer: 'SUBMITTED', status: 'DRAFT' }] })
    await page.press('SHOW')
    await page.press('MARK AS SENT')
    expect(sent('norm_step')).toMatchObject({ action: 'SEND' })
    expect(page.button('APPROVE')).toBeUndefined()
    server.answers['rpc.fn_ica_home'] = { ...HOME, norms: [{ ...STANDARD, layer: 'ACCEPTED', status: 'DRAFT' }] }
    await page.press('MARK AS SENT')
    await page.press('CHECKED AGAINST THE DOCUMENT')
    await page.type('Read line by line', '[aria-label="Reason"]')
    await page.press('CHECKED AGAINST THE DOCUMENT')
    expect(sent('norm_step')).toEqual({ id: 'f1', action: 'VERIFY', note: 'Read line by line' })
    await page.press('CHANGE')
    await page.fill('DOCUMENT NUMBER', 'ICA-9')
    await page.press('SAVE')
    expect(sent('norm_save')).toMatchObject({ layer: 'ACCEPTED', document_no: 'ICA-9' })
  })

  it('an order shows what is still in work; a movement that was taken back does not count', async () => {
    await open('PRODUCTION')
    await page.press('SHOW')
    // 100 into work, 15 scrap; the return was taken back
    expect(cells()).toContain('85')
    expect(page.text()).toContain('Taken back:')
    expect(page.button('FINISH THE ORDER')?.disabled).toBe(true)
    await page.fill('MADE (PC)', '80')
    await page.press('FINISH THE ORDER')
    expect(sent('order_step')).toMatchObject({ id: 'o1', action: 'FINISH', produced: '80' })
    await page.press('TAKE BACK')
    await page.type('wrong lot', '[aria-label="Reason"]')
    await page.press('TAKE BACK')
    expect(server.last('rpc.fn_ica_move_undo', 'call')).toEqual({ p_move: 1, p_reason: 'wrong lot' })
  })

  it('a movement names the loss that fits it: rework has kinds of its own', async () => {
    await open('PRODUCTION', {}, { 'rpc.fn_ica_move_save': NO })
    await page.press('SHOW')
    expect(() => page.box('KIND OF LOSS')).toThrow()
    await page.fill('WHAT HAPPENED', 'REWORK')
    const kinds = () => [...page.box('KIND OF LOSS').querySelectorAll('option')].map(o => o.textContent)
    expect(kinds()).toEqual(expect.arrayContaining(['Sewn again']))
    expect(kinds()).not.toContain('Dust')
    await page.fill('WHAT HAPPENED', 'BY_PRODUCT')
    expect(page.text()).toContain('BY-PRODUCT')
    await page.fill('WHAT HAPPENED', 'WASTE')
    await page.fill('KIND OF LOSS', 'DUST')
    await page.fill('QUANTITY', '2')
    await page.press('ADD MOVEMENT')
    expect(sent('move_save')).toMatchObject({ order_id: 'o1', kind: 'WASTE', loss_code: 'DUST', qty: '2' })
    // refused: what was typed stays
    expect((page.box('QUANTITY') as HTMLInputElement).value).toBe('2')
    server.answers['rpc.fn_ica_move_save'] = 9
    await page.press('ADD MOVEMENT')
    expect((page.box('QUANTITY') as HTMLInputElement).value).toBe('')
  })

  it('a finished order is opened again, an open one changed; scrap leaves with a paper', async () => {
    const done: Order = { ...ORDER, status: 'FINISHED', produced: 80, finished_on: '2026-03-01', moves: [] }
    await open('PRODUCTION', { orders: [done] })
    await page.press('SHOW')
    expect(page.text()).toContain('Nothing is in work.')
    expect(page.button('ADD MOVEMENT')).toBeUndefined()
    server.answers['rpc.fn_ica_home'] = HOME
    await page.press('OPEN AGAIN')
    await page.type('one box forgotten', '[aria-label="Reason"]')
    await page.press('OPEN AGAIN')
    expect(sent('order_step')).toEqual({ id: 'o1', action: 'BACK', note: 'one box forgotten' })
    await page.press('CHANGE')
    await page.fill('PLANNED QUANTITY', '95')
    await page.press('SAVE')
    expect(sent('order_save')).toMatchObject({ id: 'o1', order_no: 'MO-1', planned: '95', site_code: 'F1' })
    await page.press('TAKE OUT')
    await page.fill('PAPER THAT ALLOWS IT TO LEAVE', 'P-1')
    await page.press('SAVE')
    expect(sent('move_save')).toMatchObject({ kind: 'SCRAP_OUT', item_code: 'FABRIC', qty: '10', reference: 'P-1' })
  })

  it('compares the layers without adding variances up, and hands over the same rows', async () => {
    await open('COMPARISON')
    expect(page.text()).toContain('More used than accepted')
    expect(page.text()).toContain('Cutting loss 12 / 15')
    await page.press('VIEW CALCULATION')
    expect(cells()).toEqual(expect.arrayContaining(['95 − 86', '99 − 90', '78 − 85', '-7 %']))
    await page.press('DOWNLOAD')
    expect(saved.mock.calls[0][1]).toEqual([
      expect.objectContaining({ MATERIAL: 'FABRIC', 'Actual − standard': 9, 'For customs: actual − accepted': 9 }),
    ])
    server.answers['rpc.fn_ica_compare'] = NO
    await page.fill('FROM', '2026-02-01')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_ica_compare'] = []
    await page.fill('TO', '2026-02-28')
    expect(page.text()).toContain('No order was finished in these days.')
    expect(server.last('rpc.fn_ica_compare', 'call')).toEqual({ p_from: '2026-02-01', p_to: '2026-02-28' })
  })

  it('the mass balance names what is not explained and can be grouped another way', async () => {
    await open('MASS BALANCE')
    expect(cells()).toEqual(expect.arrayContaining(['MO-1', '80', '15', '5']))
    await page.type('BATCH', 'select')
    expect(server.last('rpc.fn_ica_balance', 'call')).toMatchObject({ p_by: 'BATCH' })
    await page.press('DOWNLOAD')
    expect(saved.mock.calls[0][1][0]).toMatchObject({ MATERIAL: 'FABRIC', 'NOT EXPLAINED': 5 })
    server.answers['rpc.fn_ica_balance'] = [{ ...MASS, key: 'DOMESTIC' }]
    await page.type('REGIME', 'select')
    expect(cells()).toContain('MAINLAND')
  })

  it('a disagreement takes only the steps that its status allows', async () => {
    await open('DISAGREEMENTS')
    await page.press('SHOW')
    const steps = [...page.box('STEP').querySelectorAll('option')].map(o => o.textContent)
    expect(steps).toEqual(expect.arrayContaining(['OBJECT', 'SUBMIT AGAIN', 'CLOSE']))
    expect(steps).not.toContain('APPEAL')
    await page.fill('OUR POSITION', 'The study shows 20 %')
    await page.fill('STEP', 'OBJECT')
    await page.fill('REFERENCE', 'OBJ-1')
    await page.press('SAVE')
    expect(sent('dispute_save')).toMatchObject({
      ...{ id: 'd1', position: 'The study shows 20 %', action: 'OBJECT', reference: 'OBJ-1', currency: 'EGP' },
    })
  })

  it('what the authority accepts never fills in our own treatment', async () => {
    await open('KINDS OF LOSS')
    expect(page.text()).toContain('Not accepted · ≤ 12 %')
    expect(cells().filter(c => c?.startsWith('Not decided'))).toHaveLength(5)
    await page.press('SET')
    expect((page.box('CUSTOMS') as HTMLSelectElement).value).toBe('')
    await page.press('This loss is accepted')
    await page.fill('CUSTOMS', 'DUTY_PAYABLE')
    await page.press('SAVE')
    expect(sent('treatment_save')).toMatchObject({
      ...{ loss_code: 'CUT', party: 'ORGANIZATION', accepted: false, customs_treatment: 'DUTY_PAYABLE' },
    })
  })

  it('a purpose of a bill of material starts on its day', async () => {
    await open('BILLS OF MATERIAL')
    expect(cells()).toEqual(expect.arrayContaining(['SHIRT', 'v3', '2026-01-01']))
    await page.press('+ SET A PURPOSE')
    await page.fill('USED FOR', 'COSTING')
    await page.fill('VALID FROM', '2026-06-01')
    await page.press('SAVE')
    expect(sent('use_save')).toMatchObject({ purpose: 'COSTING', valid_from: '2026-06-01' })
  })
})
