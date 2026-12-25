// @vitest-environment jsdom
// Goods refused for their quality: the papers, the next step, and what is sent to the database.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { RefusedGoods } from '@/features/claims/components/RefusedGoods'
import { ReturnedGoods } from '@/features/claims/components/ReturnedGoods'
import { casesFile, nextStep, type Case, type RejectionsHome } from '@/features/claims/lib/rejections'
import { lotKey, newReturn, stateOf, withLot, type ReturnsHome } from '@/features/claims/lib/returns'

const CASE: Case = {
  ...{ id: 'q1', case_no: 'QR-1', item_code: 'YARN', lot_no: 'ICD-1/1', uom: 'KG', rejected_qty: 300 },
  ...{ reason: 'Wrong colour', inspected_on: '2026-12-01', inspection_ref: 'QC-1', ncr_ref: 'NCR-1' },
  ...{ quarantine_ref: null, rejected_on: '2026-12-02', rejection_ref: 'RJ-1', final_on: '2026-12-03' },
  ...{ final_ref: 'FR-1', supplier_told_on: null, supplier_ref: null, return_ref: 'RMA-1', note: null },
  ...{ import_no: 'ICD-1', import_line: 1, imported_on: '2026-11-01', regime: 'HOME_USE', currency: 'EGP' },
  ...{ duty_paid: 100_000, vat_paid: null, last_day: '2027-11-01', returned: 200, proven: 100, by: 'Manager' },
  settlements: [
    {
      ...{ id: 4, kind: 'SUPPLIER_CREDIT', amount: 6000, currency: 'EGP', happened_on: '2026-12-05' },
      ...{ reference: 'CN-1', note: null, reverses_id: null, reversed: false },
    },
  ],
}
const HOME: RejectionsHome = {
  cases: [CASE],
  lots: [{ item_code: 'YARN', lot_no: 'ICD-1/1', left: 700, uom: 'KG', import_no: 'ICD-1', regime: 'HOME_USE' }],
}

