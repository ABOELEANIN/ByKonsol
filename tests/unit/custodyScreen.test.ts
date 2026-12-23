// @vitest-environment jsdom
// Customs custody and the certificate of origin: what the two screens ask, and what they show after an answer.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const { flash, client } = vi.hoisted(() => ({ flash: vi.fn(), client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/shared/ui/kit', async original => ({
  ...(await original<object>()),
  useToast: () => ({ flash, node: null }),
}))
import { useCustody } from '@/features/customs/hooks/useCustody'
import { useOrigin } from '@/features/customs/hooks/useOrigin'

const NO = { error: { message: 'Not allowed' } }
const said = () => flash.mock.lastCall
beforeEach(() => void vi.clearAllMocks())

describe('custody', () => {
  const HOME = {
    can_edit: true,
    sites: [
      { site_code: 'A', customs_regime: 'DOMESTIC' },
      { site_code: 'B', customs_regime: 'FREEZONE' },
    ],
    custody: [
      { item_code: 'YARN', lot_no: 'L1', balance_qty: 5 },
      { item_code: 'YARN', lot_no: 'L2', balance_qty: 0 },
    ],
    loss_rules: [{ scheme_code: 'EG-TAD', subject: 'WASTE', pct: 3 }],
  }
  async function custody(answers: Record<string, unknown> = {}) {
    const fake = fakeDb({ 'rpc.fn_cmp_home': HOME, ...answers })
    const all = fake.answers
    client.db = fake.db
    const asked = (name: string) => fake.calls.filter(c => c.on === `rpc.${name}`)
    return { ...(await screenOf(() => useCustody({ companyName: 'Nile' }))), asked, all }
  }

  it('shows lots with a balance, the sites under customs control and the loss rule of a scheme', async () => {
    const { now, does } = await custody()
    expect(now.is.custody.map(l => l.lot_no)).toEqual(['L1'])
    await does(h => h.setOpenOnly(false))
    expect(now.is.custody).toHaveLength(2)
    await does(h => h.setQ('l2'))
    expect(now.is.custody.map(l => l.lot_no)).toEqual(['L2'])
    expect(now.is.custodySites.map(s => s.site_code)).toEqual(['B'])
    expect(now.is.rule('EG-TAD', 'WASTE')).toMatchObject({ pct: 3 })
    expect(now.is.canEdit).toBe(true)
  })

  it('says why it cannot be read, and reads again', async () => {
    const { now, does, all } = await custody({ 'rpc.fn_cmp_home': NO })
    expect(now.is.failed).toBe('Not allowed')
    all['rpc.fn_cmp_home'] = HOME
    await does(h => h.load())
    expect(now.is.failed).toBe('')
    expect(now.is.home).not.toBeNull()
  })

  it('asks for the import declarations when their tab opens, and again after a change', async () => {
    const { now, does, asked, all } = await custody({ 'rpc.fn_cmp_icd_home': NO })
    expect(asked('fn_cmp_icd_home')).toHaveLength(0)
    await does(h => h.setTab('ICD'))
    expect(now.is.icdFailed).toBe('Not allowed')
    all['rpc.fn_cmp_icd_home'] = { rows: [] }
    await does(h => h.loadIcd())
    expect(now.is.icdFailed).toBe('')
    all['rpc.fn_cmp_site_save'] = { ...HOME, can_edit: false }
    expect(await does(h => h.call('fn_cmp_site_save' as never, {}, 'Site saved'))).toBe(true)
    expect(said()).toEqual(['Site saved'])
    expect(now.is.canEdit).toBe(false) // the answer of the change is shown
    expect(asked('fn_cmp_icd_home')).toHaveLength(3)
    all['rpc.fn_cmp_site_save'] = NO
    expect(await does(h => h.call('fn_cmp_site_save' as never, {}, 'Site saved'))).toBe(false)
    expect(said()).toEqual(['Not allowed', false])
    expect(now.is.busy).toBe(false)
  })

  it('receives a declaration at a site only', async () => {
    const { does, asked, all } = await custody({ 'rpc.fn_cmp_icd_receive': NO })
    expect(await does(h => h.receiveIcd({ declaration_id: 'd1' }))).toBe(false)
    expect(said()).toEqual(['Pick the site', false])
    const row = { declaration_id: 'd1', site_code: 'B', partner_uid: '' }
    expect(await does(h => h.receiveIcd(row))).toBe(false)
    expect(said()).toEqual(['Not allowed', false])
    all['rpc.fn_cmp_icd_receive'] = { rows: [] }
    expect(await does(h => h.receiveIcd(row))).toBe(true)
    expect(asked('fn_cmp_icd_receive').at(-1)?.value).toMatchObject({ p_site_code: 'B', p_partner_uid: null })
    expect(asked('fn_cmp_home')).toHaveLength(2)
  })

  it('opens an export, and reverses it only after a yes', async () => {
    const { now, does, asked, all } = await custody({ 'rpc.fn_cmp_consumption_get': { consumption_id: 7 } })
    await does(h => h.openView(7))
    expect(now.is.view).toMatchObject({ consumption_id: 7 })
    const sure = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await does(h => h.reverse(7))
    expect(asked('fn_export_consumption_reverse')).toHaveLength(0)
    sure.mockReturnValue(true)
    all['rpc.fn_export_consumption_reverse'] = NO
    await does(h => h.reverse(7))
    expect(said()).toEqual(['Not allowed', false])
    expect(now.is.view).not.toBeNull()
    all['rpc.fn_export_consumption_reverse'] = true
    await does(h => h.reverse(7))
    expect(said()).toEqual(['REVERSED'])
    expect(now.is.view).toBeNull()
    expect(asked('fn_cmp_home')).toHaveLength(2)
    all['rpc.fn_cmp_consumption_get'] = NO
    await does(h => h.openView(8))
    expect(now.is.view).toBeNull()
    expect(said()).toEqual(['Not allowed', false])
  })

  it('writes custody off for an export of a real quantity', async () => {
    const { now, does, asked, all } = await custody({ 'rpc.fn_export_consumption_build': { lots: [] } })
    await does(h => h.exp.build(false))
    expect(said()).toEqual(['Pick the exported goods and a quantity', false])
    await does(h => h.exp.change(x => ({ ...x, item_code: 'SHIRT', qty: '10', pick: 'yarn=l1' })))
    await does(h => h.exp.build(false))
    expect(asked('fn_export_consumption_build')[0].value).toMatchObject({ p_qty: 10, p_lot_first: { YARN: ['L1'] } })
    expect(now.is.exp.res).toEqual({ lots: [] })
    await does(h => h.exp.build(true))
    expect(said()).toEqual(['Saved. Custody written off.'])
    all['rpc.fn_export_consumption_build'] = NO
    await does(h => h.exp.change(x => ({ ...x, qty: '11' })))
    expect(now.is.exp.res).toBeNull()
    await does(h => h.exp.build(true))
    expect(said()).toEqual(['Not allowed', false])
    expect(now.is.exp.res).toBeNull()
  })
})

