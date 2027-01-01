// @vitest-environment jsdom
// How goods & services, bills of material, external organizations and locations & sites come in: the cards of ALL SETTINGS,
// the forms, and the upload window.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import DataEntrySettings from '@/features/company/components/DataEntrySettings'
import { ItemUpload } from '@/features/items/components/ItemUpload'
import { RecipeUpload } from '@/features/items/components/RecipeUpload'
import { itemCols, itemRecords } from '@/features/items/lib/itemSheet'
import type { Meta } from '@/features/items/lib/itemForm'
import { recipeCols, recipeRecords } from '@/features/items/lib/recipeSheet'
import { locationCols, locationRecords } from '@/features/master-data/lib/locationSheet'
import { PartnerUpload } from '@/features/partners/components/list/PartnerUpload'
import { partnerCols, partnerRecords } from '@/features/partners/lib/partnerSheet'
import { fileRows, sheetRows } from '@/shared/lib/sheet'
import { buildForm, readForm } from '@/shared/lib/sheetForm'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/x', useSearchParams: () => null }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
})
const refused = { error: { message: 'Not allowed' } }
const META = {
  ...{ organization_name: 'Bakery', tenant_id: 't1', organization_uid: 'EG1', can_write: true, companies: null },
  types: [{ code: 'RAW', name: 'Raw material', name_ar: '', kind: 'RAW' }],
  uoms: [{ code: 'KGM', name: 'Kilogram', class: 'MASS' }],
  columns: [
    { key: 'X_SHELF', label: 'Shelf days', type: 'number', options: [], required: true },
    { key: 'X_COLD', label: 'Cold', type: 'yesno', options: [], required: false },
    { key: 'X_GRADE', label: 'Grade', type: 'list', options: ['A', 'B'], required: false },
  ],
} satisfies Meta

const csv = (...lines: string[]) => new File([lines.join('\n')], 'filled.csv')
type Part = Pick<Awaited<ReturnType<typeof partOf>>, 'at'>
const choose = async (part: Part, file: File) => {
  const box = part.at.querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(box, 'files', { value: [file], configurable: true })
  await act(async () => {
    box.dispatchEvent(new Event('change', { bubbles: true }))
    await new Promise(done => setTimeout(done, 20))
  })
}

it('the cards: one way stays on, the choice is saved for the picked organization, a refusal is told', async () => {
  server.answers['rpc.fn_order_entry_get'] = {
    item_mode: 'BOTH',
    bom_mode: 'SOURCE',
    loc_mode: 'MANUAL',
    can_edit: true,
  }
  for (const [kind, title, on] of [
    ['ITM', 'GOODS & SERVICES ENTRY SETTINGS', ['true', 'true']],
    ['BOM', 'BILL OF MATERIAL ENTRY SETTINGS', ['false', 'true']],
    ['EXT', 'EXTERNAL ORGANIZATION ENTRY SETTINGS', ['true', 'true']],
    ['LOC', 'LOCATIONS & SITES ENTRY SETTINGS', ['true', 'false']],
  ] as const) {
    const card = await partOf(DataEntrySettings, { kind })
    await card.unfold()
    expect(card.text()).toContain(title)
    expect([...card.at.querySelectorAll('[role=switch]')].map(s => s.getAttribute('aria-checked'))).toEqual(on)
    await card.leave()
  }
  const part = await partOf(DataEntrySettings, { kind: 'ITM', company: 'o2' } as const)
  await part.unfold()
  const [manual, source] = part.at.querySelectorAll<HTMLElement>('[role=switch]')
  expect(part.button('SAVE')?.disabled).toBe(true)
  await act(async () => manual.click())
  await act(async () => source.click())
  expect(part.text()).toContain('At least one way must stay on')
  server.answers['rpc.fn_data_entry_save'] = refused
  await part.press('SAVE')
  expect(part.text()).toContain('Not allowed')
  server.answers['rpc.fn_data_entry_save'] = { item_mode: 'SOURCE' }
  await part.press('SAVE')
  expect(server.last('rpc.fn_data_entry_save', 'call')).toEqual({ p_kind: 'ITM', p_mode: 'SOURCE', p_company: 'o2' })
  expect(part.text()).toContain('Entry settings saved')
  expect(part.button('SAVE')?.disabled).toBe(true)
  await part.leave()

  server.answers['rpc.fn_order_entry_get'] = { can_edit: false }
  const other = await partOf(DataEntrySettings, { kind: 'ITM' } as const)
  await other.unfold()
  expect(other.text()).toBe('')
  await other.leave()
  server.answers['rpc.fn_order_entry_get'] = refused
  const unread = await partOf(DataEntrySettings, { kind: 'ITM' } as const)
  await unread.unfold()
  expect(unread.text()).toContain('Not allowed')
  await unread.leave()
})

