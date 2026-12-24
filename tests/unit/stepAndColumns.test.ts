// @vitest-environment jsdom
// Filling in a step form, the organization's own columns, the folders of the inbox, and the windows for one person.
import { act, useState, createElement } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { usePersonForms } from '@/features/company/components/usePersonForms'
import type { Person, Viewer } from '@/features/company/lib/people'
import CompanyColumnsButton, {
  CompanyFields,
  CompanyValues,
  keepCompanyVals,
  useCompanyCols,
  withCompanyCols,
} from '@/features/master-data/components/CompanyColumns'
import { useInboxFolders } from '@/features/messaging/components/useInboxFolders'
import type { Thread, UFolder } from '@/features/messaging/lib/inbox'
import { displayValue, FieldInput } from '@/features/work/components/FieldInput'
import StepDetailClient from '@/features/work/components/StepDetailClient'
import type { FormFieldDef } from '@/features/work/lib/fieldTypes'
import { withPicked } from '@/features/work/lib/pickRow'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/x' }))

let server: ReturnType<typeof fakeDb>
let db: Db
let yes: boolean
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  db = server.db as unknown as Db
  yes = true
  vi.stubGlobal('confirm', () => yes)
})
const refused = { error: { message: 'Not allowed' } }
const field = (field_type: string, more: object = {}): FormFieldDef => ({
  ...{ field_key: 'x', label: 'Box', field_type, is_required: false },
  ...more,
})
/** One field on a form that keeps its values. */
const filling = async (f: FormFieldDef, start: Record<string, string> = {}, others: FormFieldDef[] = []) => {
  let vals = start
  const Form = () => {
    const [now, setVals] = useState(start)
    vals = now
    return createElement(FieldInput, { f, fields: [f, ...others], vals: now, setVals })
  }
  return { part: await partOf(Form, {}), vals: () => vals }
}

it('a money field offers every currency, also those after the first hundred, and keeps one that is not in the list', async () => {
  const code = (n: number) => String.fromCharCode(65 + Math.floor(n / 26)) + String.fromCharCode(65 + (n % 26))
  const rows = Array.from({ length: 150 }, (_, n) => [`${code(n)}X`, { CUR_NAME: `Money ${n}` }])
  server.answers['rpc.fn_cache_mdx'] = { key_col: 'CUR_CODE', rows: [['USD', { CUR_NAME: 'US dollar' }], ...rows] }
  const { part, vals } = await filling(field('CURRENCY'), { x__cur: 'OLD' })
  const offered = [...part.at.querySelectorAll('option')].map(o => o.textContent)
  expect(offered).toHaveLength(152)
  expect(offered).toContain('USD — US dollar')
  expect(part.at.querySelector('select')?.value).toBe('OLD')
  await part.type('USD', 'select')
  await part.type('12.5', 'input')
  expect(vals()).toEqual({ x: '12.5', x__cur: 'USD' })
  await part.leave()
  const fixed = await filling(field('CURRENCY', { options: { lockCurrency: true, currency: 'EUR' } }))
  expect(fixed.part.at.querySelector('select')).toBeNull()
  expect(fixed.part.text()).toBe('EUR')
  await fixed.part.leave()
})

it('each kind of field keeps what was typed', async () => {
  for (const [kind, typed, kept] of [
    ['LONG_TEXT', 'two lines', 'two lines'],
    ['NUMBER', '3', '3'],
    ['LARGE_NUMBER', '-12-3a4', '-1234'],
    ['DATE', '2026-12-24', '2026-12-24'],
    ['DATETIME', '2026-12-24T10:00', '2026-12-24T10:00'],
    ['TIME', '10:00', '10:00'],
    ['YES_NO', 'NO', 'NO'],
    ['TEXT', 'word', 'word'],
    ['FILE_UPLOAD', 'ref', 'ref'],
  ]) {
    const { part, vals } = await filling(field(kind))
    await part.type(typed)
    expect(vals().x, kind).toBe(kept)
    await part.leave()
  }
  const list = await filling(field('DROPDOWN', { options: ['Red', 'Blue'] }))
  await list.part.type('Blue')
  expect(list.vals().x).toBe('Blue')
  await list.part.leave()
  const tick = await filling(field('CHECKBOX'))
  await tick.part.press('Yes')
  expect(tick.vals().x).toBe('YES')
  await tick.part.press('Yes')
  expect(tick.vals().x).toBe('')
  await tick.part.leave()
})

