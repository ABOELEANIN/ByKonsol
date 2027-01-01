// @vitest-environment jsdom
// The director's new record for several organizations, an external organization's own data at its customers, and the
// switches for documents and mail.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { FeatureGate, featureAllows } from '@/features/company/components/Features'
import { CommunicationSettings, DocumentSettings } from '@/features/company/components/FeatureSettings'
import { NewOrder, NewShared } from '@/features/director/components/DirectorForms'
import type { Co } from '@/features/director/components/directorShared'
import PartnerDataClient from '@/features/partners/components/PartnerDataClient'
import { fakeDb, type Call } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/x', useSearchParams: () => null }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  vi.stubGlobal('confirm', () => true)
})
const refused = { error: { message: 'Not allowed' } }
const cos = [
  { id: 'o1', name: 'Delta' },
  { id: 'o2', name: 'Omega' },
] as Co[]
/** Types into the box with this label. */
const fill = (
  part: { at: HTMLElement; type: (value: string, what: string) => Promise<void> },
  label: string,
  value: string,
) => {
  const boxes = [...part.at.querySelectorAll<HTMLElement>('label')]
  const at = boxes.find(l => l.firstElementChild?.textContent === label)
  at?.querySelector('input,select')?.setAttribute('data-at', label)
  return part.type(value, `[data-at="${label}"]`)
}
const saveButton = (part: { button: (name: string) => HTMLButtonElement | undefined }) => part.button('SAVE')!

it('a new good for several organizations: saving again reaches only the ones that refused it', async () => {
  const onDone = vi.fn()
  const part = await partOf(NewShared, { kind: 'GOODS & SERVICES', cos, start: '', onDone })
  expect(saveButton(part).disabled).toBe(true)
  await fill(part, 'GOODS/SERVICE CODE', 'A-1')
  await fill(part, 'DESCRIPTION', 'Lamp')
  await fill(part, 'TYPE', 'FINISHED')
  server.answers['rpc.fn_director_item_add'] = refused
  await part.press('SAVE')
  expect(part.text()).toContain('Not allowed')
  expect(onDone).not.toHaveBeenCalled()
  server.answers['rpc.fn_director_item_add'] = [
    { company: 'o1', ok: true, code: 'A-1' },
    { company: 'o2', ok: false, error: 'Unknown unit' },
  ]
  await part.press('SAVE')
  expect(server.last('rpc.fn_director_item_add', 'call')).toMatchObject({
    ...{ p_companies: ['o1', 'o2'], p_item: { item_code: 'A-1', type_code: 'FINISHED', base_uom: 'PCS' } },
  })
  expect(part.text()).toContain('✓ Delta · A-1')
  expect(part.text()).toContain('✕ Omega: Unknown unit')
  await part.press('SAVE')
  expect(server.last('rpc.fn_director_item_add', 'call')).toMatchObject({ p_companies: ['o2'] })
  server.answers['rpc.fn_director_item_add'] = [{ company: 'o2', ok: true }]
  await part.press('SAVE')
  expect(saveButton(part).disabled).toBe(true) // every organization has it
  expect(part.text()).toContain('Tick at least one organization.')
  await part.leave()
})

it('a new external organization needs a type, a country and an answer about the tax number', async () => {
  const part = await partOf(NewShared, { kind: 'EXTERNAL ORGANIZATIONS', cos, start: 'o1', onDone: vi.fn() })
  await fill(part, 'NAME', 'Mill')
  await fill(part, 'COUNTRY', 'd')
  await fill(part, 'TAX NUMBER', '55501')
  expect(saveButton(part).disabled).toBe(true)
  await fill(part, 'COUNTRY', 'de')
  await part.press('VENDOR')
  expect(saveButton(part).disabled).toBe(true)
  await part.press('CARRIER')
  await part.press('SAVE')
  expect(server.last('rpc.fn_director_partner_add', 'call')).toEqual({
    p_companies: ['o1'],
    p: { name: 'Mill', country: 'DE', tax: '55501', alias: undefined, roles: ['CRR'] },
  })
  await part.leave()
})