describe('goods refused for their quality', () => {
  let page: Awaited<ReturnType<typeof partOf>> | null = null
  let server: ReturnType<typeof fakeDb>
  const flash = vi.fn()
  const after = vi.fn()
  afterEach(async () => {
    await page?.leave()
    page = null
    vi.clearAllMocks()
  })
  const open = async (answers: Record<string, unknown> = { 'rpc.fn_rcv_rejections': HOME }) => {
    server = fakeDb(answers)
    client.db = server.db
    page = (await partOf(RefusedGoods, { flash, after })) as typeof page
    return page!
  }
  const fill = async (heading: string, value: string) => {
    const box = [...page!.at.querySelectorAll('input,select')].find(b =>
      document.getElementById(b.getAttribute('aria-labelledby') || '')?.textContent?.startsWith(heading),
    )
    if (!box) throw new Error(`No box "${heading}"`)
    box.setAttribute('data-now', '')
    await page!.type(value, '[data-now]')
    box.removeAttribute('data-now')
  }

  it('names the next step in the order of the procedure', () => {
    const at = (part: Partial<Case>) => nextStep({ ...CASE, ...part })
    expect(at({ rejected_on: null })).toBe('Formal rejection is missing')
    expect(at({ final_on: null })).toBe('Final refusal is missing')
    expect(at({ return_ref: null })).toBe('Permission to return is missing')
    expect(at({})).toBe('Goods still have to leave')
    expect(at({ returned: 300 })).toBe('Waits for customs or for the proof that they left')
    expect(at({ returned: 300, proven: 300 })).toBe('Duty can be claimed')
  })

  it('shows the rule for refused goods, and only the Portal Admin sets a new one', async () => {
    const rule = {
      ...{ id: 1, country_code: 'EG', refund_pct: 100, return_months: 12, effective_from: '2020-01-01' },
      ...{ effective_to: null, basis: 'Customs law', confirmed: false },
    }
    const RULES = { can_edit: false, rules: [rule], sources: [] }
    const p = await open({ 'rpc.fn_rcv_rejections': HOME, 'rpc.fn_fnl_rules': RULES })
    expect(p.text()).toContain('100 %')
    expect(p.text()).toContain('Verify statutory applicability before final regulatory posting.')
    expect(p.button('+ NEW RULE')).toBeUndefined()
    await p.leave()
    const sources = [{ id: 'l1', name: 'Law 207, article 60', confirmed: true }]
    const q = await open({ 'rpc.fn_rcv_rejections': HOME, 'rpc.fn_fnl_rules': { ...RULES, can_edit: true, sources } })
    await q.press('+ NEW RULE')
    await fill('HOW MUCH OF THE DUTY COMES BACK %', '80')
    await fill('MONTHS TO SEND THEM BACK', '6')
    await fill('WHAT IT STANDS ON', 'Decree 1')
    await fill('LEGAL SOURCE', 'l1')
    await q.press('SAVE')
    expect(server.last('rpc.fn_fnl_rule_save', 'call')).toMatchObject({
      p: { refund_pct: '80', return_months: '6', basis: 'Decree 1', source_id: 'l1' },
    })
    expect(flash).toHaveBeenLastCalledWith('Saved', true)
  })

  it('shows the papers, what is missing, and the money of the supplier apart', async () => {
    const p = await open()
    await p.press('OPEN')
    expect(p.text()).toContain('NCR-1')
    expect(p.text()).toContain('Missing')
    expect(p.text()).toContain('Credit note of the supplier')
    await p.press('TAKE BACK')
    await p.type('typed twice', '[aria-label="Reason"]')
    await p.press('TAKE BACK')
    expect(server.last('rpc.fn_rcv_settlement_save', 'call')).toEqual({ p: { reverses_id: '4', note: 'typed twice' } })
    await p.press('+ AMOUNT')
    await fill('KIND', 'RETURN_FREIGHT')
    await fill('AMOUNT', '250')
    await fill('NUMBER OF THE PAPER', 'INV-9')
    await p.press('SAVE')
    expect(server.last('rpc.fn_rcv_settlement_save', 'call')).toMatchObject({
      p: { rejection_id: 'q1', kind: 'RETURN_FREIGHT', amount: '250', currency: 'EGP', reference: 'INV-9' },
    })
  })

  it('sends a new case with its goods and lot, and opens a saved one', async () => {
    const p = await open()
    await p.press('+ REFUSED GOODS')
    await fill('LOT', lotKey({ item_code: 'YARN', lot_no: 'ICD-1/1' }))
    await fill('REFUSED QUANTITY', '5')
    await p.press('SAVE')
    expect(server.last('rpc.fn_rcv_rejection_save', 'call')).toMatchObject({
      p: { id: '', item_code: 'YARN', lot_no: 'ICD-1/1', rejected_qty: '5', final_on: '' },
    })
    await p.press('EDIT')
    await fill('QUARANTINE', 'Q-7')
    await p.press('SAVE')
    expect(server.last('rpc.fn_rcv_rejection_save', 'call')).toMatchObject({
      p: { id: 'q1', quarantine_ref: 'Q-7', rejected_qty: '300' },
    })
  })

  it('says so when nothing was refused or the list cannot be read', async () => {
    let p = await open({ 'rpc.fn_rcv_rejections': { cases: [], lots: [] } })
    expect(p.text()).toContain('No goods were refused yet.')
    await p.leave()
    p = await open({ 'rpc.fn_rcv_rejections': { error: { message: 'Not allowed' } } })
    expect(p.text()).toContain('Not allowed')
  })

  it('the file has every paper of the case', () => {
    expect(casesFile([CASE])[0]).toMatchObject({ CASE: 'QR-1', 'FINAL REFUSAL': 'FR-1', 'PROVEN TO HAVE LEFT': 100 })
  })

  it('home use goods go back with their case, and need the proof that they left', async () => {
    const lot = { ...HOME.lots[0]!, last_day: '2027-11-01', cases: [{ id: 'q1', case_no: 'QR-1' }] }
    const gone: ReturnsHome['returns'][number] = {
      ...{ id: 7, item_code: 'YARN', lot_no: 'ICD-1/1', qty: 200, uom: 'KG', released_on: '2026-12-04' },
      ...{ reason: 'REJECTED', checked_on: '2026-12-03', check_ref: 'C-1', note: null, import_no: 'ICD-1' },
      ...{ export_no: 'ECD-1', export_line: 1, last_day: '2027-11-01', proven: false, by: null, undone: false },
      ...{ regime: 'HOME_USE', case_no: 'QR-1', departed_on: null, departure_ref: null, released: true },
    }
    const h: ReturnsHome = { returns: [gone], lots: [lot], exports: [] }
    expect(withLot(newReturn, h, lotKey(lot))).toMatchObject({ reason: 'REJECTED', rejection_id: 'q1' })
    expect(stateOf({ ...gone, departed_on: '2026-12-05' })).toBe('Waits for the release by customs')
    server = fakeDb({ 'rpc.fn_rcv_returns': h })
    client.db = server.db
    page = (await partOf(ReturnedGoods, { on: false, flash, after })) as typeof page
    expect(page!.text()).toContain('Waits for the proof that they left')
    await page!.press('PROOF OF DEPARTURE')
    await page!.type('2026-12-05', '[aria-label="Left the country on"]')
    await page!.type('BL-1', '[aria-label="Number of the paper"]')
    await page!.press('SAVE')
    expect(server.last('rpc.fn_rcv_departure_save', 'call')).toEqual({ p_id: 7, p_day: '2026-12-05', p_ref: 'BL-1' })
  })
})
