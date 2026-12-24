// @vitest-environment jsdom
// Acting for somebody else, the phases and steps of a template, qualified zones, external organizations and declarations.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ACT_EVENT, type ActAsState } from '@/features/access/components/actAsShared'
import { useActing } from '@/features/access/hooks/useActing'
import type { ActPicker } from '@/features/access/hooks/useActPicker'
import { DeclarationLines } from '@/features/customs/components/declaration/DeclarationLines'
import type { Customs } from '@/features/customs/hooks/useCustoms'
import type { Dec, PickLine } from '@/features/customs/lib/customs'
import { newDeclaration } from '@/features/customs/lib/declaration'
import type { Phase, Template } from '@/features/flows/components/TemplateEditorParts'
import { useStepEdit } from '@/features/flows/hooks/useStepEdit'
import { useTplPhases } from '@/features/flows/hooks/useTplPhases'
import { useTplSaving } from '@/features/flows/hooks/useTplSaving'
import PartnersClient from '@/features/partners/components/PartnersClient'
import { useQiz } from '@/features/qiz/hooks/useQiz'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown, path: '/home' }))
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => backend.path }))

const NO = { error: { message: 'Not allowed' } }
const flash = vi.fn()
let server: ReturnType<typeof fakeDb>
let shown: { leave: () => Promise<unknown> }
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  backend.path = '/home'
  flash.mockClear()
  Object.values(router).forEach(go => go.mockClear())
})
afterEach(async () => {
  await shown.leave()
  vi.restoreAllMocks()
})
const kept = async <T>(opened: Promise<T & typeof shown>) => {
  const s = await opened
  shown = s
  return s
}
const called = (fn: string) => server.last(`rpc.${fn}`, 'call')

const acting = (st: Partial<ActAsState> | null, plat = true) => {
  const picker = { customer: 'c1', type: 'VND', plat, close: vi.fn() }
  const given = st as ActAsState | null
  return kept(screenOf(() => useActing(given, picker as unknown as ActPicker))).then(s => ({ ...s, picker }))
}

it('acting for a customer opens the page for it; a refusal changes nothing', async () => {
  const told = vi.fn()
  window.addEventListener(ACT_EVENT, told)
  const s = await acting(null)
  server.answers['rpc.fn_act_as_manager_start'] = NO
  await s.does(h => h.startManager())
  expect(s.now.is.msg).toBe('Not allowed')
  expect([told.mock.calls.length, s.picker.close.mock.calls.length]).toEqual([0, 0])
  await s.does(h => h.forget())
  expect(s.now.is.msg).toBe('')
  delete server.answers['rpc.fn_act_as_manager_start']
  await s.does(h => h.startManager())
  expect(called('fn_act_as_manager_start')).toEqual({ p_customer: 'c1' })
  expect(told).toHaveBeenCalledTimes(1)
  expect(router.refresh).toHaveBeenCalled()
  await s.does(h => h.stopManager())
  await s.does(h => h.start('v1'))
  expect(called('fn_act_as_start_for')).toEqual({ p_customer: 'c1', p_company: 'v1', p_type: 'VND' })
  await s.does(h => h.stop())
  expect(told).toHaveBeenCalledTimes(4)
  window.removeEventListener(ACT_EVENT, told)
})

it('a page with an organization picker opens on the customer one acts for', async () => {
  const { SCOPED } = await import('@/features/access/components/actAsShared')
  backend.path = SCOPED[0]
  const s = await acting({ manager_customer_id: 'c9' }, false)
  expect(router.replace).toHaveBeenCalledWith(`${SCOPED[0]}?company=c9`)
  await s.does(h => h.startManager())
  expect(router.push).toHaveBeenLastCalledWith(`${SCOPED[0]}?company=c1`)
  await s.does(h => h.start('v1'))
  expect(called('fn_act_as_start')).toEqual({ p_company: 'v1', p_type: 'VND' })
})

const step = (id: string, position: number) => ({ id, name: id, position }) as Phase['steps'][number]
const PHASES = [
  { id: 'p1', name: 'One', position: 0, steps: [step('a', 0), step('b', 1)] },
  { id: 'p2', name: 'Two', position: 1, steps: [step('c', 0)] },
] as Phase[]
const template = () => {
  const tpl = { id: 't1', tenant_id: 'c1' } as Template
  return kept(
    screenOf(() => {
      const saving = useTplSaving()
      const phases = useTplPhases('t1', PHASES, saving)
      return { saving, phases, edit: useStepEdit(tpl, saving, phases) }
    }),
  )
}
const order = (phases: Phase[]) => phases.map(p => `${p.id}:${p.steps.map(s => s.id).join('')}`).join(' ')