it('a calculated field shows its result, a wrong formula says so, a number is given later', async () => {
  const qty = field('NUMBER', { field_key: 'qty' })
  const sum = await filling(field('CALCULATED', { options: { expr: '[qty] * 2' } }), { qty: '4' }, [qty])
  expect(sum.part.text()).toBe('8ƒ')
  await sum.part.leave()
  const none = await filling(field('CALCULATED', { options: {} }))
  expect(none.part.text()).toBe('—ƒ')
  await none.part.leave()
  const wrong = await filling(field('CALCULATED', { options: { expr: '1 # 2' } }))
  expect(wrong.part.text()).toBe('Formula errorƒ')
  await wrong.part.leave()
  const auto = await filling(field('AUTO_NUMBER', { options: { prefix: 'NO-', digits: 3 } }))
  expect(auto.part.text()).toContain('NO-00#')
  await auto.part.leave()
  const lookup = await filling(field('MASTER_DATA'))
  expect(lookup.part.text()).toBe('No source table chosen')
  await lookup.part.leave()
})

it('an address without its beginning leads to the website, in the form and in the history', async () => {
  const { part } = await filling(field('HYPERLINK'), { x: 'example.com' })
  expect(part.at.querySelector('a')?.getAttribute('href')).toBe('https://example.com')
  await part.type('mailto:a@example.com')
  expect(part.at.querySelector('a')?.getAttribute('href')).toBe('mailto:a@example.com')
  await part.leave()
  const History = ({ value, kind }: { value: unknown; kind: string }) =>
    createElement('p', null, displayValue(field(kind, { options: { decimals: 3 } }), { x: value, x__cur: 'EGP' }, 'x'))
  const shown = await partOf(History, { value: 'example.com' as unknown, kind: 'HYPERLINK' })
  expect(shown.at.querySelector('a')?.getAttribute('href')).toBe('https://example.com')
  await shown.show({ value: true, kind: 'YES_NO' })
  expect(shown.text()).toBe('Yes')
  await shown.show({ value: 2, kind: 'CURRENCY' })
  expect(shown.text()).toMatch(/2[.,]000/)
  await shown.show({ value: [{ path: 'p', name: 'a.pdf', size: 1024 }], kind: 'ATTACHMENT' })
  expect(shown.text()).toContain('a.pdf')
  await shown.leave()
})

it('another country empties the city, and the port that hung on the city', () => {
  const lookup = (key: string, by?: string) =>
    field('MASTER_DATA', { field_key: key, options: { table: 'T', filter: by ? { col: 'C', field: by } : null } })
  const fields = [lookup('port', 'city'), lookup('city', 'country'), lookup('country'), lookup('buyer')]
  const before = { country: 'EG', city: 'Cairo', port: 'EGCAI', buyer: 'B' }
  const cfg = { table: 'T', value: '', show: [] }
  const picked = (more: object, row: object | null = {}) =>
    withPicked(fields, before, 'country', { ...cfg, ...more }, 'FR', row as Record<string, unknown>)
  expect(picked({})).toEqual({ country: 'FR', city: '', port: '', buyer: 'B' })
  // what the picked row fills in itself stays
  const fill = [
    { col: 'CAPITAL', field: 'city' },
    { col: '', field: 'buyer' },
  ]
  expect(picked({ fill }, { CAPITAL: 'Paris' })).toEqual({ country: 'FR', city: 'Paris', port: '', buyer: 'B' })
  expect(picked({ fill }, null)).toMatchObject({ city: '' })
  expect(withPicked(fields, before, 'country', cfg, 'EG', null)).toEqual(before) // the same one again
})

const step = {
  ...{
    shipment_step_id: 's',
    step_id: 'st',
    status: 'PENDING',
    step_name: 'Pack',
    phase_name: 'P',
    process_name: 'Out',
  },
  ...{ shipment_reference: 'REF-1', customer_company: 'Delta', departments: 'Stores', can_act: true },
}
const stepPage = async (more: object, flow: object | null = null) => {
  server.answers['rpc.fn_shipment_step_detail'] = [{ ...step, ...more }]
  server.answers['rpc.fn_step_flow'] = flow ? [flow] : []
  const part = await partOf(StepDetailClient, { shipmentStepId: 's', actingAs: null as string | null })
  await part.unfold()
  return part
}