it('a form comes back as it was filled in, and a code keeps its zeros', async () => {
  const cols = itemCols(META)
  const blob = await buildForm('Goods & Services', cols)
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await blob.arrayBuffer())
  const ws = wb.worksheets[0]
  expect(ws.getCell('A1').value).toBe('Goods/Service Code *')
  expect(ws.getCell('D2').dataValidation).toMatchObject({ type: 'list', formulae: ['"RAW"'] })
  ws.getCell('A2').value = '0012'
  ws.getCell('B2').value = 'Flour'
  ws.getCell('A4').value = 'b-1' // row 3 stays empty
  ws.getCell('H4').value = 1250.5
  const file = new File([await wb.xlsx.writeBuffer()], 'form.xlsx')
  expect(readForm(await fileRows(file), cols).rows).toEqual([
    { row: 2, values: { item_code: '0012', description: 'Flour' }, wrong: [] },
    { row: 4, values: { item_code: 'b-1', net_weight_kg: '1250.5' }, wrong: [] },
  ])
  expect(await sheetRows(file)).toHaveLength(3)
})

it('a column with a list of the app says so in the form, and its value is sent as it was written', () => {
  const columns = [
    { id: 'c1', key: 'X_PORT', label: 'Port', type: 'lookup', options: { table: 'UNL' }, required: true },
    { id: 'c2', key: 'X_DOCK', label: 'Dock', type: 'lookup', options: { table: 'LOC' }, required: false },
  ]
  const goods = itemCols({ ...META, columns })
  expect(goods.slice(-2).map(c => c.note)).toEqual([
    'Needed for new goods\nWrite a code from the list of this column',
    'Write a code from the list of this column',
  ])
  const { rows } = readForm(
    [
      ['Goods/Service Code', 'Description', 'Port'],
      ['A', 'a', 'egaly'],
    ],
    goods,
  )
  expect(itemRecords(rows, goods)[0]).toMatchObject({ wrong: [], data: { attrs: { X_PORT: 'egaly' } } })
  const places = locationCols([{ n: 'X_DOCK', t: 'text', look: 'c2', cx: true, label: 'Dock' }])
  expect(places[0]).toMatchObject({ label: 'Dock', type: 'text', note: 'Write a code from the list of this column' })
})

it('the titles are found in any order and place; values that do not fit are named', () => {
  const cols = itemCols(META)
  const read = (...rows: string[][]) => readForm(rows, cols)
  expect(read(['Code', 'Qty'], ['1', '2'])).toEqual({ rows: [], missing: ['Goods/Service Code', 'Description'] })
  const { rows } = read(
    ['Report of December'],
    ['description', 'GOODS/SERVICE CODE *', 'Type', 'unit', 'Sold', 'Net Weight (kg)', 'Cold', 'Grade', 'Shelf Days'],
    ['Flour', 'e-1', 'raw material', 'KGM', 'yes', '1,000.5', 'n', 'a', '90'],
    [],
    ['Salt', '', 'NOPE', '', 'maybe', 'heavy', '', 'C', ''],
  )
  expect(itemRecords(rows, cols)).toEqual([
    {
      ...{ row: 3, code: 'E-1', wrong: [] },
      data: {
        ...{ item_code: 'E-1', description: 'Flour', type_code: 'RAW', base_uom: 'KGM', is_sellable: true },
        ...{ net_weight_kg: 1000.5, attrs: { X_COLD: false, X_GRADE: 'A', X_SHELF: 90 } },
      },
    },
    expect.objectContaining({
      row: 5,
      wrong: [
        { label: 'Type', value: 'NOPE' },
        { label: 'Net Weight (kg)', value: 'heavy' },
        { label: 'Sold', value: 'maybe' },
        { label: 'Grade', value: 'C' },
        { label: 'Goods/Service Code', value: '' },
      ],
    }),
  ])
})