it('phases and steps are moved; a refused order shows what the database holds', async () => {
  const s = await template()
  await s.does(h => h.phases.movePhase('p2', -1))
  expect(order(s.now.is.phases.phases)).toBe('p2:c p1:ab')
  await s.does(h => h.phases.movePhaseBefore('p1', 'p2'))
  expect(order(s.now.is.phases.phases)).toBe('p1:ab p2:c')
  const before = server.calls.length
  await s.does(h => h.phases.movePhaseBefore('p1', 'p1'))
  await s.does(h => h.phases.movePhase('p1', -1))
  await s.does(h => h.phases.moveStep('p1', 'b', 1))
  expect(server.calls).toHaveLength(before)
  await s.does(h => h.phases.moveStep('p1', 'b', -1))
  expect(called('fn_reorder_steps')).toEqual({ p_phase: 'p1', p_ids: ['b', 'a'] })
  await s.does(h => h.phases.placeStep('c', 'p1', 'a'))
  expect(order(s.now.is.phases.phases)).toBe('p1:bca p2:')
  server.answers['rpc.fn_reorder_steps'] = NO
  server.answers.phases = PHASES
  await s.does(h => h.phases.moveStep('p1', 'a', -1))
  expect(order(s.now.is.phases.phases)).toBe('p1:ab p2:c')
  expect(s.now.is.saving.msg).toEqual({ text: 'Not allowed', ok: false })
})

it('a step is added, changed and deleted; one that is assigned is not', async () => {
  Object.assign(server.answers, { 'steps.delete': [{ id: 'b' }], 'steps.update': [{ id: 'a' }] })
  server.answers['rpc.fn_template_step_assignments'] = [{ step_id: 'a', departments: '2', form_fields: '1' }]
  const s = await template()
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await s.does(h => h.edit.deleteStep('p1', 'a'))
  expect(s.now.is.saving.msg?.text).toContain('Blocked: this step is assigned to 2 department(s)')
  await s.does(h => h.edit.deleteStep('p1', 'b'))
  expect(server.writes()).toEqual([])
  ask.mockReturnValue(true)
  await s.does(h => h.edit.deleteStep('p1', 'b'))
  expect(order(s.now.is.phases.phases)).toBe('p1:a p2:c')
  await s.does(h => h.edit.startEditStep(h.phases.phases[0].steps[0]))
  await s.does(h => h.edit.setStepDraft(d => ({ ...d, name: ' Pack ', sla_hours: 0 })))
  await s.does(h => h.edit.saveStep('p1', 'a'))
  expect(server.last('steps', 'update')).toMatchObject({ name: 'Pack', sla_hours: null, sender_party: null })
  expect(s.now.is.edit.editingStepId).toBeNull()
  await s.does(h => h.edit.startAddStep('p2'))
  await s.does(h => h.edit.addStep('p2'))
  expect(server.last('steps', 'insert')).toBeUndefined()
  await s.does(h => h.edit.setNewStep(n => ({ ...n, name: 'Ship', sla_hours: '24' })))
  server.answers['steps.insert'] = NO
  await s.does(h => h.edit.addStep('p2'))
  expect(s.now.is.edit.addingStepToPhase).toBe('p2')
  server.answers['steps.insert'] = step('d', 1)
  await s.does(h => h.edit.addStep('p2'))
  expect(server.last('steps', 'insert')).toMatchObject({ phase_id: 'p2', name: 'Ship', position: 1, sla_hours: 24 })
  expect(order(s.now.is.phases.phases)).toBe('p1:a p2:cd')
  expect(s.now.is.edit.addingStepToPhase).toBeNull()
})

it('qualified zones: the entries are those of the period shown, and a refused change keeps its window', async () => {
  server.answers['rpc.fn_qiz_home'] = NO
  const s = await kept(screenOf(() => useQiz(flash)))
  expect(s.now.is.why).toBe('Not allowed')
  server.answers['rpc.fn_qiz_home'] = { periods: [{ id: 'p1' }] }
  await s.does(h => h.load())
  server.answers['rpc.fn_qiz_entries'] = NO
  await s.does(h => h.show('p1'))
  expect([s.now.is.at, s.now.is.entries, s.now.is.entriesWhy]).toEqual([{ id: 'p1' }, null, 'Not allowed'])
  server.answers['rpc.fn_qiz_entries'] = [{ id: 'e1' }]
  type Q = ReturnType<typeof useQiz>
  const form = <T>(x: object) => x as T
  await s.does(h => h.entry.open(form({ id: 'e1' })))
  server.answers['rpc.fn_qiz_entry_save'] = NO
  await s.does(h => h.saveEntry(form({ id: 'e1' })))
  expect(s.now.is.entry.row).toEqual({ id: 'e1' })
  await s.does(h => h.removeEntry('e1'))
  expect(s.now.is.entry.row).toBeNull()
  expect(s.now.is.entries).toEqual([{ id: 'e1' }])
  const changes: [string, (h: Q) => unknown][] = [
    ['fn_qiz_facility_save', h => h.saveFacility(form({}))],
    ['fn_qiz_rule_save', h => h.saveRule(form({}))],
    ['fn_qiz_period_save', h => h.savePeriod(form({}))],
    ['fn_qiz_period_close', h => h.closePeriod('p1', 'done')],
    ['fn_qiz_period_reopen', h => h.reopenPeriod('p1', 'wrong')],
  ]
  for (const [fn, change] of changes) {
    await s.does(change)
    expect(called(fn), fn).toBeDefined()
  }
  expect(flash).toHaveBeenLastCalledWith('Opened again')
})