it('a step form: what is required, sending it, and what was typed stays while the step is started', async () => {
  const note = { ...field('TEXT', { field_key: 'note', label: 'Note', is_required: true }), id: 'f1', position: 1 }
  server.answers['rpc.fn_step_form'] = [{ ...note, section_name: 'Goods' }]
  server.answers['rpc.fn_records'] = [
    {
      id: 'r',
      submitted_at: '2026-12-01',
      submitted_by_name: 'Mona',
      data: { note: 'first', gone: 'old', x__cur: 'EGP' },
    },
  ]
  const part = await stepPage({})
  expect(part.text()).toContain('SUBMISSION HISTORY · 1')
  expect(part.text()).not.toContain('x__cur')
  await part.press('SUBMIT RECORD')
  expect(part.text()).toContain('Required: Note')
  await part.type('second')
  await part.press('START')
  expect(server.last('rpc.fn_set_my_step_status', 'call')).toEqual({
    p_ss: 's',
    p_status: 'IN_PROGRESS',
    p_outcome: null,
  })
  expect(part.at.querySelector('input')?.value).toBe('second')
  server.answers['rpc.fn_submit_record'] = refused
  await part.press('SUBMIT RECORD')
  expect(part.text()).toContain('Not allowed')
  expect(part.at.querySelector('input')?.value).toBe('second')
  delete server.answers['rpc.fn_submit_record']
  await part.press('SUBMIT RECORD')
  expect(server.last('rpc.fn_submit_record', 'call')).toEqual({ p_ss: 's', p_data: { note: 'second' } })
  expect(part.at.querySelector('input')?.value).toBe('')
  await part.leave()
})

it('the buttons of a step follow its state and its kind', async () => {
  const open = async (more: object, flow: object | null, has: string[], hasNot: string[]) => {
    const part = await stepPage(more, flow)
    for (const text of has) expect(part.text()).toContain(text)
    for (const name of hasNot) expect(part.button(name)).toBeUndefined()
    return part
  }
  const blocked = await open({ status: 'BLOCKED' }, null, ['WAITING FOR EARLIER STEPS'], ['MARK COMPLETED', 'START'])
  await blocked.leave()
  const skipped = await open({ status: 'SKIPPED' }, null, ['SKIPPED BY THE WORKFLOW'], ['MARK COMPLETED'])
  await skipped.leave()
  const done = await open({ status: 'COMPLETED' }, null, ['REOPEN', 'THIS STEP HAS NO FORM'], ['MARK COMPLETED'])
  await done.leave()
  const reader = await open({ can_act: false }, null, ['REF-1'], ['MARK COMPLETED', 'START'])
  await reader.leave()
  const approval = await open({ status: 'IN_PROGRESS' }, { kind: 'APPROVAL' }, ['✓ APPROVE'], ['MARK COMPLETED'])
  server.answers['rpc.fn_set_my_step_status'] = refused
  await approval.press('✕ REJECT')
  expect(server.last('rpc.fn_set_my_step_status', 'call')).toMatchObject({ p_status: 'COMPLETED', p_outcome: 'NO' })
  expect(approval.text()).toContain('Not allowed')
  await approval.leave()
  const answered = await open({ status: 'COMPLETED' }, { kind: 'DECISION', outcome: 'NO' }, ['ANSWERED NO'], ['REOPEN'])
  await answered.leave()
  server.answers['rpc.fn_shipment_step_detail'] = []
  const none = await partOf(StepDetailClient, { shipmentStepId: 's', actingAs: 'o2' })
  expect(none.text()).toContain('THIS STEP IS NOT AVAILABLE TO YOU')
  await none.leave()
})

const own = { id: 'c1', label: 'Grade', type: 'list', options: ['A', 'B'], required: true }

