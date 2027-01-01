// @vitest-environment jsdom
// GOEIC and NTRA as a person uses the page: what waits, one flow with its statuses, custody, IMEI numbers and the HS codes.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Authorities } from '@/features/authorities'
import {
  type Authority,
  dayFields,
  type Flow,
  type Home,
  lookOf,
  nextOf,
  type Open,
  type Scope,
  type Step,
} from '@/features/authorities/lib/authorities'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { backend } = vi.hoisted(() => ({ backend: { is: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call') as { p: Record<string, unknown> }
const inRow = (says: string, name: string) =>
  act(async () => {
    const row = [...page.at.querySelectorAll('tr')].find(r => r.textContent?.includes(says))
    const button = [...(row?.querySelectorAll('button') ?? [])].find(b => b.textContent === name)
    if (!button) throw new Error(`No "${name}" beside "${says}"`)
    button.click()
  })

const status = (code: string, meaning: string, needs: string[] = []) => ({
  ...{ code, meaning, needs, name: null, color: null },
})
const goeic: Authority = {
  code: 'GOEIC',
  name: 'GOEIC',
  statuses: [
    status('GOE_TO_REQUEST', 'START'),
    status('GOE_REQUESTED', 'WAIT', ['reference']),
    status('GOE_SAMPLES', 'SAMPLES', ['samples']),
    status('GOE_CUSTODY', 'CUSTODY', ['place']),
    status('GOE_CONFORMING', 'CLEAR', ['paper']),
    status('GOE_REFUSED', 'REFUSED', ['note']),
    status('GOE_APPEAL', 'APPEAL'),
    status('GOE_GONE', 'GONE', ['paper']),
    status('GOE_NOT_NEEDED', 'NOT_NEEDED', ['note']),
  ],
}
const step = (id: number, code: string, more: Partial<Step> = {}): Step => ({
  ...{ id, status: code, on: '2026-12-20', reference: null, paper: null, laboratory: null, samples: null },
  ...{ place: null, note: null, by: 'Mona', back_why: null, ...more },
})
const flow = (more: Partial<Flow> = {}): Flow => ({
  ...{ id: 'f1', shipment_id: 's1', shipment: 'FIN-1', authority: 'GOEIC', status: 'GOE_REQUESTED', meaning: 'WAIT' },
  ...{ custody: false, on: '2026-12-20', name: null, color: null, own: null },
  ...{ arrived_on: null, samples_back_on: null, back_on: null, days: [] },
  lines: [
    {
      ...{ id: 'l1', item: 'PHONE', name: 'Phone', hs: '8517130000', quantity: 60, of: 100, uom: 'PCS' },
      ...{ missing: ['TYPE_APPROVAL'], model: 'X-100', on_invoice: false, numbers: 1, wants_numbers: true },
    },
  ],
  steps: [step(1, 'GOE_TO_REQUEST'), step(2, 'GOE_REQUESTED', { reference: 'N-7' })],
  ...more,
})
const open = (line_id: string, why: Open['why'], more: Partial<Open> = {}): Open => ({
  ...{ shipment_id: 's2', shipment: 'FIN-2', line_id, item: line_id, name: null, hs: '6802', quantity: 100 },
  ...{ left_over: 40, uom: 'KG', authority: 'GOEIC', why, basis: 'Annex 8', goods: 'Building stone', ...more },
})
const home = (more: Partial<Home> = {}): Home => ({
  ...{ may: true, super: false, authorities: [goeic], cases: [flow()] },
  open: [open('STONE', 'LIST'), open('TILE', 'ITEM', { goods: null }), open('DYE', 'PART')],
  exempt: [
    { id: 'e1', item: 'YARN', authority: 'GOEIC', reason: 'Own factory', paper: 'Card 7', until: null, late: null },
    { id: 'e2', item: 'ZIP', authority: 'GOEIC', reason: 'Old', paper: 'Card 8', until: '2026-01-01', late: true },
  ],
  ...more,
})
const scope: Scope = {
  ...{ id: 'c1', authority: 'GOEIC', hs: '6802', whole: true, numbers: false, basis: 'Annex 8, item 3' },
  ...{ goods: 'Building stone', from: '2026-01-01', to: null, source: null },
}
const show = async (answer: unknown = home(), codes: unknown = [scope]) => {
  server = fakeDb({ 'rpc.fn_authority_home': answer, 'rpc.fn_authority_scope': codes })
  backend.is = server.db
  page = await partOf(Authorities, {})
}
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00Z') }))
afterEach(async () => {
  await page?.leave()
  vi.useRealTimers()
})

describe('the rules of a flow', () => {
  const codes = (f: Flow) => nextOf(f, [goeic]).map(s => s.code)
  it('offers a result only after the request, and an appeal only after a refusal', () => {
    const start = flow({ status: 'GOE_TO_REQUEST', meaning: 'START', steps: [step(1, 'GOE_TO_REQUEST')] })
    expect(codes(start)).toEqual(['GOE_REQUESTED', 'GOE_NOT_NEEDED'])
    expect(codes(flow())).toEqual(['GOE_SAMPLES', 'GOE_CUSTODY', 'GOE_CONFORMING', 'GOE_REFUSED', 'GOE_NOT_NEEDED'])
    const refused = flow({ status: 'GOE_REFUSED', meaning: 'REFUSED', steps: [step(2, 'GOE_REFUSED')] })
    expect(codes(refused)).toEqual(['GOE_REQUESTED', 'GOE_APPEAL', 'GOE_GONE'])
    expect(codes(flow({ meaning: 'CLEAR' }))).toEqual([])
    expect(nextOf(flow({ authority: 'NTRA' }), [goeic])).toEqual([])
  })
  it('shows the name of the portal admin first, then the one of the app, then the code', () => {
    expect(lookOf({ status: 'GOE_CUSTODY', name: 'Held', color: '#111111' })).toEqual({
      label: 'Held',
      color: '#111111',
    })
    expect(lookOf({ status: 'GOE_CUSTODY', name: null, color: null }).label).toBe('Under custody')
    expect(lookOf({ status: 'ELSE', name: null, color: null })).toEqual({ label: 'ELSE', color: '#94A3B8' })
  })
  it('asks only for days that can have happened', () => {
    const keys = (f: Flow) => dayFields(f).map(x => x.key)
    expect(keys(flow())).toEqual([])
    expect(keys(flow({ custody: true }))).toEqual(['arrived_on'])
    const all = flow({ custody: true, arrived_on: '2026-12-21', steps: [step(3, 'GOE_SAMPLES', { samples: 2 })] })
    expect(keys(all)).toEqual(['arrived_on', 'back_on', 'samples_back_on'])
  })
})

describe('the page', () => {
  it('says why nothing is shown, and that customs is off', async () => {
    await show(NO)
    expect(page.text()).toContain('Not allowed')
    await page.leave()
    await show({})
    expect(page.text()).toContain('Customs is switched off for this organization.')
  })

  it('shows a flow with what is missing, and enters the next status', async () => {
    await show(home({ cases: [flow({ days: [{ kind: 'APPEAL', due: '2026-12-30' }] })] }))
    await inRow('FIN-1', 'OPEN')
    for (const text of ['The type approval of this model is missing', 'model name as it was approved', 'N-7', 'Mona'])
      expect(page.text()).toContain(text)
    expect(page.text()).toContain('Last day to appeal')
    await page.press('NEXT STATUS')
    await page.fill('STATUS', 'GOE_CUSTODY')
    await page.fill('DAY', '2026-12-24')
    await page.fill('WAREHOUSE', 'Our warehouse')
    await page.press('SAVE')
    expect(sent('fn_authority_step').p).toMatchObject({
      ...{ case: 'f1', status: 'GOE_CUSTODY', on: '2026-12-24', place: 'Our warehouse' },
    })
  })

  it('takes the last status back with a reason, and keeps the reason in view when it fails', async () => {
    const steps = [...flow().steps, step(3, 'GOE_SAMPLES', { samples: 2, back_why: 'Wrong shipment' })]
    await show(home({ cases: [flow({ steps })] }))
    await inRow('FIN-1', 'OPEN')
    expect(page.text()).toContain('Wrong shipment')
    await page.fill('WHY THE LAST STATUS IS WRONG', 'Typed twice')
    server.answers['rpc.fn_authority_step_back'] = NO
    await page.press('TAKE BACK THE LAST STATUS')
    expect(page.box('WHY THE LAST STATUS IS WRONG').value).toBe('Typed twice')
    delete server.answers['rpc.fn_authority_step_back']
    await page.press('TAKE BACK THE LAST STATUS')
    expect(server.last('rpc.fn_authority_step_back', 'call')).toEqual({ p_step: 2, p_why: 'Typed twice' })
    expect(page.box('WHY THE LAST STATUS IS WRONG').value).toBe('')
  })

  it('enters the days of goods under custody', async () => {
    await show(home({ cases: [flow({ custody: true })] }))
    await inRow('FIN-1', 'OPEN')
    expect(page.text()).toContain('These goods are under custody.')
    await page.press('DAYS')
    await page.fill('GOODS REACHED THE WAREHOUSE', '2026-12-23')
    await page.press('SAVE')
    expect(sent('fn_authority_days_save').p).toMatchObject({ case: 'f1', arrived_on: '2026-12-23' })
  })

  it('reads and stores the IMEI numbers of one line', async () => {
    await show()
    server.answers['rpc.fn_authority_units'] = NO
    await inRow('FIN-1', 'OPEN')
    await page.press('IMEI NUMBERS')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_authority_units'] = ['490154203237518']
    await page.press('IMEI NUMBERS')
    expect(page.text()).toContain('1 / 60')
    await page.fill('IMEI NUMBERS', '490154203237518, 356938035643809')
    expect(page.text()).toContain('2 / 60')
    await page.press('SAVE')
    expect(server.last('rpc.fn_authority_units_save', 'call')).toEqual({
      ...{ p_case: 'f1', p_line: 'l1', p_numbers: '490154203237518, 356938035643809' },
    })
  })

  it('opens one flow for all goods of a shipment that wait, with less when a person says so', async () => {
    await show()
    await page.press('WAITING (3)')
    expect(page.text()).toContain('Only some goods of this HS code')
    await inRow('STONE', 'OPEN THE FLOW')
    await page.type('25', '[aria-label="IN THIS FLOW"]')
    await page.press('SAVE')
    expect(sent('fn_authority_start').p).toMatchObject({
      ...{ shipment: 's2', authority: 'GOEIC' },
      lines: [
        { id: 'STONE', quantity: '25' },
        { id: 'TILE', quantity: '40' },
      ],
    })
  })

  it('keeps goods that need no inspection, with the paper that says so', async () => {
    await show()
    await page.press('NOT NEEDED')
    expect(page.text()).toContain('No last day')
    await inRow('YARN', 'END')
    expect(sent('fn_authority_exempt_save').p).toEqual({ end: 'e1' })
    await page.press('+ ADD GOODS')
    await page.fill('REASON', 'Input of our own factory')
    await page.fill('PAPER', 'Card 9')
    await page.press('SAVE')
    expect(sent('fn_authority_exempt_save').p).toBeDefined()
  })

  it('shows the HS codes to everybody, and lets only the Portal Super Admin change them', async () => {
    await show()
    await page.press('HS CODES AND LAST DAYS')
    expect(page.text()).toContain('2026-01-01 – …')
    expect(page.button('+ NEW HS CODE')).toBeUndefined()
    await page.leave()
    await show(home({ super: true }), [scope, { ...scope, id: 'c2', hs: '3204', whole: false, from: null }])
    await page.press('HS CODES AND LAST DAYS')
    expect(page.text()).toContain('Only some goods: the app asks')
    await page.press('+ NEW HS CODE')
    await page.press('CANCEL')
    await inRow('6802', 'EDIT')
    await page.fill('GOODS THAT THE RULE MEANS', 'Marble and granite')
    await page.press('SAVE')
    expect(sent('fn_authority_scope_save').p).toMatchObject({ id: 'c1', hs: '6802', goods: 'Marble and granite' })
  })

  it('shows how many days an authority gives, and the Portal Super Admin changes them', async () => {
    await show(home({ super: true }))
    await page.press('HS CODES AND LAST DAYS')
    expect(page.text()).toContain('No last days yet.')
    const rule = { authority: 'GOEIC', kind: 'SAMPLES', days: 15, food: 2, source: 'GOEIC, rules' }
    server.answers['rpc.fn_authority_day_list'] = [rule, { ...rule, kind: 'OTHER', food: null }]
    await page.press('FLOWS')
    await page.press('HS CODES AND LAST DAYS')
    await inRow('Last day to collect the samples', 'EDIT')
    await page.fill('DAYS', '20')
    await page.press('SAVE')
    expect(sent('fn_authority_day_save').p).toMatchObject({
      authority: 'GOEIC',
      kind: 'SAMPLES',
      days: '20',
      food: '2',
    })
  })

  it('says when there is nothing, and offers an auditor no change', async () => {
    await show(home({ may: false, open: [], exempt: [] }), [])
    await inRow('FIN-1', 'OPEN')
    expect(page.button('NEXT STATUS')).toBeUndefined()
    await page.press('CLOSE')
    await page.press('WAITING (0)')
    expect(page.text()).toContain('Nothing waits for a flow.')
    expect(page.text()).toContain('Nothing to decide.')
    await page.press('NOT NEEDED')
    expect(page.text()).toContain('No goods are on this list.')
    await page.press('HS CODES AND LAST DAYS')
    expect(page.text()).toContain('No HS codes yet.')
    await page.leave()
    await show(home({ cases: [] }), NO)
    expect(page.text()).toContain('No authority has a flow yet.')
    await page.press('HS CODES AND LAST DAYS')
    expect(page.text()).toContain('Not allowed')
  })
})
