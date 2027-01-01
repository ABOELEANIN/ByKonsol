// @vitest-environment jsdom
// Temporary admission until customs released it: the open balance, settlement applications, and goods with a subcontractor.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { Settlement } from '@/features/claims/components/Settlement'
import {
  applicationFile,
  canChoose,
  exportWhy,
  isLess,
  moveToSave,
  type Application,
  type SettleExport,
  type SettlementHome,
} from '@/features/claims/lib/settlement'

let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
afterEach(() => page?.leave())

const ready = (id: string, e: Partial<SettleExport> = {}): SettleExport => ({
  ...{
    declaration_id: id,
    declaration_no: `ECD-${id}`,
    released_on: '2027-01-02',
    ready: 900,
    submitted: 0,
    settled: 0,
  },
  ...{ why: null, goods: [{ item_code: 'YARN', qty: 900, uom: 'KG' }], ...e },
})
const application = (a: Partial<Application> = {}): Application => ({
  ...{ id: 'a1', status: 'SUBMITTED', application_no: 'SA-1', submitted_on: '2027-01-03', paper_kind: null },
  ...{ paper_no: null, decided_on: null, statement_no: null, reason: null, note: null, by: 'Mona', papers: [] },
  exports: [{ id: 'x9', declaration_no: 'ECD-x9' }],
  lines: [
    {
      ...{ id: 7, export_no: 'ECD-x9', import_no: 'ICD-1', line_no: 1, item_code: 'YARN', lot_no: 'L1' },
      ...{ product: 'SHIRT', qty: 900, approved: null, reason: null },
    },
  ],
  ...a,
})
const HOME: SettlementHome = {
  ...{ organization: 'o1', may: true, may_close: true, today: '2027-02-01' },
  lines: [
    {
      ...{ line_id: 'l1', declaration_no: 'ICD-1', line_no: 1, item_code: 'YARN', description: 'Cotton', uom: 'KG' },
      ...{ received: 10000, stock: 1000, outside: 600, used: 8000, letter: 8000, submitted: 0, approved: 8000 },
      ...{ released: 1000, open: 1234, last_day: '2027-06-01' },
    },
  ],
  exports: [ready('x1'), ready('x2', { why: 'LETTER' }), ready('x3')],
  applications: [application({ id: 'a2', status: 'DRAFT', exports: [{ id: 'x3', declaration_no: 'ECD-x3' }] })],
  lots: [{ item_code: 'YARN', lot_no: 'L1', here: 400, uom: 'KG' }],
  outside: [
    {
      ...{ item_code: 'YARN', lot_no: 'L1', subcontractor_uid: 'EGX1', subcontractor: 'Nile Dyeing', outside: 600 },
      ...{ due_on: '2027-01-20', uom: 'KG' },
    },
  ],
  moves: [
    {
      ...{ id: 5, kind: 'OUT', item_code: 'YARN', lot_no: 'L1', subcontractor: 'Nile Dyeing', qty: 600, note: null },
      ...{
        moved_on: '2027-01-05',
        paper_no: 'DN-1',
        due_on: '2027-01-20',
        came_as: null,
        undone_why: null,
        by: 'Mona',
      },
    },
  ],
}

async function open(home: Partial<SettlementHome> | null = {}, on = true) {
  const server = fakeDb({
    ...{ 'rpc.fn_tad_home': home && { ...HOME, ...home }, 'rpc.fn_tad_apply': 'a1', 'rpc.fn_tad_step': null },
    'rpc.fn_tad_subcontract': 1,
  })
  client.db = server.db
  const say = { flash: vi.fn(), after: vi.fn() }
  page = await partOf(Settlement, { on, ...say })
  return { ...say, sent: (fn: string) => (server.last(`rpc.${fn}`, 'call') as { p: object }).p }
}

describe('what can be settled', () => {
  it('says what stands in the way of an export', () => {
    expect(exportWhy(ready('x'))).toBe('')
    expect(exportWhy(ready('x', { why: 'NOT_RELEASED' }))).toContain('has not released')
    expect(exportWhy(ready('x', { ready: 0, submitted: 5 }))).toBe('Waits for customs')
    expect(exportWhy(ready('x', { ready: 0 }))).toBe('More was used than the letter accepts')
  })
  it('an export stands in one draft only', () => {
    expect(canChoose(HOME).map(e => e.declaration_id)).toEqual(['x1'])
    expect(canChoose(HOME, ['x3']).map(e => e.declaration_id)).toEqual(['x1', 'x3'])
  })
  it('a file has one row per line', () => {
    expect(applicationFile(application())).toEqual([
      expect.objectContaining({ APPLICATION: 'SA-1', EXPORT: 'ECD-x9', QUANTITY: 900, RELEASED: null }),
    ])
  })
  it('less than asked needs a reason', () => {
    const [l] = application().lines
    expect([isLess(l, { q7: '800' }), isLess(l, { q7: '900' })]).toEqual([true, false])
  })
  it('goods that come back bring their subcontractor with them', () => {
    expect(moveToSave({ kind: 'BACK', goods: '["YARN","L1","EGX1"]', qty: '5' })).toEqual({
      ...{ kind: 'BACK', qty: '5', item_code: 'YARN', lot_no: 'L1', subcontractor_uid: 'EGX1' },
    })
    expect(moveToSave({ kind: 'OUT', goods: '', subcontractor_uid: 'EGX2' })).toMatchObject({
      ...{ item_code: '', subcontractor_uid: 'EGX2' },
    })
  })
})