it("the organization's own columns: added, changed and removed", async () => {
  server.answers['rpc.fn_table_columns'] = { can_edit: true, mandatory: [{ key: 'CODE' }], custom: [own] }
  const onChanged = vi.fn()
  const part = await partOf(CompanyColumnsButton, { code: 'cus', onChanged })
  await part.press('+ COLUMNS')
  expect(part.text()).toContain('CUSTOMERS · COLUMNS')
  expect(part.text()).toContain('🔒 CODE')
  await part.press('+ ADD COLUMN')
  await part.press('SAVE COLUMN')
  expect(part.text()).toContain('Give the column a name')
  await part.type(' Size ')
  await part.type('list', 'select')
  await part.press('SAVE COLUMN')
  expect(part.text()).toContain('Type the list choices')
  await part.type('S, , M', '[placeholder^=Choices]')
  await part.press('Required')
  await part.press('SAVE COLUMN')
  expect(server.last('rpc.fn_table_column_save', 'call')).toMatchObject({
    ...{ p_target: 'CUS', p_label: 'Size', p_type: 'list', p_options: ['S', 'M'], p_required: true, p_id: null },
  })
  expect(onChanged).toHaveBeenCalledTimes(1)
  await part.press('EDIT')
  expect(part.text()).toContain('EDIT COLUMN')
  yes = false
  await part.press('REMOVE')
  expect(part.text()).toContain('EDIT COLUMN')
  yes = true
  await part.press('REMOVE')
  expect(part.text()).toContain('Grade removed')
  expect(part.text()).not.toContain('EDIT COLUMN') // it is gone, there is nothing to save
  await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
  expect(part.text()).toBe('+ COLUMNS')
  await part.leave()
  server.answers['rpc.fn_table_columns'] = { can_edit: false, mandatory: [], custom: [] }
  const reader = await partOf(CompanyColumnsButton, { code: 'CUS' })
  expect(reader.text()).toBe('')
  await reader.leave()
})

it('own columns stand beside those of ByKonsol, in the lists and in an order', async () => {
  const table = { code: 'CUS', cols: [{ n: 'CODE' }, { n: 'X_OLD', cx: true }] }
  const grade = {
    id: 'c1',
    col_key: 'X_GRADE',
    label: 'Grade',
    col_type: 'list',
    options: ['A'],
    is_required: true,
    position: 1,
  }
  const sent = { ...grade, col_key: 'X_SENT', label: 'Sent', col_type: 'yesno', options: null, is_required: false }
  expect(await withCompanyCols(db, [table])).toEqual([table])
  server.answers.organization_columns = [grade, sent].map(c => ({ ...c, target: 'CUS' }))
  const [mine] = await withCompanyCols(db, [table], 'o1')
  expect(mine.cols).toEqual([
    { n: 'CODE' },
    { n: 'X_GRADE', t: 'list', list: ['A'], req: true, cx: true, label: 'Grade' },
    { n: 'X_SENT', t: 'yesno', cx: true, label: 'Sent' },
  ])
  expect(keepCompanyVals({ X_OLD: 1, X_GRADE: 'A', CODE: 'c' }, mine.cols)).toEqual({ X_OLD: 1 })
  const hook = await screenOf(() => useCompanyCols(db, 'CUS', 'o1'))
  const cols = hook.now.is[0]
  expect(cols).toHaveLength(2)
  await hook.leave()

  const onChange = vi.fn()
  const fields = await partOf(CompanyFields, { cols, values: { X_SENT: 'N' }, onChange })
  expect(fields.text()).toContain('GRADE *')
  await fields.type('A', '[aria-label=Grade]')
  expect(onChange).toHaveBeenCalledWith({ X_SENT: 'N', X_GRADE: 'A' })
  await fields.leave()
  const shown = await partOf(CompanyValues, { cols, values: { X_SENT: 'N', X_GRADE: '' } })
  expect(shown.text()).toBe('SENTNo')
  await shown.leave()
})

const thread = (id: string, folder_id: string | null = null) =>
  ({ id, mailbox_id: 'm1', user_mailbox_id: null, folder_id }) as Thread
