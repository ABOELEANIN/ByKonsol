// @vitest-environment jsdom
// Forms that stand on their own: an external organization, one field of a step form, the files of a good, the map of all tables.
import { createElement, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LiveMap } from '@/features/documents/components/DocsLibraryParts'
import { FilesSection } from '@/features/items/components/setup/DetailsTabParts'
import StakeholderForm from '@/features/partners/components/StakeholderForm'
import { FieldInput } from '@/features/work/components/FieldInput'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/items' }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  Object.values(router).forEach(go => go.mockClear())
})
afterEach(() => vi.unstubAllGlobals())
const refused = { error: { message: 'Not allowed' } }

it('changes an external organization; after a refusal the form stays as it was typed', async () => {
  const stakeholder = { id: 'o1', name: 'Delta', country_code: 'EG', tax_id: '1', is_active: true }
  const part = await partOf(StakeholderForm, { stakeholder, tenantId: 'me' })
  await part.type('Delta Freight', '[placeholder="Full legal name"]')
  await part.type('de', '[placeholder="EG, US, DE..."]')
  await part.type('office@delta.example', '[type=email]')
  await part.type(' +49 30 ', '[placeholder="+1 555 000 0000"]')
  await part.press('ACTIVE')
  server.answers['rpc.fn_company_update'] = refused
  await part.press('UPDATE EXTERNAL ORGANIZATION')
  expect(part.text()).toContain('Not allowed')
  expect(router.push).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_company_update']
  await part.press('UPDATE EXTERNAL ORGANIZATION')
  expect(server.last('rpc.fn_company_update', 'call')).toEqual({
    p_id: 'o1',
    p: {
      ...{ name: 'Delta Freight', country_code: 'DE', tax_id: '1', is_active: false },
      ...{ contact_email: 'office@delta.example', contact_phone: '+49 30' },
    },
  })
  expect(router.push).toHaveBeenCalledWith('/external-organizations')
  await part.press('CANCEL')
  expect(router.back).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('a new external organization needs a name and an answer to the tax question', async () => {
  const part = await partOf(StakeholderForm, { tenantId: 'me' })
  await part.type('Delta', '[placeholder="Full legal name"]')
  expect(part.button('CREATE EXTERNAL ORGANIZATION')?.disabled).toBe(true)
  await part.type('55501', '[placeholder="Tax registration number"]')
  // the form asks for no role, so the place may wait for the booking; a zone always has a name (docs/adr/0084)
  expect(part.button('CREATE EXTERNAL ORGANIZATION')?.disabled).toBe(false)
  await part.type('FREE_ZONE', 'select')
  expect(part.button('CREATE EXTERNAL ORGANIZATION')?.disabled).toBe(true)
  await part.type('DOMESTIC', 'select')
  await part.press('CREATE EXTERNAL ORGANIZATION')
  expect(server.last('rpc.fn_request_stakeholder', 'call')).toMatchObject({
    ...{ p_name: 'Delta', p_tax_id: '55501', p_country: 'EG', p_email: null, p_company: 'me', p_area: 'DOMESTIC' },
  })
  await part.leave()
})

it('a logistics service provider in Egypt says where it is, one abroad does not', async () => {
  const part = await partOf(StakeholderForm, { tenantId: 'me' })
  const saves = () => !part.button('CREATE EXTERNAL ORGANIZATION')?.disabled
  await part.type('Two Seas', '[placeholder="Full legal name"]')
  await part.type('55502', '[placeholder="Tax registration number"]')
  await part.press('LOGISTICS SERVICE PROVIDER (LSP)')
  expect(saves()).toBe(false)
  expect(part.text()).toContain('each has its own tax ID')
  await part.type('ECONOMIC_ZONE', 'select')
  await part.type('Ain Sokhna', '[maxlength="200"]')
  expect(saves()).toBe(true)
  await part.type('de', '[placeholder="EG, US, DE..."]')
  expect(part.at.querySelector('select')).toBeNull()
  await part.press('CREATE EXTERNAL ORGANIZATION')
  const sent = server.last('rpc.fn_request_stakeholder', 'call')
  expect(sent).toMatchObject({ p_name: 'Two Seas', p_country: 'DE', p_category: 'FREIGHT_3PL' })
  expect(sent).not.toHaveProperty('p_area')
  await part.leave()
})

type Field = Parameters<typeof FieldInput>[0]['f']
const kept: { is: Record<string, string> } = { is: {} }
const Filled = ({ f, start = {}, fields = [f] }: { f: Field; start?: Record<string, string>; fields?: Field[] }) => {
  const [vals, setVals] = useState(start)
  kept.is = vals
  return createElement(FieldInput, { f, fields, vals, setVals })
}
const field = (field_type: string, more = {}) =>
  ({ field_key: 'x', label: 'Answer', field_type, options: null, ...more }) as unknown as Field

it.each([
  ['LONG_TEXT', 'two lines', 'two lines'],
  ['TEXT', 'one line', 'one line'],
  ['FILE_UPLOAD', 'folder 7', 'folder 7'],
  ['NUMBER', '12.5', '12.5'],
  ['LARGE_NUMBER', '-12a-3', '-123'],
  ['DATE', '2026-12-24', '2026-12-24'],
  ['DATETIME', '2026-12-24T08:00', '2026-12-24T08:00'],
  ['TIME', '08:30', '08:30'],
  ['HYPERLINK', 'example.com', 'example.com'],
])('a field %s keeps "%s" as "%s"', async (type, typed, saved) => {
  const part = await partOf(Filled, { f: field(type) })
  await part.type(typed)
  expect(kept.is.x).toBe(saved)
  if (type === 'HYPERLINK') expect(part.at.querySelector('a')?.href).toBe('https://example.com/')
  await part.leave()
})

it('an amount keeps its currency beside it, a box to tick says YES or nothing', async () => {
  let part = await partOf(Filled, { f: field('CURRENCY') })
  await part.type('10')
  await part.type('USD', 'select')
  expect(kept.is).toEqual({ x: '10', x__cur: 'USD' })
  await part.leave()
  part = await partOf(Filled, { f: field('CHECKBOX') })
  await part.press('Yes')
  expect(kept.is.x).toBe('YES')
  await part.press('Yes')
  expect(kept.is.x).toBe('')
  await part.leave()
})

it('a field that is worked out shows its result, or that its formula is wrong', async () => {
  const f = field('CALCULATED', { options: { expr: '[a] * 2' } })
  const a = field('NUMBER', { field_key: 'a' })
  let part = await partOf(Filled, { f, fields: [a, f], start: { a: '4' } })
  expect(part.text()).toContain('8')
  await part.leave()
  part = await partOf(Filled, { f: field('CALCULATED', { options: { expr: '[a' } }) })
  expect(part.text()).toContain('Formula error')
  await part.leave()
})

it('files of a good: opened, removed, and a refusal is told', async () => {
  const [flash, onChanged, open] = [vi.fn(), vi.fn(), vi.fn()]
  vi.stubGlobal('open', open)
  const file = { id: 'f1', file_kind: 'PHOTO', file_name: 'front.jpg', storage_path: 'org/front.jpg', size_bytes: 2000 }
  const part = await partOf(FilesSection, {
    ...{
      d: { files: [file] } as never,
      meta: { can_write: true, tenant_id: 'org' } as never,
      tenant: null,
      code: 'G1',
    },
    ...{ supabase: server.db as never, flash, onChanged },
  })
  if (part.button('EXPAND')) await part.press('EXPAND')
  const show = async () => (part.at.querySelector('td span[role=button]') as HTMLElement).click()
  server.answers['storage.createSignedUrl'] = refused
  await show()
  await vi.waitFor(() => expect(flash).toHaveBeenCalledWith('Not allowed', false))
  server.answers['storage.createSignedUrl'] = { signedUrl: 'https://files.example/front.jpg' }
  await show()
  await vi.waitFor(() => expect(open).toHaveBeenCalledWith('https://files.example/front.jpg', '_blank'))

  const sure = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await part.press('REMOVE')
  expect(sure).toHaveBeenCalledWith('Remove this file?')
  expect(server.calls.some(c => c.on === 'rpc.fn_itemx_file_remove')).toBe(false)
  sure.mockReturnValue(true)
  server.answers['rpc.fn_itemx_file_remove'] = refused
  await part.press('REMOVE')
  expect(server.calls.some(c => c.verb === 'remove')).toBe(false)
  expect(onChanged).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_itemx_file_remove']
  await part.press('REMOVE')
  expect(server.calls.find(c => c.verb === 'remove')?.value).toEqual([['org/front.jpg']])
  expect(flash).toHaveBeenLastCalledWith('File removed')
  expect(onChanged).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('the map of all tables finds a table by its name and by a column', async () => {
  const column = (name: string) => ({ name, type: 'text', null: false, comment: `about ${name}` })
  const table = (schema: string, name: string, columns: string[], type = 'table') => ({
    ...{ schema, name, type, rows: 5, comment: null, columns: columns.map(column) },
  })
  server.answers['rpc.fn_app_doc_live_map'] = [
    table('core', 'organizations', ['org_uid', 'tax_id']),
    table('md', 'cur', ['code']),
    table('md', 'v_ports', ['locode'], 'view'),
  ]
  const part = await partOf(LiveMap, {})
  expect([...part.at.querySelectorAll('.ig-stat b')].map(b => b.textContent)).toEqual(['2', '2', '1', '4'])
  await part.type('TAX_ID')
  expect(part.text()).toContain('about tax_id') // the table opens by itself when a column fits
  expect(part.text()).not.toContain('v_ports')
  await part.type('md.cur')
  const row = part.at.querySelector<HTMLElement>('[aria-expanded]')!
  expect(row.getAttribute('aria-expanded')).toBe('false')
  await part.type('')
  expect(part.at.querySelectorAll('[aria-expanded]')).toHaveLength(3)
  await part.leave()

  server.answers['rpc.fn_app_doc_live_map'] = refused
  const failed = await partOf(LiveMap, {})
  expect(failed.text()).toBe('Not allowed')
  await failed.leave()
})
