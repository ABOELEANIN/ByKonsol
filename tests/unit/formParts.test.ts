// @vitest-environment jsdom
// The parts of a step form that ask the server: a lookup, files, and their settings in the form builder.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { savedTo, SaveToSetting, TypeSettings, type SaveTarget } from '@/features/flows/components/FormBuilderSettings'
import type { BuilderField } from '@/features/flows/lib/formFields'
import { FileList, FilePicker } from '@/features/work/components/FormFiles'
import { LookupInput, LookupSettings } from '@/features/work/components/Lookup'
import type { LookupCfg } from '@/features/work/lib/lookupCfg'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  vi.useFakeTimers()
  server = fakeDb()
  backend.is = server.db
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const refused = { error: { message: 'Not allowed' } }
const later = () => act(async () => void (await vi.advanceTimersByTimeAsync(300)))
type Part = Omit<Awaited<ReturnType<typeof partOf>>, 'show'>

const cfg: LookupCfg = { table: 'CUS', value: 'CODE', show: ['NAME', 'CITY'], filter: null, fill: [] }
const rows = [
  { row_key: '1', data: { CODE: 'A1', NAME: 'Delta', CITY: '' } },
  { row_key: '2', data: { CODE: 'B2', NAME: 'Omega', CITY: 'Cairo' } },
]
const searchBox = (part: Part) => part.at.querySelector<HTMLInputElement>('[aria-label=Search]')!
const key = (part: Part, name: string) =>
  act(async () => void searchBox(part).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))
const list = (part: Part) => part.at.querySelector('[role=listbox]')

it('a lookup is searched and picked with the keyboard, and closes when the keyboard goes on', async () => {
  const onChange = vi.fn()
  server.answers['rpc.mdx_lookup'] = rows
  const part = await partOf(LookupInput, { cfg, value: '', onChange })
  await act(async () => searchBox(part).focus())
  expect(part.text()).toContain('SEARCHING')
  await later()
  expect(part.at.querySelectorAll('[role=option]')).toHaveLength(2)
  await key(part, 'ArrowDown')
  await key(part, 'ArrowDown')
  await key(part, 'ArrowUp')
  await key(part, 'ArrowDown')
  await key(part, 'Enter')
  expect(onChange).toHaveBeenLastCalledWith('B2', rows[1])
  expect(list(part)).toBeNull()
  await part.type('om')
  await later()
  expect(server.last('rpc.mdx_lookup', 'call')).toMatchObject({ p_q: 'om', p_filter_col: null, p_limit: 30 })
  await key(part, 'Tab')
  expect(list(part)).toBeNull()
  await part.type('omx')
  await act(async () => void document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
  expect(list(part)).toBeNull()
  await part.leave()
})

it('a lookup shows the saved value with its name, can be cleared, and says why a search failed', async () => {
  const onChange = vi.fn()
  server.answers['rpc.mdx_lookup'] = [rows[1]]
  const part = await partOf(LookupInput, { cfg, value: 'B2', onChange })
  await later()
  expect(searchBox(part).value).toBe('B2 — Omega · Cairo')
  await part.press('Clear')
  expect(onChange).toHaveBeenLastCalledWith('', null)
  server.answers['rpc.mdx_lookup'] = refused
  await part.type('x')
  await later()
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).not.toContain('NO MATCHES')
  server.answers['rpc.mdx_lookup'] = []
  await part.type('xy')
  await later()
  expect(part.text()).toContain('NO MATCHES')
  await part.leave()
})

it('a lookup that depends on another field waits for it', async () => {
  const some = { ...cfg, filter: { col: 'CNT', field: 'ship_country' } }
  const part = await partOf(LookupInput, { cfg: some, value: '', onChange: vi.fn(), filterVal: '' })
  expect(searchBox(part).disabled).toBe(true)
  expect(searchBox(part).placeholder).toBe('Choose ship country first')
  server.answers['rpc.mdx_lookup'] = []
  await part.show({ cfg: some, value: '', onChange: vi.fn(), filterVal: 'EG' })
  await part.type('d')
  await later()
  expect(server.last('rpc.mdx_lookup', 'call')).toMatchObject({ p_filter_col: 'CNT', p_filter_val: 'EG' })
  expect(part.text()).toContain('NO MATCHES FOR EG')
  await part.leave()
})

const choose = async (part: Part, value: string, n = 0) => {
  const lists = [...part.at.querySelectorAll('select')].filter(s => [...s.options].some(o => o.value === value))
  part.at.querySelectorAll('[data-at]').forEach(e => e.removeAttribute('data-at'))
  lists[n]?.setAttribute('data-at', '')
  await part.type(value, '[data-at]')
}

