// @vitest-environment jsdom
// The windows of the workflow builder: a new box, an arrow, ready-made and described workflows, the AI settings and a new template.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { AiSettingsDrawer, DescribeDrawer, GalleryDrawer, RECIPES } from '@/features/flows/components/FlowAI'
import { AddDrawer, EdgeDrawer } from '@/features/flows/components/FlowDrawers'
import NewTemplate from '@/features/flows/components/NewTemplate'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/x' }))

let server: ReturnType<typeof fakeDb>
let yes: boolean
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  yes = true
  vi.stubGlobal('confirm', () => yes)
  vi.clearAllMocks()
})
const refused = { error: { message: 'Not allowed' } }
type Part = Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
/** The select that has this choice. */
const choose = (part: Part, value: string) => {
  const list = [...part.at.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === value))
  part.at.querySelectorAll('[data-at]').forEach(e => e.removeAttribute('data-at'))
  list?.setAttribute('data-at', '')
  return part.type(value, '[data-at]')
}
const enter = (part: Part) =>
  act(async () => {
    const box = part.at.querySelector('input')
    box?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })

it('a new box needs a name, and ENTER adds it once', async () => {
  const onAdd = vi.fn()
  const phases = [{ id: 'p1', name: 'Plan' }] as Parameters<typeof AddDrawer>[0]['phases']
  const given = { kind: 'TASK', slot: { x: 0, y: 0 }, phases, busy: false, onClose: vi.fn(), onAdd }
  const props = given as unknown as Parameters<typeof AddDrawer>[0]
  const part = await partOf(AddDrawer, props)
  expect(part.button('ADD')?.disabled).toBe(true)
  await enter(part)
  expect(onAdd).not.toHaveBeenCalled()
  await part.type('Pack')
  await enter(part)
  expect(onAdd).toHaveBeenCalledWith('TASK', 'Pack', 'p1')
  await part.show({ ...props, busy: true })
  await enter(part)
  expect(onAdd).toHaveBeenCalledTimes(1)
  await part.leave()
})

const sorter = {
  id: 'r',
  kind: 'AI_ROUTER',
  config: { categories: [{ name: 'Hot' }, { name: 'Cold' }] },
}
const arrowOf = async (from: object, config: object = {}, more: object = {}) => {
  const onSave = vi.fn()
  const onBranch = vi.fn()
  const props = {
    ...{ e: { id: 'e', branch: null, config }, from, to: { id: 't' }, title: () => 'Box', readOnly: false },
    ...{ steps: [{ id: 's1', name: 'Pack' }], fields: [{ step_id: 's1', field_key: 'kg', label: 'Kg' }] },
    ...{ onClose: vi.fn(), onDelete: vi.fn(), onSave, onBranch, ...more },
  }
  const part = await partOf(EdgeDrawer, props as unknown as Parameters<typeof EdgeDrawer>[0])
  return { part, onSave, onBranch }
}

it('an arrow is saved with what was chosen for it', async () => {
  const { part, onSave } = await arrowOf({ id: 'a', kind: 'AI_WRITE' })
  await part.press('SAVE')
  expect(onSave).toHaveBeenLastCalledWith({})
  await choose(part, 'ELSE')
  await part.press('SAVE')
  expect(onSave).toHaveBeenLastCalledWith({ is_else: true })
  await choose(part, 'FALLBACK')
  await part.press('SAVE')
  expect(onSave).toHaveBeenLastCalledWith({ fallback: true })
  await part.leave()
})

it('an arrow with a rule that is not filled in cannot be saved: it would always be followed', async () => {
  const empty = { rules: [{ step_id: 's1', field_key: '', op: 'eq', value: '' }] }
  const { part, onSave } = await arrowOf({ id: 'a', kind: 'TASK' }, empty)
  expect(part.button('SAVE')?.disabled).toBe(true)
  await choose(part, 'kg')
  await part.press('SAVE')
  expect(onSave).toHaveBeenCalledWith({
    match: 'ALL',
    rules: [{ step_id: 's1', field_key: 'kg', op: 'eq', value: '' }],
  })
  await part.leave()
})