it('the rows of one made good are one bill of material', () => {
  const cols = recipeCols(['EVAPORATE', 'REUSABLE'])
  const { rows } = readForm(
    [
      ['Made Goods Code', 'Makes Quantity', 'From', 'Component Code', 'Quantity', 'Quantity Is', 'Evaporate Loss %'],
      ['bread', '10', '31/12/2026', 'flour', '7.5', '', '2'],
      ['Bread', '', '', 'salt', '1', 'fixed', '0'],
      ['CAKE', '', '', '', '0', '', '100'],
      ['', '', '', 'egg', '1', '', ''],
    ],
    cols,
  )
  const [bread, cake, none] = recipeRecords(rows)
  expect(bread).toEqual({
    ...{ row: 2, code: 'BREAD', wrong: [] },
    data: {
      ...{ item_code: 'BREAD', alternative: '1', base_qty: '10', effective_from: '2026-12-31' },
      lines: [
        {
          ...{ component_code: 'FLOUR', qty: '7.5', qty_basis: 'VARIABLE', alt_group: '', alt_priority: '' },
          losses: [{ loss_class: 'EVAPORATE', loss_pct: '2' }],
        },
        { component_code: 'SALT', qty: '1', qty_basis: 'FIXED', losses: [], alt_group: '', alt_priority: '' },
      ],
    },
  })
  expect(cake.wrong.map(w => w.label)).toEqual(['Component Code', 'Quantity', 'Loss %'])
  expect(none.wrong).toEqual([{ label: 'Made Goods Code', value: '' }])
})

it('external organizations and locations as the database takes them', () => {
  const roles = [
    { code: 'VND', name: 'Vendor' },
    { code: 'CUS', name: 'Customer' },
  ]
  const ext = readForm(
    [
      ['Legal Name', 'Country', 'Tax ID', 'Roles', 'Organization Type'],
      ['Mill', 'eg', '100-1', 'vendor; CUS', 'Bank'],
      ['Shop', 'Egypt', '', 'Friend', ''],
      ['', 'EG', '7', '', ''],
    ],
    partnerCols(roles, [{ code: 'BNK', name: 'Bank' }]),
  )
  const [mill, shop, nameless] = partnerRecords(ext.rows)
  expect(mill).toEqual({
    ...{ row: 2, code: 'Mill', wrong: [] },
    data: { name: 'Mill', country: 'EG', tax: '100-1', org_type: 'BNK', roles: ['VND', 'CUS'] },
  })
  expect(shop.wrong.map(w => w.label)).toEqual(['Roles', 'Country'])
  expect(nameless.wrong).toEqual([{ label: 'Legal Name', value: '' }])

  const cols = locationCols([
    { n: 'LOC_CODE', t: 'text' },
    { n: 'LOC_NAME', t: 'text' },
    { n: 'CNT_CODE', t: 'text' },
    { n: 'KIND', t: 'list', list: ['YARD'] },
    { n: 'SIZE', t: 'number' },
    { n: 'PHOTO', t: 'image' },
  ])
  expect(cols.map(c => c.key)).not.toContain('PHOTO')
  const loc = readForm(
    [
      ['LOC CODE', 'LOC_NAME', 'CNT_CODE', 'KIND', 'SIZE'],
      ['gate', 'Gate', 'eg', 'yard', '12'],
      ['', 'Shed', '', '', ''],
    ],
    cols,
  )
  expect(locationRecords(loc.rows, cols)).toEqual([
    {
      ...{ row: 2, code: 'GATE', wrong: [] },
      data: { LOC_CODE: 'GATE', LOC_NAME: 'Gate', CNT_CODE: 'EG', KIND: 'YARD', SIZE: 12 },
    },
    { row: 3, code: '', wrong: [{ label: 'LOC_CODE', value: '' }], data: { LOC_CODE: '', LOC_NAME: 'Shed' } },
  ])
})