it('the settings of a lookup: table, shown columns, only some rows and auto-fill', async () => {
  const table = {
    ...{ code: 'CUS', title: 'Customers', grp: 'X', key_cols: ['CODE'], access: { lm: 'Y', int: 'Y', ext: 'N' } },
    cols: [{ n: 'CODE' }, { n: 'CUS_NAME' }, { n: 'CNT' }],
  }
  server.answers.mdx_tables = refused
  const onChange = vi.fn()
  const props = {
    cfg: { ...cfg, table: '', show: [] } as LookupCfg,
    onChange,
    accent: '#fff',
    otherFields: [{ key: 'k', label: 'K' }],
  }
  const part = await partOf(LookupSettings, props)
  expect(part.text()).toContain('Not allowed')
  server.answers.mdx_tables = [table]
  server.answers['rpc.fn_app_tables'] = [{ ...table, code: 'public.orders', title: 'Orders', access: null }]
  await part.press('TRY AGAIN')
  await choose(part, 'CUS')
  const started = { table: 'CUS', value: 'CODE', show: ['CUS_NAME'], filter: null, fill: [] }
  expect(onChange).toHaveBeenLastCalledWith(started)
  const now = async (change: object) => part.show({ ...props, cfg: { ...started, ...change } })
  await now({})
  expect(part.text()).toContain('External users have no access')
  const shown = [...part.at.querySelectorAll<HTMLElement>('button[aria-pressed]')]
  await act(async () => shown.find(b => b.getAttribute('aria-pressed') === 'true')!.click())
  expect(onChange).toHaveBeenLastCalledWith({ ...started, show: [] })
  await act(async () => shown.find(b => b.getAttribute('aria-pressed') === 'false')!.click())
  expect(onChange.mock.lastCall![0].show).toHaveLength(2)
  await choose(part, 'CNT', 1)
  expect(onChange).toHaveBeenLastCalledWith({ ...started, filter: { col: 'CNT', field: '' } })
  await now({ filter: { col: 'CNT', field: '' } })
  await choose(part, '=')
  expect(onChange).toHaveBeenLastCalledWith({ ...started, filter: { col: 'CNT', field: '', is: '' } })
  await now({ filter: { col: 'CNT', field: '', is: '' } })
  await part.type('EG', '[aria-label=Value]')
  expect(onChange.mock.lastCall![0].filter.is).toBe('EG')
  await part.press('+ ADD AUTO-FILL')
  expect(onChange.mock.lastCall![0].fill).toEqual([{ col: '', field: '' }])
  await now({ fill: [{ col: 'CNT', field: '' }] })
  await choose(part, 'k')
  await part.press('Remove auto-fill')
  expect(onChange.mock.lastCall![0].fill).toEqual([])
  await part.show({ ...props, cfg: { ...started, table: 'public.orders' } })
  expect(part.text()).toContain('Everyone sees only the rows')
  await part.leave()
})