const folders = [
  { id: 'f1', name: 'Quotes', mailbox_id: 'm1', user_mailbox_id: null },
  { id: 'f2', name: 'Mine', mailbox_id: null, user_mailbox_id: 'p1' },
] as UFolder[]
const inbox = async (folder = 'inbox') => {
  const toast = vi.fn()
  const setFolder = vi.fn()
  const load = vi.fn()
  server.answers.email_folders = folders
  const reply = { now: { ok: true } as object, sent: vi.fn(), wait: null as Promise<void> | null }
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
    reply.sent(JSON.parse(init.body))
    await reply.wait
    return { json: async () => reply.now }
  })
  const hook = await screenOf(() => {
    const [threads, setThreads] = useState([thread('t1'), thread('t2')])
    const [open, setOpen] = useState<Thread | null>(thread('t1'))
    const list = { threads, setThreads, load } as unknown as Parameters<typeof useInboxFolders>[0]['list']
    const [boxes] = useState([{ kind: 'personal', mailbox_id: 'p1', email_address: 'me@example.com' }] as never[])
    const m = useInboxFolders({ supabase: db, toast, boxes, scope: 'all', folder, setFolder, setOpen, list })
    return { ...m, threads, open, setOpen }
  })
  return { hook, toast, setFolder, load, reply }
}

it('an e-mail moves to a folder of its own mailbox; one opened meanwhile stays open', async () => {
  const { hook, toast, reply } = await inbox()
  await hook.does(m => m.moveThread('t1', 'f2'))
  expect(toast.mock.lastCall?.[0]).toContain('Emails can only move within their own mailbox')
  expect(reply.sent).not.toHaveBeenCalled()
  let moved = () => {}
  reply.wait = new Promise(done => (moved = done))
  let moving: unknown
  await hook.does(m => void (moving = m.moveThread('t1', 'f1')))
  await hook.does(m => m.setOpen(thread('t2')))
  await hook.does(async () => {
    moved()
    await moving
  })
  expect(hook.now.is.open?.id).toBe('t2')
  expect(hook.now.is.threads.map(t => t.id)).toEqual(['t2'])
  expect(toast).toHaveBeenLastCalledWith('Moved to Quotes')
  reply.now = { ok: false, error: 'Gmail is busy' }
  await hook.does(m => m.moveThread('t2', 'f1'))
  expect(hook.now.is.open?.id).toBe('t2')
  await hook.leave()
  const sent = await inbox('sent')
  await sent.hook.does(m => m.moveThread('t1', 'f1'))
  expect(sent.hook.now.is.open?.folder_id).toBe('f1')
  expect(sent.hook.now.is.threads[0].folder_id).toBe('f1')
  await sent.hook.leave()
})

it('a folder is made, renamed and deleted; a name that was refused stays to be corrected', async () => {
  const { hook, setFolder, load, reply, toast } = await inbox('f1')
  reply.now = { ok: false, error: 'This name exists' }
  await hook.does(m => m.setNewFolder({ name: ' Bids ', box: 's:m1' }))
  await hook.does(m => m.createFolder())
  expect(reply.sent).toHaveBeenLastCalledWith({ action: 'create', kind: 'shared', mailbox_id: 'm1', name: 'Bids' })
  expect(hook.now.is.newFolder).toEqual({ name: 'Bids', box: 's:m1' })
  reply.now = { ok: true, id: 'f9' }
  await hook.does(m => m.createFolder())
  expect(setFolder).toHaveBeenLastCalledWith('f9')
  await hook.does(m => m.setEditing({ id: 'f1', name: 'New' }))
  reply.now = { ok: false }
  await hook.does(m => m.renameFolder())
  expect(hook.now.is.editing).toEqual({ id: 'f1', name: 'New' })
  await hook.does(m => m.setEditing({ id: 'f1', name: ' ' }))
  await hook.does(m => m.renameFolder())
  expect(hook.now.is.editing).toBeNull()
  reply.now = { ok: true }
  await hook.does(m => m.deleteFolder('f1'))
  expect(setFolder).toHaveBeenLastCalledWith('inbox')
  expect(load).toHaveBeenCalled()
  expect(toast.mock.lastCall?.[0]).toContain('Folder deleted')
  const e = (id: string) => ({
    ...{ preventDefault: vi.fn(), dataTransfer: { types: ['text/x-byk-thread'], getData: () => id, dropEffect: '' } },
  })
  await hook.does(m => m.dropProps(null).onDragOver(e('t1') as never))
  expect(hook.now.is.dropOn).toBe('inbox')
  await hook.does(m => m.dropProps('f1').onDrop(e('t1') as never))
  expect(hook.now.is.dropOn).toBeNull()
  expect(reply.sent).toHaveBeenLastCalledWith({ action: 'move', thread_id: 't1', folder_id: 'f1' })
  await hook.leave()
})