it('a new location, and a new order that opens the organization it belongs to', async () => {
  const part = await partOf(NewShared, { kind: 'LOCATIONS & SITES', cos, start: 'o2', onDone: vi.fn() })
  await fill(part, 'LOCATION CODE', 'yard')
  await fill(part, 'NAME', 'The yard')
  await fill(part, 'COUNTRY', 'ae')
  await part.press('SAVE')
  expect(server.last('rpc.fn_director_location_add', 'call')).toMatchObject({
    ...{ p_companies: ['o2'], p: { LOC_CODE: 'YARD', LOC_NAME: 'The yard', CNT_CODE: 'AE' } },
  })
  await part.leave()
  const go = vi.fn()
  for (const sales of [true, false]) {
    const order = await partOf(NewOrder, { cos, start: '', sales, busy: false, go })
    expect(order.button('OPEN ITS ORDERS')?.disabled).toBe(true)
    await order.type('o1')
    await order.press('OPEN ITS ORDERS')
    await order.leave()
  }
  expect(go.mock.calls).toEqual([
    ['o1', '/orders/sales'],
    ['o1', '/orders/purchase'],
  ])
})

const col = (n: string, t = 'text') => ({ n, t })
const tables = [
  {
    code: 'PRB',
    cols: [col('BRN_CODE'), col('BRN_NAME'), col('LOC_CODE'), col('UNL_CODE'), col('CNT_CODE'), col('ACTIVE', 'yesno')],
  },
  { code: 'PDP', cols: [col('BRN_CODE'), col('PDP_NAME')] },
  { code: 'PUS', cols: [col('BRN_CODE'), col('PDP_CODE'), col('FULL_NAME'), col('SIGNS', 'yesno')] },
]
const kept: Record<string, unknown[]> = {
  PRB: ['B1', 'B2'].map(key => ({ row_key: key, data: { BRN_CODE: key, BRN_NAME: `Branch ${key}` } })),
  PDP: [{ row_key: 'D1', data: { PDP_CODE: 'D1', PDP_NAME: 'Sales', BRN_CODE: 'B1' } }],
  PUS: [{ row_key: 'U1', data: { PUS_CODE: 'U1', FULL_NAME: 'Mona', BRN_CODE: 'B1', PDP_CODE: 'D1' } }],
}
const rowsAnswer = (call: Call) => kept[(call.value as { p_code: string }).p_code]
const customer = { tenant_id: 'c1', customer: 'Omega', prt_code: 'V1', prt_name: 'Delta', cnt_code: 'EG' }
const openRow = (at: HTMLElement) => act(async () => at.querySelector<HTMLElement>('tbody tr')!.click())
const choices = (at: HTMLElement, nth: number) =>
  [...at.querySelectorAll('[role=dialog] select')[nth].querySelectorAll('option')].map(o => o.value)

it('own people at a customer: another branch takes the department of the first one away', async () => {
  Object.assign(server.answers, { 'rpc.fn_partner_my_customers': [customer], 'rpc.fn_partner_tables': tables })
  server.answers['rpc.fn_partner_rows'] = rowsAnswer
  const part = await partOf(PartnerDataClient, { companyName: 'Delta' })
  await part.unfold()
  expect(part.text()).toContain('You are Delta · external organization code V1')
  await part.press('USERS (1)')
  await openRow(part.at)
  expect(choices(part.at, 1)).toEqual(['', 'D1'])
  await part.type('B2', '[role=dialog] select')
  expect(choices(part.at, 1)).toEqual([''])
  await part.press('SAVE')
  expect(server.last('rpc.fn_partner_save_row', 'call')).toEqual({
    ...{ p_tenant: 'c1', p_code: 'PUS', p_key: 'U1' },
    p_data: { PUS_CODE: 'U1', FULL_NAME: 'Mona', BRN_CODE: 'B2', BRN_NAME: 'Branch B2' },
  })
  await part.leave()
})