const file = (name: string, size = 2048, type = '') => {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}
const upload = (part: Part, ...files: File[]) =>
  act(async () => {
    const input = part.at.querySelector<HTMLInputElement>('input[type=file]')!
    Object.defineProperty(input, 'files', { value: files, configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
const def = { field_key: 'doc', label: 'Doc', field_type: 'ATTACHMENT', is_required: false, options: { maxFiles: 3 } }

it('files that could not be kept are all named, the others are added', async () => {
  const set = vi.fn()
  const one = JSON.stringify([{ path: 's/1', name: 'old.pdf', size: 1024, type: '' }])
  const part = await partOf(FilePicker, { f: def, value: one, set, ssId: 's' })
  expect(part.text()).toContain('old.pdf1 KB')
  await upload(part, file('huge.pdf', 26 * 1024 * 1024), file('new file.pdf'), file('third.pdf'))
  expect(part.text()).toContain('Up to 3 files · huge.pdf is over 25 MB')
  const kept = JSON.parse(set.mock.lastCall![0])
  expect(kept.map((f: { name: string }) => f.name)).toEqual(['old.pdf', 'new file.pdf'])
  expect(kept[1].path).toMatch(/^s\/.*-new_file\.pdf$/)
  server.answers['storage.upload'] = refused
  await upload(part, file('b.pdf'))
  expect(part.text()).toContain('Not allowed')
  expect(set).toHaveBeenCalledTimes(1)
  await part.press('Remove old.pdf')
  expect(set).toHaveBeenLastCalledWith('[]')
  await part.leave()
  const later = await partOf(FilePicker, {
    f: { ...def, options: { accept: '.pdf' } },
    value: 'broken',
    set,
    single: true,
  })
  expect(later.text()).toContain('One file, shown inline · .pdf')
  await later.leave()
})

it('one embedded picture is shown, and never the one it replaced', async () => {
  const links: ((v: unknown) => void)[] = []
  backend.is = { storage: { from: () => ({ createSignedUrl: () => new Promise(r => links.push(r)) }) } }
  const of = (path: string) => JSON.stringify([{ path, name: path, size: 1, type: 'image/png' }])
  const props = { f: def, set: vi.fn(), ssId: 's', single: true }
  const part = await partOf(FilePicker, { ...props, value: of('one') })
  await part.show({ ...props, value: of('two') })
  await act(async () => links[1]({ data: { signedUrl: 'https://x/two' } }))
  await act(async () => links[0]({ data: { signedUrl: 'https://x/one' } }))
  expect(part.at.querySelector('img')?.src).toBe('https://x/two')
  expect(part.text()).toContain('REPLACE FILE')
  await part.leave()
})

it('a file opens in a new tab, or its reason is shown', async () => {
  const open = vi.fn()
  vi.stubGlobal('open', open)
  server.answers['storage.createSignedUrl'] = refused
  const part = await partOf(FileList, { files: [{ path: 'p', name: 'a.pdf', size: 1, type: '' }] })
  await part.press('⎘ a.pdf')
  expect(part.text()).toContain('Not allowed')
  server.answers['storage.createSignedUrl'] = { signedUrl: 'https://x/a' }
  await part.press('⎘ a.pdf')
  expect(open).toHaveBeenCalledWith('https://x/a', '_blank', 'noopener')
  expect(part.text()).not.toContain('Not allowed')
  await part.leave()
})

const field = (field_type: string, more: object = {}) =>
  ({
    uid: 'u',
    field_key: 'eta',
    label: 'ETA',
    field_type,
    options: [],
    props: {},
    save_to: '',
    ...more,
  }) as unknown as BuilderField
const settings = async (f: BuilderField) => {
  const setProp = vi.fn()
  const update = vi.fn()
  const fields = [f, { ...field('NUMBER'), uid: 'w', field_key: 'qty', label: 'Qty' }]
  const part = await partOf(TypeSettings, { f, fields, accent: '#fff', setProp, update })
  return { part, setProp, update }
}

it('the settings of each kind of field', async () => {
  const drop = await settings(field('DROPDOWN', { options: ['Red', 'Blue'] }))
  await drop.part.type('Green')
  expect(drop.update).toHaveBeenLastCalledWith({ options: ['Green', 'Blue'] })
  await drop.part.press('Remove value')
  expect(drop.update).toHaveBeenLastCalledWith({ options: ['Blue'] })
  await drop.part.press('+ ADD VALUE')
  expect(drop.update).toHaveBeenLastCalledWith({ options: ['Red', 'Blue', 'Option 3'] })
  await drop.part.leave()

  const num = await settings(field('NUMBER', { props: { decimals: 2 } }))
  await num.part.type('3')
  expect(num.setProp).toHaveBeenLastCalledWith('decimals', 3)
  await num.part.type('')
  expect(num.setProp).toHaveBeenLastCalledWith('decimals', '')
  await num.part.leave()

  const auto = await settings(field('AUTO_NUMBER', { props: { prefix: 'NO-', digits: 4, start: 12 } }))
  expect(auto.part.text()).toContain('First number: NO-0012')
  await auto.part.type('inv')
  expect(auto.setProp).toHaveBeenLastCalledWith('prefix', 'INV')
  await auto.part.leave()

  const money = await settings(field('CURRENCY', { props: { currency: 'USD' } }))
  await money.part.press('Always this currency')
  expect(money.setProp).toHaveBeenLastCalledWith('lockCurrency', true)
  await money.part.leave()

  const sum = await settings(field('CALCULATED', { props: { expr: '[nothing] *' } }))
  await sum.part.press('[qty]')
  expect(sum.setProp).toHaveBeenLastCalledWith('expr', '[nothing] * [qty]')
  await sum.part.leave()

  for (const [kind, text] of [
    ['ATTACHMENT', 'Files up to 25 MB each'],
    ['OLE_OBJECT', 'One file embedded'],
    ['TEXT', 'Up to 255 characters'],
    ['LARGE_NUMBER', 'Whole numbers of any length'],
  ]) {
    const { part } = await settings(field(kind))
    expect(part.text()).toContain(text)
    await part.leave()
  }
})

it('where an answer is saved: by its name, by choice, or only in the form', async () => {
  const target = {
    std_field: 'eta',
    target: 'milestone_planned',
    detail: null,
    description: 'Arrival',
    aliases: ['eta'],
  }
  const targets = [target] as SaveTarget[]
  expect(savedTo(field('DATE'), targets)).toBe(target)
  expect(savedTo(field('DATE', { save_to: 'none' }), targets)).toBeNull()
  expect(savedTo(field('DATE', { save_to: 'gone' }), targets)).toBeNull()
  const onChange = vi.fn()
  const part = await partOf(SaveToSetting, { f: field('DATE'), targets, onChange })
  expect(part.text()).toContain('Planned dates · Arrival')
  await part.type('none')
  expect(onChange).toHaveBeenCalledWith('none')
  await part.show({ f: field('DATE', { save_to: 'none' }), targets, onChange })
  expect(part.text()).toMatch(/Only in this form$/)
  await part.show({ f: field('DATE', { field_key: 'other' }), targets, onChange })
  expect(part.text()).toContain('Not saved outside this form')
  await part.show({ f: field('ATTACHMENT'), targets, onChange })
  expect(part.text()).toBe('')
  await part.leave()
})