const mona = {
  ...{ id: 'u1', full_name: 'Mona', username: 'mona', portal_role: 'stakeholder_user', function_ids: ['fn1'] },
  ...{ manager_id: null, is_active: true },
} as unknown as Person
const forms = async () => {
  const [flash, done, reload] = [vi.fn(), vi.fn(), vi.fn()]
  const post = vi.fn()
  const reply = { ok: true, body: { username: 'mona' } as object }
  vi.stubGlobal('fetch', async (_: string, init: { method: string; body: string }) => {
    post(init.method, JSON.parse(init.body))
    return { ok: reply.ok, json: async () => reply.body }
  })
  const viewer = { role: 'super_admin', companyType: 'customer' } as Viewer
  const userDepts = { u1: ['d1'] }
  const hook = await screenOf(() =>
    usePersonForms({ supabase: db, companyId: 'o1', viewer, userDepts, flash, done, reload }),
  )
  return { hook, flash, done, reload, post, reply }
}

it('a person is changed; what was not saved after the details is named', async () => {
  const { hook, flash, done, reload, post, reply } = await forms()
  await hook.does(m => m.openEdit(mona))
  expect(hook.now.is.formDepts).toEqual(['d1'])
  await hook.does(m => m.saveEdit())
  expect(done).toHaveBeenLastCalledWith('Saved')
  expect(post).not.toHaveBeenCalled() // same username and role
  const problems = async (change: (m: typeof hook.now.is) => void, answer: string, text: string) => {
    await hook.does(m => m.openEdit(mona))
    await hook.does(change)
    server.answers[answer] = refused
    await hook.does(m => m.saveEdit())
    delete server.answers[answer]
    expect(flash).toHaveBeenLastCalledWith(`${text}Not allowed`, false)
    expect(hook.now.is.editing).toBe(mona)
  }
  await problems(m => m.setFormFns([]), 'rpc.fn_user_set_functions', 'Details saved, but the function was not: ')
  await problems(m => m.set('manager_id', 'b'), 'rpc.fn_set_user_manager', 'Details saved, but the manager was not: ')
  expect(reload).toHaveBeenCalledTimes(2)
  await problems(() => {}, 'rpc.fn_user_update', '')
  expect(reload).toHaveBeenCalledTimes(2)
  reply.ok = false
  reply.body = { error: 'This username is taken' }
  await hook.does(m => m.set('username', 'omar'))
  await hook.does(m => m.saveEdit())
  expect(post).toHaveBeenLastCalledWith('PATCH', { user_id: 'u1', username: 'omar', portal_role: 'stakeholder_user' })
  expect(flash).toHaveBeenLastCalledWith('Details saved, but: This username is taken', false)
  await hook.leave()
})

it('a person is added at the place that was pressed, invited people get their login, and one is removed', async () => {
  const { hook, flash, done, post, reply } = await forms()
  await hook.does(m => m.openAdd({ deptId: 'd1', fnId: 'fn1' }))
  await hook.does(m => m.set('full_name', 'Omar'))
  reply.ok = false
  reply.body = {}
  await hook.does(m => m.addPerson())
  expect(flash).toHaveBeenLastCalledWith('Failed', false)
  expect(hook.now.is.adding).toBe(true)
  reply.ok = true
  reply.body = { username: 'omar' }
  await hook.does(m => m.addPerson())
  expect(post.mock.lastCall).toMatchObject([
    'POST',
    { organization_id: 'o1', full_name: 'Omar', id_type: 'NID', department_ids: ['d1'], function_ids: ['fn1'] },
  ])
  expect(hook.now.is.adding).toBe(false)
  await hook.does(m => m.openLogin({ id: 'i1', username: 'sara' } as Parameters<typeof m.openLogin>[0]))
  await hook.does(m => m.createInvitedLogin())
  expect(post.mock.lastCall?.[1]).toMatchObject({ invite_id: 'i1', username: 'sara' })
  await hook.does(m => m.setRemoving(mona))
  server.answers['rpc.fn_user_remove'] = refused
  await hook.does(m => m.confirmRemove())
  expect(hook.now.is.removing).toBe(mona)
  delete server.answers['rpc.fn_user_remove']
  await hook.does(m => m.confirmRemove())
  expect(done.mock.lastCall?.[0]).toContain('Mona removed')
  await hook.leave()
})
