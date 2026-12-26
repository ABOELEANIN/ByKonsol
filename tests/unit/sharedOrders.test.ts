// @vitest-environment jsdom
// SHARED ORDERS as a person uses it: one order with two imports, a share written down, approved, refused and taken back.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { YearlyClient } from '@/features/yearly'
import { nameOfSource, tooMuch, typedTotal, type Share, type SharedOrder } from '@/features/yearly/lib/shares'

const YEAR = {
  ...{ id: 'y1', code: '2025', starts_on: '2025-01-01', ends_on: '2025-12-31', status: 'OPEN' },
  ...{ periods: [], events: [], reports: [], still_open: [] },
}
const HOME = { organization: 'o1', people: [], years: [YEAR] }
const A = { source: 'la', lot_no: 'A/1', regime: 'TEMP_ADMISSION', used: 150, declaration_no: 'ICD-A', line_no: 1 }
const B = { ...A, source: 'lb', lot_no: 'B/1', used: 50, declaration_no: 'ICD-B' }
const ORDER: SharedOrder = {
  ...{ order_id: 'o1', order_no: 'MO-1', finished_on: '2025-05-31', site_code: 'F1', product: 'SHIRT' },
  ...{ material: 'YARN', uom: 'KG', figures: 'N-1 v1', produced: 100, accepted: 180, open: true, shares: [] },
  sources: [
    { ...A, registered_on: '2025-01-10' },
    { ...B, registered_on: '2025-04-10' },
  ],
}
const SHARE: Share = {
  ...{ id: 's1', version: 1, method: 'LINES', accepted: 180, basis: 'Decision of the authority', reference: 'P-1' },
  ...{ residual: 0, status: 'PROPOSED', decided_why: null, day: '2025-06-01', by: 'Mona', decider: null, papers: [] },
  lines: [
    { source: 'la', weight: null, qty: 130, used: 150 },
    { source: 'lb', weight: null, qty: 50, used: 50 },
  ],
}
const agreed: SharedOrder = { ...ORDER, open: false, shares: [{ ...SHARE, status: 'APPROVED', decider: 'Omar' }] }

let page: Awaited<ReturnType<typeof partOf<object>>> | undefined
let server: ReturnType<typeof fakeDb>
afterEach(async () => {
  await page?.leave()
  page = undefined
})
async function open(rows: unknown, home: object = HOME) {
  server = fakeDb({ 'rpc.fn_fyr_home': home, 'rpc.fn_fyr_shares': rows })
  client.db = server.db
  page = await partOf(YearlyClient, {})
  await page.press('SHARED ORDERS')
  return page
}
const call = (fn: string) => server.last(`rpc.fn_fyr_${fn}`, 'call') as Record<string, unknown>
const cells = () => [...(page?.at.querySelectorAll('td') ?? [])].map(td => td.textContent)

describe('shared orders', () => {
  it('counts nothing as too much while no share fits', () => {
    const [a, b] = agreed.sources
    if (!a || !b) throw new Error('two imports')
    expect(tooMuch({ ...agreed, open: true }, a)).toBeNull()
    expect(tooMuch(ORDER, a)).toBeNull()
    expect([tooMuch(agreed, a), tooMuch(agreed, b)]).toEqual([20, 0])
    expect(nameOfSource({ ...a, declaration_no: null })).toBe('A/1')
    expect(nameOfSource({ ...a, declaration_no: null, lot_no: null })).toBe('—')
    expect(typedTotal(ORDER, { la: '130.1', lb: 'x' })).toBe(130.1)
  })

  it('says why nothing can be shown, and what is still empty', async () => {
    const p = await open({ error: { message: 'Not allowed' } })
    expect(p.text()).toContain('Not allowed')
    server.answers['rpc.fn_fyr_shares'] = []
    await p.press('TRY AGAIN')
    expect(p.text()).toContain('No production order of this year used one material from several imports.')
    await p.leave()
    expect((await open([], { ...HOME, years: [] })).text()).toContain('No fiscal years yet.')
  })

  it('writes down a number for each import, as quantities or as weights', async () => {
    const p = await open([ORDER])
    expect(p.text()).toContain('No approved share')
    expect(call('shares')).toEqual({ p_from: '2025-01-01', p_to: '2025-12-31' })
    await p.press('WRITE A SHARE DOWN')
    await p.fill('HOW IT IS DIVIDED', 'LINES')
    await p.fill('NUMBER OF THE PAPER', 'P-1')
    await p.fill('WHAT THE SHARES ARE BASED ON', 'Decision')
    await p.type('130', '[aria-label="ICD-A / 1"]')
    await p.type('50', '[aria-label="ICD-B / 1"]')
    expect(p.text()).toContain('Together: 180')
    await p.fill('HOW IT IS DIVIDED', 'PROPORTION')
    expect(p.text()).toContain('WEIGHT')
    expect(p.text()).not.toContain('Together:')
    await p.press('SAVE')
    expect(call('share_save').p).toEqual({
      ...{ order_id: 'o1', material: 'YARN', method: 'PROPORTION', reference: 'P-1', basis: 'Decision' },
      lines: [
        { source: 'la', value: '130' },
        { source: 'lb', value: '50' },
      ],
    })
  })

  it('a second person approves or refuses it, and an approved one is taken back with a reason', async () => {
    const p = await open([{ ...ORDER, shares: [SHARE] }])
    expect(p.text()).toContain('Waits for approval')
    expect(p.text()).not.toContain('WRITE A SHARE DOWN')
    await p.press('APPROVE')
    expect(call('share_step').p).toEqual({ id: 's1', action: 'APPROVE', note: '' })
    server.answers['rpc.fn_fyr_shares'] = [agreed]
    server.answers['rpc.fn_fyr_home'] = { ...HOME, years: [{ ...YEAR }] }
    await p.press('REFUSE')
    await p.type('wrong', '[aria-label="Reason"]')
    await p.press('REFUSE')
    expect(call('share_step').p).toEqual({ id: 's1', action: 'REFUSE', note: 'wrong' })
    expect(cells()).toEqual(expect.arrayContaining(['150', '130', '20', '0']))
    await p.press('TAKE BACK')
    await p.type('withdrawn', '[aria-label="Reason"]')
    await p.press('TAKE BACK')
    expect(call('share_step').p).toEqual({ id: 's1', action: 'TAKE_BACK', note: 'withdrawn' })
  })

  it('a closed year is only read', async () => {
    const p = await open(
      [
        {
          ...agreed,
          shares: [{ ...SHARE, method: 'PROPORTION', lines: [{ source: 'gone', weight: 3, qty: 180, used: 200 }] }],
        },
      ],
      {
        ...HOME,
        years: [{ ...YEAR, status: 'CLOSED' }],
      },
    )
    expect(p.text()).toContain('gone: 180 (3)')
    expect(p.text()).not.toContain('TAKE BACK')
    expect(p.text()).not.toContain('WRITE A SHARE DOWN')
  })
})