it('own branches at a customer: added, refused, deleted', async () => {
  Object.assign(server.answers, { 'rpc.fn_partner_my_customers': [customer], 'rpc.fn_partner_tables': tables })
  server.answers['rpc.fn_partner_rows'] = rowsAnswer
  const part = await partOf(PartnerDataClient, { companyName: 'Delta' })
  await part.unfold()
  await part.press('+ ADD BRANCH')
  await part.press('SAVE')
  expect(part.text()).toContain('Type the branch name')
  await part.type('Suez', '[role=dialog] input')
  // a branch needs a UN/LOCODE; the locations of the customer are not for outsiders
  await part.press('SAVE')
  expect(part.text()).toContain('Choose a UN/LOCODE or a location for this site')
  expect(part.button('+ NEW LOCATION')).toBeUndefined()
  server.answers['rpc.fn_place_search'] = [
    { place: 'LOC:x:GATE', code: 'GATE', name: 'Gate', country: 'EG' },
    { place: 'UNL:EGSUZ', code: 'EGSUZ', name: 'Suez', country: 'EG' },
  ]
  await part.type('suez', '[placeholder^="UN/LOCODE"]')
  await act(() => new Promise(done => setTimeout(done, 300)))
  const found = [...part.at.querySelectorAll<HTMLElement>('[role=option]')]
  expect(found).toHaveLength(1)
  await act(async () => found[0].click())
  server.answers['rpc.fn_partner_save_row'] = refused
  await part.press('SAVE')
  expect(server.last('rpc.fn_partner_save_row', 'call')).toMatchObject({ p_data: { UNL_CODE: 'EGSUZ' } })
  expect(part.at.querySelector<HTMLInputElement>('[role=dialog] input')?.value).toBe('Suez')
  server.answers['rpc.fn_partner_save_row'] = 'B3'
  await part.press('SAVE')
  expect(part.text()).toContain('Added B3')
  await openRow(part.at)
  server.answers['rpc.fn_partner_delete_row'] = refused
  await part.press('DELETE')
  expect(part.button('DELETE')).toBeDefined()
  delete server.answers['rpc.fn_partner_delete_row']
  await part.press('DELETE')
  expect(server.last('rpc.fn_partner_delete_row', 'call')).toEqual({ p_tenant: 'c1', p_code: 'PRB', p_key: 'B1' })
  expect(part.text()).toContain('Deleted B1')
  await part.leave()
})

it('own data at customers: TRY AGAIN starts again when the lists could not be read', async () => {
  Object.assign(server.answers, { 'rpc.fn_partner_my_customers': [customer], 'rpc.fn_partner_tables': refused })
  server.answers['rpc.fn_partner_rows'] = rowsAnswer
  const part = await partOf(PartnerDataClient, { companyName: 'Delta' })
  await part.unfold()
  expect(part.text()).toContain('Not allowed')
  server.answers['rpc.fn_partner_tables'] = tables
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('Branch B1')
  await part.leave()
  server.answers['rpc.fn_partner_my_customers'] = []
  const none = await partOf(PartnerDataClient, { companyName: 'Delta' })
  await none.unfold()
  expect(none.text()).toContain('NO CUSTOMER HAS LINKED YOUR ORGANIZATION')
  await none.leave()
})

const feature = (code: string, on = true) => ({ code, on, saved: on, parent: code.startsWith('MAIL_') ? 'MAIL' : null })
const features = (mail: boolean) => ({
  can_edit: true,
  features: [feature('DOC'), feature('MAIL', mail), ...['P', 'S', 'W', 'C'].map(c => feature(`MAIL_${c}`))],
})