it('an arrow of an AI choice needs a category, one of a decision its answer', async () => {
  const none = await arrowOf({ id: 'r', kind: 'AI_ROUTER', config: {} })
  expect(none.part.button('SAVE')?.disabled).toBe(true)
  await none.part.leave()
  const { part, onSave } = await arrowOf(sorter)
  await choose(part, 'Cold')
  await part.press('SAVE')
  expect(onSave).toHaveBeenCalledWith({ category: 'Cold' })
  await part.leave()
  const decision = await arrowOf({ id: 'd', kind: 'DECISION' })
  await choose(decision.part, 'NO')
  await decision.part.press('SAVE')
  expect(decision.onBranch).toHaveBeenCalledWith('NO')
  await decision.part.leave()
  const reader = await arrowOf(sorter, { category: 'Hot' }, { readOnly: true })
  expect(reader.part.button('SAVE')).toBeUndefined()
  expect(reader.part.button('DELETE ARROW')).toBeUndefined()
  await reader.part.leave()
})

it('a ready-made workflow replaces the boxes only after the draft was kept', async () => {
  const onBuilt = vi.fn()
  const part = await partOf(GalleryDrawer, { templateId: 't', hasBoxes: true, onClose: vi.fn(), onBuilt })
  yes = false
  await part.press('REPLACE MY BOXES')
  expect(server.calls).toHaveLength(0)
  yes = true
  server.answers['rpc.fn_flow_save_point'] = refused
  await part.press('REPLACE MY BOXES')
  expect(part.text()).toContain('Not allowed')
  expect(server.last('rpc.fn_flow_build', 'call')).toBeUndefined()
  delete server.answers['rpc.fn_flow_save_point']
  await part.press('REPLACE MY BOXES')
  expect(server.last('rpc.fn_flow_build', 'call')).toMatchObject({ p_template: 't', p_replace: true })
  expect(onBuilt).toHaveBeenCalledTimes(1)
  server.answers['rpc.fn_flow_build'] = refused
  await part.press('ADD BELOW MY BOXES')
  expect(server.last('rpc.fn_flow_build', 'call')).toMatchObject({ p_replace: false })
  expect(onBuilt).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('a described workflow is drafted first and drawn when asked', async () => {
  const onBuilt = vi.fn()
  const replies: unknown[] = [
    { ok: false, error: 'The AI is busy' },
    { ok: true, spec: { summary: 'pay', nodes: [{ kind: 'START' }, { kind: 'odd', label: 'Pay' }], edges: [{}] } },
  ]
  vi.stubGlobal('fetch', async () => ({ json: async () => replies.shift() }))
  const part = await partOf(DescribeDrawer, {
    ...{ templateId: 't', hasBoxes: false, connected: true, onClose: vi.fn(), onBuilt },
  })
  expect(part.button('✨ DRAFT IT')?.disabled).toBe(true)
  await part.type('Pay the supplier')
  await part.press('✨ DRAFT IT')
  expect(part.text()).toContain('The AI is busy')
  await part.press('✨ DRAFT IT')
  expect(part.text()).toContain('DRAFT · PAY')
  expect(part.text()).toContain('2 BOXES · 1 ARROWS')
  await part.press('DRAW IT')
  expect(server.last('rpc.fn_flow_save_point', 'call')).toBeUndefined() // there was nothing to keep
  expect(onBuilt).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('the AI settings: a model being typed stays while a document is saved', async () => {
  const doc = { id: 'k1', title: 'Refunds', content: 'x'.repeat(2000), updated_at: '' }
  server.answers['rpc.fn_flow_ai_status'] = { connected: true, model: 'one', can_set: true }
  server.answers.workflow_knowledge = [doc]
  server.answers['workflow_knowledge.update'] = [{ id: 'k1' }]
  const onChanged = vi.fn()
  const part = await partOf(AiSettingsDrawer, { company: 'o1', onClose: vi.fn(), onChanged })
  const model = '[placeholder^="claude-"]'
  expect(part.button('SAVE')?.disabled).toBe(true)
  await part.type('two', model)
  await part.press('EDIT')
  await part.type('Refund policy', '[placeholder^="Title"]')
  await part.press('SAVE DOCUMENT')
  expect(server.last('workflow_knowledge', 'update')).toMatchObject({ title: 'Refund policy', tenant_id: 'o1' })
  expect(part.at.querySelector<HTMLInputElement>(model)?.value).toBe('two')
  await part.press('SAVE')
  expect(server.last('rpc.fn_set_ai_key', 'call')).toEqual({ p_key: null, p_model: 'two' })
  yes = false
  await part.press('REMOVE KEY')
  await part.press('DELETE')
  expect(server.last('workflow_knowledge', 'delete')).toBeUndefined()
  expect(server.calls.filter(c => c.on === 'rpc.fn_set_ai_key')).toHaveLength(1)
  yes = true
  await part.press('REMOVE KEY')
  expect(server.last('rpc.fn_set_ai_key', 'call')).toMatchObject({ p_key: '' })
  server.answers['workflow_knowledge.delete'] = refused
  const before = onChanged.mock.calls.length
  await part.press('DELETE')
  expect(part.text()).toContain('Not allowed')
  expect(onChanged).toHaveBeenCalledTimes(before)
  await part.leave()
})

const templates = [
  { id: 't1', name: 'Sea', tenant_id: 'o1', is_default: false, module_code: 'FIN', company: 'Delta' },
  { id: 't2', name: 'Air', tenant_id: 'o2', is_default: true, module_code: 'LOU', company: 'Omega' },
  { id: 't3', name: 'Road', tenant_id: 'o2', is_default: false, module_code: 'LOU', company: 'Omega' },
]
const newTemplate = async () => {
  const part = await partOf(NewTemplate, {
    companies: [{ id: 'o1', name: 'Delta', company_type: 'customer', is_platform: false }],
    modules: [
      { id: 'm1', code: 'FIN', name: 'Inbound' },
      { id: 'm2', code: 'LOU', name: 'Outbound' },
    ],
    ...{ templates, myCompany: 'o1', isPlatformAdmin: false },
  })
  await part.press('+ NEW TEMPLATE')
  return part
}
const NAME = '[placeholder^="e.g. Standard"]'
const nameOf = (part: Part) => part.at.querySelector<HTMLInputElement>(NAME)?.value
const start = (part: Part, name: string) =>
  part.press([...part.at.querySelectorAll('button')].find(b => b.textContent?.startsWith(name))!.textContent!)

it('a copied template proposes its name, follows another choice, and leaves a typed name alone', async () => {
  const part = await newTemplate()
  await start(part, 'Copy a template')
  expect(part.text()).not.toContain('LOU · Road') // of another organization and not a standard one
  await choose(part, 't1')
  expect(nameOf(part)).toBe('Sea (copy)')
  await choose(part, 't2')
  expect(nameOf(part)).toBe('Air (copy)')
  await part.type('Mine', NAME)
  await choose(part, 't1')
  expect(nameOf(part)).toBe('Mine')
  server.answers['rpc.fn_template_create'] = refused
  await part.press('CREATE AND OPEN')
  expect(part.text()).toContain('Not allowed')
  expect(router.push).not.toHaveBeenCalled()
  server.answers['rpc.fn_template_create'] = 'new'
  await part.press('CREATE AND OPEN')
  expect(server.last('rpc.fn_template_create', 'call')).toMatchObject({
    ...{ p_company: 'o1', p_module: 'm1', p_name: 'Mine', p_copy_from: 't1' },
  })
  expect(router.push).toHaveBeenCalledWith('/templates/new')
  await part.leave()
})

it('a new template whose ready-made workflow was refused stays in the list, with the reason', async () => {
  const part = await newTemplate()
  await start(part, 'Ready-made workflow')
  await choose(part, RECIPES[1].id)
  expect(nameOf(part)).toBe(RECIPES[1].name)
  expect(part.button('CREATE AND OPEN')?.disabled).toBe(true) // no module yet
  await choose(part, 'm1')
  server.answers['rpc.fn_template_create'] = 'new'
  server.answers['rpc.fn_flow_build'] = refused
  await part.press('CREATE AND OPEN')
  expect(part.text()).toContain('Not allowed')
  expect(router.push).not.toHaveBeenCalled()
  expect(router.refresh).toHaveBeenCalled()
  await part.leave()
})
