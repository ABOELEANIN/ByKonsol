// @vitest-environment jsdom
// Imported goods that were exported again unchanged: what is shown, and what is sent to the database.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { ReturnedGoods } from '@/features/claims/components/ReturnedGoods'
import { lotKey, newReturn, returnsFile, returnToSave, withLot, type ReturnsHome } from '@/features/claims/lib/returns'

const GOODS: ReturnsHome['returns'][number] = {
  ...{ id: 7, item_code: 'YARN', lot_no: 'ICD-1/1', qty: 300, uom: 'KG', released_on: '2026-12-01' },
  ...{ reason: 'REJECTED', checked_on: '2026-11-30', check_ref: 'CHECK-1', note: null, import_no: 'ICD-1' },
  ...{ export_no: 'ECD-1', export_line: 2, last_day: '2027-06-01', proven: true, by: 'Manager', undone: false },
}
const HOME: ReturnsHome = {
  returns: [
    GOODS,
    { ...GOODS, id: 8, lot_no: 'ICD-2/1', proven: false },
    { ...GOODS, id: 9, lot_no: 'ICD-3/1', undone: true },
  ],
  lots: [
    { item_code: 'YARN', lot_no: 'ICD-1/1', left: 700, uom: 'KG', import_no: 'ICD-1', last_day: '2027-06-01' },
    { item_code: 'FLOUR', lot_no: 'ICD-4/1', left: 5, uom: 'KG', import_no: 'ICD-4', last_day: '2027-07-01' },
  ],
  exports: [
    { line_id: 'x1', declaration_no: 'ECD-1', line_no: 2, item_code: 'YARN', quantity: 1000, uom: 'KG' },
    { line_id: 'x2', declaration_no: 'ECD-5', line_no: 1, item_code: 'RICE', quantity: 9, uom: null },
  ],
}
const YARN = lotKey({ item_code: 'YARN', lot_no: 'ICD-1/1' })

describe('goods exported again', () => {
  let page: Awaited<ReturnType<typeof partOf>> | null = null
  let server: ReturnType<typeof fakeDb>
  const flash = vi.fn()
  const after = vi.fn()
  afterEach(async () => {
    await page?.leave()
    page = null
    vi.clearAllMocks()
  })
  const open = async (answer: unknown = HOME, on = true) => {
    server = fakeDb({ 'rpc.fn_rcv_returns': answer })
    client.db = server.db
    page = (await partOf(ReturnedGoods, { on, flash, after })) as typeof page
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

  it('says whether the duty can be claimed, and hides what was taken back', async () => {
    const p = await open()
    expect(p.text()).toContain('Duty can be claimed')
    expect(p.text()).toContain('Waits for the release by customs')
    expect(p.text()).not.toContain('ICD-3/1')
    await p.press('SHOW TAKEN BACK')
    expect(p.text()).toContain('ICD-3/1')
  })

  it('fills in the rest of the lot, offers only exports of the same goods, and sends goods and lot', async () => {
    const p = await open()
    await p.press('+ GOODS EXPORTED AGAIN')
    await fill('LOT', YARN)
    expect(p.text()).toContain('ECD-1 / 2 · 1,000 KG')
    expect(p.text()).not.toContain('ECD-5')
    expect(p.text()).toContain('The duty comes back until 2027-06-01')
    await fill('EXPORT LINE', 'x1')
    await fill('WHY', 'NO_LOCAL_EQUIVALENT')
    await fill('CHECKED BY CUSTOMS ON', '2026-12-20')
    await fill('REPORT', 'CHECK-9')
    server.answers['rpc.fn_rcv_return_save'] = { error: { message: 'Only 1 of ICD-1/1 can be taken' } }
    await p.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('Only 1 of ICD-1/1 can be taken', false)
    expect(after).not.toHaveBeenCalled()
    server.answers['rpc.fn_rcv_return_save'] = 10
    await p.press('SAVE')
    expect(server.last('rpc.fn_rcv_return_save', 'call')).toEqual({
      p: {
        ...{ item_code: 'YARN', lot_no: 'ICD-1/1', qty: '700', declaration_line_id: 'x1', released_on: '', note: '' },
        ...{ reason: 'NO_LOCAL_EQUIVALENT', checked_on: '2026-12-20', check_ref: 'CHECK-9', rejection_id: '' },
      },
    })
    expect(after).toHaveBeenCalledOnce()
    expect(p.text()).not.toContain('REPORT OF THE CUSTOMS COMMITTEE')
  })

  it('takes goods back with a reason', async () => {
    const p = await open()
    await p.press('TAKE BACK')
    await p.type('wrong lot', '[aria-label="Reason"]')
    await p.press('TAKE BACK')
    expect(server.last('rpc.fn_rcv_return_undo', 'call')).toEqual({ p_id: 7, p_note: 'wrong lot' })
  })

  it('says what is missing first, and why a list cannot be read', async () => {
    let p = await open({ returns: [], lots: [], exports: [] })
    expect(p.text()).toContain('No goods were exported again yet.')
    expect(p.text()).toContain('No lot in stock has paid duty.')
    await p.leave()
    p = await open(HOME, false)
    expect(p.text()).toContain('Switch on Drawback in Settings')
    expect(p.button('+ GOODS EXPORTED AGAIN')).toBeUndefined()
    await p.leave()
    p = await open({ error: { message: 'Not allowed' } })
    expect(p.text()).toContain('Not allowed')
  })

  it('another lot lets go of an export line of other goods', () => {
    const f = withLot({ ...newReturn, declaration_line_id: 'x1' }, HOME, YARN)
    expect(f).toMatchObject({ qty: '700', declaration_line_id: 'x1' })
    const other = withLot(f, HOME, lotKey(HOME.lots[1]!))
    expect(other).toMatchObject({ qty: '5', declaration_line_id: '' })
    expect(returnToSave(other, HOME)).toMatchObject({ item_code: 'FLOUR', lot_no: 'ICD-4/1' })
    expect(returnToSave(newReturn, HOME)).toMatchObject({ item_code: '', lot_no: '' })
  })

  it('the file leaves out what was taken back', () => {
    const rows = returnsFile(HOME.returns)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      CODE: 'YARN',
      REASON: 'Rejected for good',
      'REPORT OF THE CUSTOMS COMMITTEE': 'CHECK-1',
    })
  })
})
