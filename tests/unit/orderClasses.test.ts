// @vitest-environment jsdom
// Machinery, tools and samples on purchase orders: the rules, who may decide, and what a line is meant for.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { ClassRules } from '@/features/orders/components/approved/ClassRules'
import { classForm, nameIn, USES, type Classes, type ClassRule } from '@/features/orders/lib/classes'

const RULE: ClassRule = {
  ...{
    id: 'r1',
    kind: 'EQUIPMENT',
    purpose: 'CONTRACT',
    regimes: ['FREE_ZONE', 'TEMP_IMPORT'],
    valid_from: '2026-12-01',
  },
  ...{ valid_to: null, evidence: 'Board decision 12', status: 'DRAFT', counts: false, created_by: 'mona', by: 'Mona' },
  ...{ decided_by_name: null, decided_why: null },
}
const LINE = {
  ...{ id: 'l1', order_no: 'PO-9', line_no: 1, item_code: 'LOOM', description: 'Loom', qty: 4, uom: 'PCS' },
  ...{ kind: 'EQUIPMENT', purpose: null, why: 'NO_USE' },
}
const HOME: Classes = { may: true, may_decide: true, me: 'omar', rules: [RULE], lines: [LINE] }

describe('rules for machinery, tools and samples', () => {
  let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
  let server: ReturnType<typeof fakeDb>
  const flash = vi.fn()
  afterEach(async () => {
    await page.leave()
    vi.clearAllMocks()
  })
  const open = async (home: unknown) => {
    server = fakeDb({ 'rpc.fn_order_classes': home })
    client.db = server.db
    page = await partOf(ClassRules, { flash })
  }
  const sent = (fn: string) => server.last(`rpc.${fn}`, 'call')

  it('a new rule names class, use, regimes, days and its decision', async () => {
    await open({ ...HOME, rules: [], lines: [] })
    expect(page.text()).toContain('stay blocked')
    expect(page.text()).toContain('No purchase order has machinery, tools or samples.')
    await page.press('+ NEW RULE')
    await page.fill('CLASS', 'TOOL')
    await page.fill('INTENDED USE', 'REPAIR')
    await page.fill('FIRST DAY', '2027-01-01')
    await page.fill('LAST DAY', '2027-12-31')
    await page.fill('DECISION THAT THIS RULE STANDS ON', 'Contract 7')
    await page.press('FNL · Permanent Import / Final Release')
    await page.press('FZN · Free Zone')
    await page.press('FNL · Permanent Import / Final Release')
    server.answers['rpc.fn_order_class_save'] = 'r2'
    await page.press('SAVE')
    expect(sent('fn_order_class_save')).toEqual({
      p: {
        ...{ id: '', kind: 'TOOL', purpose: 'REPAIR', regimes: ['FREE_ZONE'], valid_from: '2027-01-01' },
        ...{ valid_to: '2027-12-31', evidence: 'Contract 7' },
      },
    })
    expect(flash).toHaveBeenLastCalledWith('Saved', true)
  })

  it('who wrote a rule cannot approve it; another person can, or refuses it with a reason', async () => {
    await open({ ...HOME, me: 'mona' })
    expect(page.button('APPROVE')).toBeUndefined()
    expect(page.button('EDIT')).toBeDefined()
    await page.leave()
    // the Portal Super Admin approves the own rule too: the database names nobody who may not
    await open({ ...HOME, me: null })
    expect(page.button('APPROVE')).toBeDefined()
    await page.leave()
    await open(HOME)
    await page.press('APPROVE')
    expect(sent('fn_order_class_step')).toEqual({ p: { id: 'r1', action: 'APPROVE', note: '' } })
    await page.press('REFUSE')
    await page.type('Not now', '[aria-label="Reason"]')
    await page.press('REFUSE')
    expect(sent('fn_order_class_step')).toEqual({ p: { id: 'r1', action: 'REFUSE', note: 'Not now' } })
  })

  it('an approved rule is withdrawn, not edited', async () => {
    await open({ ...HOME, rules: [{ ...RULE, status: 'APPROVED', counts: true, decided_by_name: 'Omar' }] })
    expect(page.button('EDIT')).toBeUndefined()
    expect(page.button('WITHDRAW')).toBeDefined()
    expect(page.text()).toContain('Approved')
  })

  it('a line says why it waits, and takes its use; a refusal of the database is told', async () => {
    await open(HOME)
    expect(page.text()).toContain('Nobody has said what the machine, tool or sample is meant for')
    server.answers['rpc.fn_order_line_use'] = {
      error: { message: 'This line is on a shipment. Its use stays as it is.' },
    }
    await page.type('CONTRACT', 'td select')
    expect(sent('fn_order_line_use')).toEqual({ p: { line_id: 'l1', purpose: 'CONTRACT' } })
    expect(flash).toHaveBeenLastCalledWith('This line is on a shipment. Its use stays as it is.', false)
  })

  it('a person who only looks changes nothing', async () => {
    await open({ ...HOME, may: false, may_decide: false, lines: [{ ...LINE, purpose: 'TRIAL', why: null }] })
    expect(page.button('+ NEW RULE')).toBeUndefined()
    expect(page.at.querySelector('select')).toBeNull()
    expect(page.text()).toContain('May go on a shipment')
    expect(nameIn(USES, null)).toBe('—')
    expect(classForm('2026-12-26', RULE)).toMatchObject({ id: 'r1', valid_to: '', regimes: RULE.regimes })
  })
})