describe('the tab temporary admission', () => {
  it('shows the quantities side by side', async () => {
    await open()
    for (const words of ['10,000', '8,000', '1,234', 'Nile Dyeing', 'Ready for an application', 'ENTER THE LETTER'])
      expect(page.text()).toContain(words)
  })
  it('makes an application of the chosen exports', async () => {
    const m = await open()
    await page.press('+ NEW APPLICATION')
    await page.press('ECD-x1')
    await page.fill('NOTE', 'January')
    await page.press('SAVE')
    expect(m.sent('fn_tad_apply')).toEqual({ id: '', note: 'January', exports: ['x1'] })
    expect(m.after).toHaveBeenCalled()
  })
  it('changes, sends and deletes a draft', async () => {
    const m = await open()
    await page.unfold()
    await page.press('CHANGE')
    await page.press('ECD-x3')
    await page.press('ECD-x1')
    await page.press('SAVE')
    expect(m.sent('fn_tad_apply')).toMatchObject({ id: 'a2', exports: ['x1'] })
    await page.press('SENT TO CUSTOMS')
    await page.fill('NUMBER OF THE APPLICATION', 'SA-7')
    await page.press('SAVE')
    expect(m.sent('fn_tad_step')).toMatchObject({ id: 'a2', action: 'SUBMIT', no: 'SA-7' })
    await page.press('DELETE DRAFT')
    expect(m.sent('fn_tad_step')).toEqual({ id: 'a2', action: 'DELETE', reason: '' })
  })
  it('records what customs released, with the reason for less', async () => {
    const m = await open({ applications: [application()] })
    await page.press('CUSTOMS RELEASED IT')
    expect(page.text()).toContain('Add the paper of customs to the application first.')
    await page.fill('PAPER OF CUSTOMS', 'SETTLEMENT_REPORT')
    await page.fill('NUMBER OF THE PAPER', 'SR-1')
    await page.fill('NUMBER OF THE GUARANTEE STATEMENT', 'GS-1')
    await page.type('800', '[aria-label="Released by customs"]')
    await page.type('Waste', '[aria-label="Why customs released less"]')
    await page.press('SAVE')
    expect(m.sent('fn_tad_step')).toMatchObject({
      ...{ id: 'a1', action: 'APPROVE', paper_kind: 'SETTLEMENT_REPORT', no: 'SR-1', statement_no: 'GS-1' },
      lines: [{ id: 7, approved: '800', reason: 'Waste' }],
    })
  })
  it('opens a released application again with a reason', async () => {
    const closed = { status: 'APPROVED', paper_kind: 'RELEASE_LETTER', paper_no: 'CRL-1' } as const
    const m = await open({ applications: [application(closed)] })
    expect(page.text()).toContain('CRL-1')
    await page.unfold()
    await page.press('OPEN AGAIN')
    await page.type('Wrong letter', '[aria-label="Reason"]')
    await page.press('OPEN AGAIN')
    expect(m.sent('fn_tad_step')).toEqual({ id: 'a1', action: 'REOPEN', reason: 'Wrong letter' })
  })
  it('sends goods to a subcontractor and takes them back', async () => {
    const m = await open()
    await page.press('GOODS GO OUT')
    await page.fill('QUANTITY', '100')
    await page.fill('GOODS', '["YARN","L1"]')
    await page.press('SAVE')
    expect(m.sent('fn_tad_subcontract')).toMatchObject({ kind: 'OUT', item_code: 'YARN', lot_no: 'L1', qty: '100' })
    await page.press('GOODS COME BACK')
    await page.fill('GOODS', '["YARN","L1","EGX1"]')
    await page.press('SAVE')
    expect(m.sent('fn_tad_subcontract')).toMatchObject({ kind: 'BACK', subcontractor_uid: 'EGX1', came_as: 'PRODUCT' })
  })
  it('shows no buttons to who may only look, and says when it is off or empty', async () => {
    await open({ may: false, may_close: false, applications: [application()] })
    for (const name of ['+ NEW APPLICATION', 'CUSTOMS RELEASED IT', 'WITHDRAW', 'GOODS GO OUT', 'TAKE BACK'])
      expect(page.button(name)).toBeUndefined()
    await page.leave()
    await open({ lines: [], exports: [], applications: [], outside: [], moves: [], lots: [] })
    for (const words of ['No application yet.', 'Every export is settled.', 'No goods with a subcontractor yet.'])
      expect(page.text()).toContain(words)
    await page.leave()
    await open({}, false)
    expect(page.text()).toContain('Switch on Temporary admission')
  })
})
