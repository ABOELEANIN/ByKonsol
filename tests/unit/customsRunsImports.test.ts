// @vitest-environment jsdom
// The customs screen, the workflow run of a shipment, matching the columns of a report, and organizations made customers.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GuidedUpgrade } from '@/features/company/components/GuidedUpgrade'
import { OrgTypeEditor, OrgTypeField } from '@/features/company/components/OrgTypes'
import { useMakePortal } from '@/features/company/components/useMakePortal'
import CustomsClient from '@/features/customs/components/CustomsClient'
import { useCustoms } from '@/features/customs/hooks/useCustoms'
import type { Dec, Inv } from '@/features/customs/lib/customs'
import { useImportMapping } from '@/features/orders/hooks/useImportMapping'
import { useRun } from '@/features/shipments/hooks/useRun'
import RecoveryEmailPanel from '@/features/signup/components/RecoveryEmailPanel'
import { useTables } from '@/shared/ui/table/useTables'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

const NO = { error: { message: 'Not allowed' } }
const flash = vi.fn()
let server: ReturnType<typeof fakeDb>
let shown: { leave: () => Promise<unknown> }
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  flash.mockClear()
})
afterEach(async () => {
  await shown.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
const kept = async <T>(opened: Promise<T & typeof shown>) => {
  const s = await opened
  shown = s
  return s
}
const called = (fn: string) => server.last(`rpc.${fn}`, 'call') as Record<string, unknown> | undefined
const later = (ms: number) => new Promise(done => setTimeout(done, ms))

const HOME = { on: true, declarations: [], invoices: [], shipments: [{ id: 's1', reference: 'SH-1' }] }

it('customs that cannot be read says why, and is read again', async () => {
  server.answers['rpc.fn_cst_home'] = NO
  const page = await kept(partOf(CustomsClient, { companyName: 'Nile' }))
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_cst_home'] = { ...HOME, on: false }
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('Customs is switched off for this organization')
})

it('a declaration and an invoice need a line before they are saved', async () => {
  server.answers['rpc.fn_cst_home'] = HOME
  const s = await kept(screenOf(() => useCustoms(flash)))
  expect(s.now.is.shipOpts).toEqual([{ value: 's1', label: 'SH-1' }])
  await s.does(h => h.saveDeclaration())
  await s.does(h => h.startDeclaration('ICD'))
  await s.does(h => h.declaration.setRecord({ ...h.declaration.record, lines: [] } as unknown as Dec))
  await s.does(h => h.saveDeclaration())
  expect(flash.mock.calls).toEqual([['Add at least one line', false]])
  await s.does(h => h.startInvoice())
  await s.does(h => h.invoice.setRecord({ ...h.invoice.record, lines: [] } as unknown as Inv))
  await s.does(h => h.saveInvoice())
  expect(flash).toHaveBeenCalledTimes(2)
  const rpcs = server.calls.map(c => c.on).filter(on => /save/.test(on))
  expect(rpcs).toEqual([])
})

const run = () => kept(screenOf(() => useRun('s1', flash)))

it('the run of a shipment is read with the names of its steps and people', async () => {
  Object.assign(server.answers, {
    shipments: { flow_status: 'RUNNING', template_id: 't1', flow_version: 2 },
    workflow_nodes: [{ id: 'n1', kind: 'STEP', step_id: 'st1' }],
    workflow_events: [{ id: 1, actor: 'u1' }],
    steps: [{ id: 'st1', name: 'Book' }],
    users: [{ id: 'u1', full_name: 'Mona' }],
  })
  const s = await run()
  expect(s.now.is.view).toMatchObject({ names: { st1: 'Book' }, people: { u1: 'Mona' }, flow: [] })
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await s.does(h => h.act('fn_flow_cancel' as Parameters<typeof h.act>[0], {}, 'Stopped', 'Stop it?'))
  expect(called('fn_flow_cancel')).toBeUndefined()
  ask.mockReturnValue(true)
  await s.does(h => h.act('fn_flow_cancel' as Parameters<typeof h.act>[0], { p_x: 1 }, 'Stopped', 'Stop it?'))
  expect(called('fn_flow_cancel')).toEqual({ p_ship: 's1', p_x: 1 })
  expect(flash).toHaveBeenLastCalledWith('Stopped')
  server.answers['rpc.fn_flow_cancel'] = NO
  await s.does(h => h.act('fn_flow_cancel' as Parameters<typeof h.act>[0], {}, 'Stopped'))
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
})

it('a run that cannot be read is not a shipment without a run', async () => {
  server.answers.shipments = NO
  const s = await run()
  expect([s.now.is.view, s.now.is.failed]).toEqual([undefined, 'Not allowed'])
  server.answers.shipments = { flow_status: 'DONE' }
  server.answers.workflow_events = NO
  await s.does(h => h.load())
  expect([s.now.is.view, s.now.is.failed]).toEqual([undefined, 'Not allowed'])
  server.answers.shipments = { flow_status: null }
  await s.does(h => h.load())
  expect([s.now.is.view, s.now.is.failed]).toEqual([null, ''])
})

const ROWS = [
  ['Order No', 'Item Code', 'Quantity', 'UOM'],
  ['PO-1', 'A1', '5', 'Each'],
  ['PO-2', 'A2', '6', 'Box'],
]
const UOMS = ['PCE', 'KGM']
const mapping = () => {
  const given = { open: true, rows: ROWS, fileName: 'orders_2026.xlsx', kind: 'PO' as const, company: 'c1' }
  return kept(screenOf(() => useImportMapping({ ...given, uomCodes: UOMS, flash })))
}

it('the columns are matched from their titles, changed by hand, and kept for this layout', async () => {
  const s = await mapping()
  expect(s.now.is.map.headerRow).toBe(true)
  expect(s.now.is.ncols).toBe(4)
  expect(s.now.is.body).toHaveLength(2)
  expect(s.now.is.title(1)).toBe('Item Code')
  expect(s.now.is.sample(1)).toEqual(['A1', 'A2'])
  await s.does(h => h.setField('uom', '3'))
  expect(Object.keys(s.now.is.map.uom)).toEqual(['EACH', 'BOX'])
  await s.does(h => h.setFixed('currency', 'USD'))
  expect(s.now.is.map.fields.currency).toEqual({ fixed: 'USD' })
  await s.does(h => h.setProfile({ name: ' Oracle ' }))
  server.answers['order_import_profiles.upsert'] = { id: 'p1' }
  await s.does(h => h.save())
  expect(server.last('order_import_profiles', 'upsert')).toMatchObject({ tenant_id: 'c1', name: 'Oracle' })
  expect(s.now.is.profile).toEqual({ id: 'p1', name: 'Oracle' })
  server.answers['order_import_profiles.upsert'] = NO
  await s.does(h => h.save())
  expect(flash).toHaveBeenLastCalledWith('The mapping was not saved: Not allowed', false)
})

it('a saved matching is used again; when it cannot be read the person hears it', async () => {
  const saved = { fields: { quantity: { col: 2 } }, uom: {}, skipNoItemCode: false, headerRow: true }
  server.answers.order_import_profiles = { id: 'p1', name: 'Oracle', mapping: saved }
  const s = await mapping()
  expect(s.now.is.map).toMatchObject({ fields: saved.fields, skipNoItemCode: false })
  expect(s.now.is.profile).toEqual({ id: 'p1', name: 'Oracle' })
  await s.leave()
  server.answers.order_import_profiles = NO
  const again = await mapping()
  expect(flash).toHaveBeenCalledWith('Not allowed', false)
  expect(again.now.is.profile).toEqual({ name: 'orders' })
})

it('an external organization is searched, picked and made a customer', async () => {
  const onChanged = vi.fn()
  const Screen = () => {
    const m = useMakePortal({ flash, onChanged })
    screen.is = m
    return GuidedUpgrade({ m, viewerId: 'me', viewerRole: 'super_admin' })
  }
  const screen = {} as { is: ReturnType<typeof useMakePortal> }
  const page = await kept(partOf(Screen, {}))
  await act(async () => screen.is.start())
  const find = async (words: string) => {
    await page.type(words)
    await act(() => later(280) as Promise<void>)
  }
  server.answers['rpc.fn_portal_company_candidates'] = NO
  await find('nile')
  expect(page.text()).toContain('Not allowed')
  expect(page.text()).not.toContain('No external organization matches')
  server.answers['rpc.fn_portal_company_candidates'] = [
    { id: 'o1', name: 'Nile Foods', tax_id: '123', country: 'EG', temporary: false, listed_by: 1 },
  ]
  server.answers['rpc.fn_upgrade_plan'] = { temporary: false, listed_by: ['Delta'], request: null, connections: [] }
  await page.press('TRY AGAIN')
  await act(() => later(280) as Promise<void>)
  await act(async () => page.at.querySelector<HTMLButtonElement>('button[aria-pressed]')?.click())
  expect(page.text()).toContain('Nile Foods keeps its ID')
  expect(page.text()).toContain('Delta')
  server.answers['rpc.fn_make_portal_company'] = NO
  await page.press('MAKE PORTAL CUSTOMER')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  server.answers['rpc.fn_make_portal_company'] = { name: 'Nile Foods', departments: 3, connection_requests: 0 }
  await page.press('MAKE PORTAL CUSTOMER')
  expect(called('fn_make_portal_company')).toEqual({ p_company: 'o1', p_type: 'customer' })
  expect(onChanged).toHaveBeenCalledWith('o1')
  expect(screen.is.step).toBe(2)
})

it('the type of an organization is saved at once and goes back when it is refused', async () => {
  server.answers['rpc.fn_org_types'] = [
    { code: 'MFG', name: 'Manufacturer' },
    { code: 'LSP', name: 'Forwarder' },
  ]
  server.answers['rpc.fn_org_type_of'] = [{ org_type: 'MFG' }]
  const page = await kept(partOf(OrgTypeEditor, { companyId: 'o1', flash }))
  const box = () => page.at.querySelector('select')?.value
  expect(box()).toBe('MFG')
  await page.type('LSP', 'select')
  expect(called('fn_org_type_set')).toEqual({ p_company: 'o1', p_type: 'LSP' })
  expect(box()).toBe('LSP')
  server.answers['rpc.fn_org_type_set'] = NO
  await page.type('MFG', 'select')
  expect(box()).toBe('LSP')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  await page.leave()
  const fixed = await kept(partOf(OrgTypeField, { value: 'LSP', edit: false, onChange: vi.fn() }))
  expect(fixed.at.querySelector('input')?.value).toBe('Forwarder')
})

it('the recovery e-mail is confirmed with the code that was sent to it', async () => {
  server.answers['rpc.fn_recovery_mine'] = null
  let reply: { status?: number; body: object } = { status: 400, body: { ok: false, code: 'mail_off' } }
  const asked = vi.fn(async (_: string, init: { body: string }) => {
    void init
    return Response.json(reply.body, { status: reply.status ?? 200 })
  })
  vi.stubGlobal('fetch', asked)
  const page = await kept(partOf(RecoveryEmailPanel, {}))
  await page.type('mona@x.com', 'input[type=email]')
  await page.type('old one', 'input[type=password]')
  await page.press('SEND CODE')
  expect(page.text()).toContain('MyLogistics cannot send emails yet')
  reply = { body: { ok: true } }
  await page.press('SEND CODE')
  expect(page.text()).toContain('mona@x.com')
  await page.type('12a3 456', 'input[aria-label=Code]')
  reply = { status: 400, body: { ok: false } }
  await page.press('CONFIRM')
  expect(page.text()).toContain('Something went wrong. Please try again')
  reply = { body: { ok: true } }
  await page.press('CONFIRM')
  expect(JSON.parse(asked.mock.lastCall![1].body)).toMatchObject({ code: '123 456' })
  expect(page.text()).toContain('Your recovery e-mail is confirmed')
  expect(page.at.querySelector<HTMLInputElement>('input[type=email]')?.value).toBe('')
})

it('every table of the page gets its own key, also one that comes later; one without a plain header does not', async () => {
  const main = document.body.appendChild(document.createElement('div'))
  main.className = 'byk-main'
  const table = (...heads: string[]) => {
    const t = document.createElement('table')
    t.innerHTML = `<thead><tr>${heads.join('')}</tr></thead>`
    main.append(t)
    return t
  }
  const a = table('<th>CODE</th>', '<th>NAME</th>')
  const b = table('<th>CODE</th>', '<th>NAME</th>')
  const joined = table('<th colspan="2">BOTH</th>', '<th>X</th>')
  const [prefOf, update] = [() => undefined, vi.fn()]
  const s = await kept(screenOf(() => useTables('/items', { prefOf, update })))
  expect(s.now.is.map(m => m.labels)).toEqual([
    ['CODE', 'NAME'],
    ['CODE', 'NAME'],
  ])
  expect(a.getAttribute('data-tk')).not.toBe(b.getAttribute('data-tk'))
  expect(joined.hasAttribute('data-tk')).toBe(false)
  await s.does(async () => {
    table('<th>QTY</th>', '<th>PRICE</th>')
    await later(150)
  })
  expect(s.now.is).toHaveLength(3)
  main.remove()
})