const partners = (more = {}) =>
  kept(
    partOf(PartnersClient, {
      ...{ companyName: 'Nile', tenantId: 'c1', isPlatformAdmin: true, canEdit: true, initialQ: 'del', ...more },
    }),
  )
const row = (id: string, name: string) => ({ id, name, roles: [], country: 'EG', status: 'active', pending: false })

it('external organizations are listed page by page, and a list that cannot be read is asked again', async () => {
  server.answers['rpc.fn_pv2_list'] = NO
  const page = await partners()
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Not allowed')
  server.answers['rpc.fn_pv2_list'] = { rows: [row('o1', 'Delta Steel')], next: 'o1' }
  await page.press('Try again')
  expect(page.text()).toContain('Delta Steel')
  server.answers['rpc.fn_pv2_list'] = { rows: [row('o2', 'Delmar')], next: null }
  await page.press('Load more')
  expect(page.text()).toContain('Delta Steel')
  expect(page.text()).toContain('Delmar')
  expect(page.button('Load more')).toBeUndefined()
  await page.leave()
  server.answers['rpc.fn_pv2_list'] = { rows: [], next: null }
  const none = await partners({ canEdit: false, isPlatformAdmin: false })
  expect(none.text()).toContain('No external organizations match')
  expect(none.button('Request external organization')).toBeDefined()
})

const LINE = {
  ...{ id: 'l1', invoice_id: 'i1', invoice_no: 'INV-1', line_no: 1, direction: 'PURCHASE', quantity: 5, uom: 'KGM' },
  ...{ value: 50, hs_code: '110100', description: 'Flour', declared_qty: 0, declared_value: 0, currency: 'USD' },
}
const lines = async (pick: object[] = [LINE]) => {
  let dec: Dec = newDeclaration('ICD')
  const invoices = [
    { id: 'i1', invoice_no: 'INV-1', direction: 'PURCHASE', invoice_date: '2026-12-01', currency: 'USD', value: 50 },
    { id: 'i2', invoice_no: 'INV-2', direction: 'PURCHASE', invoice_date: '2026-12-02', currency: 'USD', value: 0 },
  ]
  const m = {
    home: { invoice_lines: pick as PickLine[], invoices },
    hs: { find: vi.fn() },
    flash,
  } as unknown as Customs
  const change = (to: (d: Dec) => Dec) => {
    dec = to(dec)
  }
  const page = await kept(partOf(DeclarationLines, { m, dec, change }))
  return { page, m, dec: () => dec, redraw: () => page.show({ m, dec, change }) }
}

it('the lines of a declaration come from an invoice, or are typed and linked to one', async () => {
  const s = await lines()
  await s.page.type('i2', 'select')
  expect(flash).toHaveBeenCalledWith('This invoice has no lines', false)
  const first = s.dec().lines.length
  await s.page.type('i1', 'select')
  await s.redraw()
  const added = s.dec().lines.find(l => l.invoice_links?.length)
  expect(added).toMatchObject({ hs_code: '110100' })
  expect(s.dec().lines.length).toBeGreaterThanOrEqual(first)
  await s.page.press('+ ADD LINE')
  await s.redraw()
  const count = s.dec().lines.length
  await s.page.press('+ LINK')
  expect(s.page.text()).toContain('No invoice lines linked yet.')
  await s.page.type('01-01 2100', 'tbody tr:first-child input')
  expect(s.dec().lines[0].hs_code).toBe('01012100')
  expect(s.m.hs.find).toHaveBeenCalledWith('01-01 2100')
  await s.page.type('eg1', 'tbody input[placeholder=CN]')
  await s.page.type('kgm', 'tbody input[placeholder=KGM]')
  expect(s.dec().lines[0]).toMatchObject({ origin_country: 'EG', uom: 'KGM' })
  await s.redraw()
  await s.page.press('✕')
  expect(s.dec().lines).toHaveLength(count - 1)
  await act(async () => {})
})
