// @vitest-environment jsdom
// The windows around the workflow drawing: each closes only after its change was saved.
import { beforeEach, expect, it, vi } from 'vitest'
import FlowPanels from '@/features/flows/components/FlowPanels'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

type Given = Record<string, (...given: unknown[]) => unknown>
const windows = vi.hoisted(() => ({}) as Record<string, Record<string, (...given: unknown[]) => unknown>>)
const seen = vi.hoisted(() => (name: string) => ({
  [name]: (props: Record<string, (...given: unknown[]) => unknown>) => {
    windows[name] = props
    return null
  },
}))
vi.mock('next/navigation', () => ({ usePathname: () => '/x' }))
vi.mock('next/dynamic', () => ({ default: () => seen('FormBuilder').FormBuilder }))
vi.mock('@/features/flows/components/FlowDrawers', () => ({
  ...{ ...seen('AddDrawer'), ...seen('EdgeDrawer'), ...seen('NodeDrawer') },
}))
vi.mock('@/features/flows/components/FlowDebug', () => ({ ...seen('InspectDrawer'), ...seen('TestDrawer') }))
vi.mock('@/features/flows/components/FlowAI', () => ({
  ...{ ...seen('AiSettingsDrawer'), ...seen('DescribeDrawer'), ...seen('GalleryDrawer') },
}))

const pack = { id: 'pack', kind: 'TASK', step_id: 's1', config: {} }
const arrow = { id: 'e1', from_node: 'start', to_node: 'pack' }
let server: ReturnType<typeof fakeDb>
let saved: boolean
let m: Given
const setters = ['Adding', 'Editing', 'EdgeEdit', 'FormFor', 'ShowIssues', 'ShowGallery', 'ShowDescribe', 'ShowAi']
beforeEach(() => {
  server = fakeDb({ workflow_nodes: pack })
  saved = true
  m = Object.fromEntries([...setters, 'Testing', 'Inspect', 'ShowHistory'].map(name => [`set${name}`, vi.fn()]))
  for (const name of ['flash', 'load', 'rebuilt', 'loadReplay', 'refreshReplay', 'onChanged', 'checkpoint'])
    m[name] = vi.fn()
})
const opened = (open: object) => {
  const run = async (ask: () => PromiseLike<{ data: unknown }>) => {
    const { data } = await ask()
    return saved ? (data ?? true) : undefined
  }
  const lists = Object.fromEntries(
    'nodes edges steps phases depts fns issues allFields tplList kb'.split(' ').map(k => [k, []]),
  )
  const model = {
    ...{
      ...lists,
      fields: [],
      templateId: 'tpl',
      supabase: server.db,
      tpl: { tenant_id: 'org' },
      ai: null,
      busy: false,
    },
    ...{ rmap: { flow: {} }, stepOf: () => null, title: () => 'Pack', errors: 1, warns: 1, ro: false },
    ...{ nodeById: (id: string) => (id === 'pack' ? pack : undefined), run, ...m, ...open },
  }
  return partOf(FlowPanels, { m: model } as unknown as Parameters<typeof FlowPanels>[0])
}

it('a mistake opens its box', async () => {
  const issues = [
    { severity: 'ERROR', message: 'No department', node_id: 'pack' },
    { severity: 'WARN', message: 'No time limit', node_id: null },
  ]
  const part = await opened({ issues, showIssues: true })
  await part.unfold()
  expect(part.text()).toContain('CHECK · 1 MISTAKE · 1 WARNING')
  await part.press('OPEN')
  expect(m.setEditing).toHaveBeenCalledWith(pack)
  await part.press('CLOSE')
  expect(m.setShowIssues).toHaveBeenCalledWith(false)
  await part.leave()
})

it('a new box opens after it was added, the end does not', async () => {
  server.answers['rpc.fn_flow_add'] = 'pack'
  const slot = { x: 1, y: 2, after: 'start', branch: null, before: null }
  const part = await opened({ adding: { kind: 'TASK', slot } })
  await windows.AddDrawer.onAdd('TASK', ' Pack ', '')
  expect(server.last('rpc.fn_flow_add', 'call')).toMatchObject({ p_label: 'Pack', p_phase: null, p_after: 'start' })
  expect(m.setEditing).toHaveBeenCalledWith(pack)
  await windows.AddDrawer.onAdd('END', '', '')
  expect(m.setEditing).toHaveBeenCalledTimes(1)
  windows.AddDrawer.onClose()
  expect(m.setAdding).toHaveBeenLastCalledWith(null)
  await part.leave()
})

it('a box or an arrow that could not be changed keeps its window open', async () => {
  const part = await opened({ editing: pack, edgeEdit: arrow })
  saved = false
  await windows.NodeDrawer.onDelete()
  await windows.EdgeDrawer.onSave({ label: 'x' })
  await windows.EdgeDrawer.onBranch('NO')
  await windows.EdgeDrawer.onDelete()
  expect(m.setEditing).not.toHaveBeenCalled()
  expect(m.setEdgeEdit).not.toHaveBeenCalled()
  saved = true
  await windows.NodeDrawer.onDelete()
  expect(server.last('rpc.fn_flow_delete_node', 'call')).toEqual({ p_node: 'pack' })
  await windows.EdgeDrawer.onSave({ label: 'x' })
  await windows.EdgeDrawer.onBranch('NO')
  await windows.EdgeDrawer.onDelete()
  expect(m.setEditing).toHaveBeenCalledTimes(1)
  expect(m.setEdgeEdit).toHaveBeenCalledTimes(3)
  expect(server.writes()).toHaveLength(6)
  await windows.NodeDrawer.onSaved()
  expect(m.load).toHaveBeenCalledTimes(1)
  windows.NodeDrawer.onForm({ id: 's1' })
  expect(m.setFormFor).toHaveBeenCalledWith({ id: 's1' })
  windows.NodeDrawer.onClose()
  windows.EdgeDrawer.onClose()
  await part.leave()
})

it('the form, the ready-made workflows, a description, the AI settings and a test run each close by themselves', async () => {
  const part = await opened({
    ...{ formFor: { id: 's1', name: 'Pack' }, showGallery: true, showDescribe: true, showAi: true, testing: true },
  })
  windows.FormBuilder.onSaved(1)
  expect(m.flash).toHaveBeenLastCalledWith('Form saved · 1 field')
  windows.FormBuilder.onClose()
  expect(m.setFormFor).toHaveBeenCalledTimes(2)
  await windows.GalleryDrawer.onBuilt()
  expect(m.rebuilt).toHaveBeenLastCalledWith('Ready-made workflow added', true)
  await windows.DescribeDrawer.onBuilt()
  expect(m.rebuilt).toHaveBeenLastCalledWith('Drawn from your description', true)
  windows.GalleryDrawer.onClose()
  windows.DescribeDrawer.onClose()
  windows.AiSettingsDrawer.onClose()
  expect(m.setShowAi).toHaveBeenCalledWith(false)
  windows.TestDrawer.onStarted('run1')
  expect(m.loadReplay).toHaveBeenCalledWith(expect.objectContaining({ id: 'run1', is_test: true }))
  windows.TestDrawer.onClose()
  expect(m.setTesting).toHaveBeenCalledTimes(2)
  await part.leave()
})