/** The main switch is off, so every channel is */
const off = () => ({ features: features(false).features.map(f => ({ ...f, on: f.code === 'DOC' })) })
const channels = { email: 'mailboxes here', whatsapp: 'phone here', wecom: 'wecom here' }
it('switches for communication: the channels wait for the main switch, and each shows its settings while it is on', async () => {
  server.answers['rpc.fn_features_get'] = refused
  const part = await partOf(CommunicationSettings, { channels })
  await part.unfold()
  expect(part.text()).toContain('Not allowed')
  server.answers['rpc.fn_features_get'] = { ...features(false), ...off() }
  await part.press('TRY AGAIN')
  await part.unfold()
  const mail = () =>
    act(async () => part.at.querySelector<HTMLElement>('[role=switch][aria-label=COMMUNICATION]')?.click())
  expect(part.button('WhatsApp')?.disabled).toBe(true)
  expect(part.text()).not.toMatch(/mailboxes here|phone here|wecom here/)
  server.answers['rpc.fn_feature_save'] = refused
  await mail()
  expect(part.button('WhatsApp')?.disabled).toBe(true)
  server.answers['rpc.fn_feature_save'] = features(true)
  await mail()
  expect(server.last('rpc.fn_feature_save', 'call')).toEqual({ p_code: 'MAIL', p_on: true })
  expect(part.button('WhatsApp')?.disabled).toBe(false)
  expect(part.text()).toContain('mailboxes herephone herewecom here')
  await part.leave()
  server.answers['rpc.fn_features_get'] = features(true)
  const picked = await partOf(CommunicationSettings, { company: 'o2', channels })
  await picked.unfold()
  const noPhone = features(true)
  noPhone.features = noPhone.features.map(f => (f.code === 'MAIL_W' ? feature('MAIL_W', false) : f))
  server.answers['rpc.fn_feature_save'] = noPhone
  await picked.press('WhatsApp')
  expect(picked.text()).toContain('mailboxes herewecom here')
  expect(server.last('rpc.fn_feature_save', 'call')).toEqual({ p_code: 'MAIL_W', p_on: false, p_company: 'o2' })
  expect(picked.text()).not.toContain('OPEN')
  await picked.leave()
  server.answers['rpc.fn_features_get'] = { ...features(true), can_edit: false }
  // somebody who may not switch has the settings of the channels that are on, and no switches
  const person = await partOf(CommunicationSettings, { channels: { ...channels, wecom: false } })
  await person.unfold()
  expect(person.at.querySelector('[role=switch]')).toBeNull()
  expect(person.text()).toBe('COMMUNICATION SETTINGSmailboxes herephone here')
  await person.leave()
  server.answers['rpc.fn_features_get'] = { ...off(), can_edit: false }
  expect((await partOf(CommunicationSettings, { channels })).text()).toBe('')
})

it('the card of the documents leads to their page while it is on, also for a manager without the switch', async () => {
  server.answers['rpc.fn_features_get'] = refused
  const failed = await partOf(DocumentSettings, {})
  expect(failed.text()).toContain('Not allowed')
  await failed.leave()
  const card = async (answer: object, company?: string) => {
    server.answers['rpc.fn_features_get'] = answer
    const part = await partOf(DocumentSettings, { company })
    await part.unfold()
    const seen = [!!part.at.querySelector('[role=switch]'), part.text().includes('OPEN DOCUMENT SETTINGS')]
    await part.leave()
    return seen
  }
  const closed = { ...features(true), features: [feature('DOC', false)] }
  expect(await card(features(true))).toEqual([true, true])
  expect(await card({ ...features(true), can_edit: false })).toEqual([false, true])
  expect(await card(closed)).toEqual([true, false])
  // the page opens for the own organization, so there is no link for a picked one
  expect(await card(features(true), 'o2')).toEqual([true, false])
})

it('a page whose switch is off says so, and its link leaves the menu', async () => {
  server.answers['rpc.fn_features_get'] = { features: [feature('MAIL_W', false), feature('DOC')] }
  const shown = await partOf(FeatureGate, { code: 'DOC', children: 'the page' })
  expect(shown.text()).toBe('the page')
  const off = await partOf(FeatureGate, { code: 'MAIL_W', children: 'the page' })
  expect(off.text()).toContain('switched off for your organization')
  const map = { DOC: false, MAIL: false, MAIL_P: true, MAIL_S: false, MAIL_W: false, MAIL_C: false }
  const links = [
    '/inbox/personal?x=1',
    '/orders',
    '/inbox/shared',
    '/whatsapp',
    '/wecom',
    '/inbox',
    '/document-settings',
  ]
  expect(links.map(l => featureAllows(l, map))).toEqual([true, true, false, false, false, false, false])
})