describe('certificate of origin', () => {
  async function origin(answers: Record<string, unknown> = {}) {
    const {
      db,
      calls,
      answers: all,
    } = fakeDb({
      'rpc.fn_cmp_origin_meta': { schemes: [{ scheme_code: 'COMESA', name_en: 'Comesa' }] },
      ...answers,
    })
    return { ...(await screenOf(() => useOrigin(db as object as Db, flash))), calls, all }
  }

  it('checks goods, and forgets the answer when the form changes', async () => {
    const { now, does, calls } = await origin({ 'rpc.fn_cmp_origin_item_check': { ok: true } })
    expect(now.is.agreements).toEqual([{ value: 'COMESA', label: 'COMESA · Comesa' }])
    await does(h => h.item.check())
    expect(said()).toEqual(['Pick the exported goods and a quantity', false])
    await does(h => h.item.change({ item_code: 'SHIRT', ex_works: '12.5' }))
    await does(h => h.item.check())
    expect(calls.at(-1)?.value).toMatchObject({ p_item: 'SHIRT', p_qty: 1, p_ex_works: 12.5, p_scheme: null })
    expect(now.is.item.res).toEqual({ ok: true })
    await does(h => h.item.change({ qty: '2' }))
    expect(now.is.item.res).toBeNull()
  })

  it('checks an export, keeps the result with a reference, and tells a refusal', async () => {
    const { now, does, calls, all } = await origin({ 'rpc.fn_cmp_origin_check': { ok: false } })
    await does(h => h.exported.check(false))
    expect(said()).toEqual(['Pick an export and an agreement', false])
    await does(h => h.exported.change({ consumption_id: '7', scheme_code: 'COMESA' }))
    await does(h => h.exported.setReference('COO-1'))
    await does(h => h.exported.check(true))
    expect(calls.at(-2)?.value).toMatchObject({ p_consumption_id: 7, p_save: true, p_reference: 'COO-1' })
    expect(said()).toEqual(['Saved'])
    flash.mockClear()
    all['rpc.fn_cmp_origin_check'] = NO
    await does(h => h.exported.check(true))
    expect(flash.mock.calls).toEqual([['Not allowed', false]])
    expect(now.is.busy).toBe(false)
  })

  it('says why the agreements cannot be read', async () => {
    const { now } = await origin({ 'rpc.fn_cmp_origin_meta': NO })
    expect(now.is.failed).toBe('Not allowed')
    expect(now.is.agreements).toEqual([])
  })
})