it('the upload window: what is wrong in the file, what the database refuses, and going on after a failure', async () => {
  const onDone = vi.fn()
  const props = { meta: META, supabase: server.db as never, tenant: 't1', onClose: vi.fn(), onDone }
  const part = await partOf(ItemUpload, props)
  await choose(part, csv('Code', 'x'))
  expect(part.text()).toContain('These columns are not in the file: Goods/Service Code, Description')
  await choose(part, csv('Goods/Service Code,Description'))
  expect(part.text()).toContain('The file has no filled rows')
  await choose(part, new File(['no workbook'], 'x.xlsx'))
  expect(part.text()).toContain('This file cannot be read')
  expect(part.button('UPLOAD')).toBeUndefined()

  const many = Array.from({ length: 101 }, (_, i) => `G${i},Good ${i},`)
  await choose(part, csv('Goods/Service Code,Description,Sold', ...many, ',No code,', 'Z,Odd,maybe'))
  expect(part.text()).toContain('101 ready')
  expect(part.text()).toContain('2 not uploaded')
  expect(part.text()).toContain('Row 103 · —: Goods/Service Code is missing')
  expect(part.text()).toContain('Row 104 · Z: Sold "maybe" does not fit')
  let turn = 0
  server.answers['rpc.fn_items_import'] = (call: { value: unknown }) => {
    const rows = (call.value as { p_items: { item_code: string }[] }).p_items
    if (++turn === 2) return refused
    return rows.map((r, i) =>
      i === 1 ? { code: r.item_code, error: 'Unknown HS code' } : { code: r.item_code, done: i ? 'ADDED' : 'UPDATED' },
    )
  }
  await part.press('UPLOAD')
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).toContain('1 ready')
  expect(part.text()).toContain('98 added')
  expect(part.text()).toContain('Row 3 · G1: Unknown HS code')
  await part.press('UPLOAD') // only the one that is left
  expect(server.last('rpc.fn_items_import', 'call')).toMatchObject({ p_tenant: 't1', p_items: [{ item_code: 'G100' }] })
  expect(part.text()).toContain('2 updated')
  expect(part.button('UPLOAD')).toBeUndefined()
  expect(onDone).toHaveBeenCalledTimes(2)
  await part.leave()
})

it('bills of material go in as drafts or approved; external organizations for the shown organization', async () => {
  const meta = { ...META, kinds: [], loss_classes: ['EVAPORATE'], types: [] }
  const common = { onClose: vi.fn(), onDone: vi.fn() }
  const bills = await partOf(RecipeUpload, { ...common, meta, supabase: server.db as never, tenant: null })
  await choose(bills, csv('Made Goods Code,Component Code,Quantity', 'A,B,1', 'A,C,2'))
  await bills.press('Approve them at once')
  server.answers['rpc.fn_recipes_import'] = [{ code: 'A', done: 'APPROVED' }]
  await bills.press('UPLOAD')
  expect(server.last('rpc.fn_recipes_import', 'call')).toMatchObject({ p_tenant: null, p_approve: true })
  expect(bills.text()).toContain('1 approved')
  await bills.leave()

  const roleTypes = [{ code: 'VND', name: 'Vendor', portal_only: false }]
  const part = await partOf(PartnerUpload, { ...common, tenant: 't2', company: 'Mill', roleTypes, types: [] })
  await choose(part, csv('Legal Name,Country,Roles', 'Shop,EG,Vendor'))
  await part.press('UPLOAD') // nothing comes back for the row
  expect(server.last('rpc.fn_external_organizations_import', 'call')).toEqual({
    p_tenant: 't2',
    p_rows: [{ name: 'Shop', country: 'EG', roles: ['VND'] }],
  })
  expect(part.text()).toContain('Row 2 · Shop: No answer')
  await part.leave()
})
