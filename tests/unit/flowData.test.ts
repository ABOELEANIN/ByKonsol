// @vitest-environment jsdom
// What the workflow editor reads, and what it shows before there is a workflow.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import FlowEmpty from '@/features/flows/components/FlowEmpty'
import type { FlowB } from '@/features/flows/components/useFlowBuilder'
import { useFlowData } from '@/features/flows/components/useFlowData'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const windows = vi.hoisted(() => ({}) as Record<string, { onClose: () => void; onBuilt: () => Promise<void> }>)
vi.mock('@/features/flows/components/FlowAI', () => {
  const seen = (name: string) => (props: (typeof windows)[string]) => {
    windows[name] = props
    return null
  }
  return { GalleryDrawer: seen('gallery'), DescribeDrawer: seen('describe') }
})

const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
const db = () => server.db as unknown as Db
beforeEach(() => {
  server = fakeDb({
    workflow_nodes: [{ id: 'n1', kind: 'START' }],
    workflow_edges: [{ id: 'e1' }],
    phases: [{ id: 'p1', name: 'Customs', position: 1, steps: [{ id: 's1', name: 'Declare' }] }],
    templates: (call: { args?: unknown }) => (void call, { tenant_id: 'o1', name: 'Import' }),
    workflow_annotations: [{ id: 'a1', kind: 'NOTE' }],
    step_assignments: [{ step_id: 's1' }],
    departments: [{ id: 'd1', name: 'Customs' }],
    'rpc.fn_flow_validate': [{ node_id: 'n1', level: 'ERROR' }],
  })
})

it('reads the draft with the lists of its organization', async () => {
  const { now, leave } = await screenOf(() => useFlowData(db(), 't1'))
  expect(now.is.loading).toBe(false)
  expect(now.is.steps.map(s => s.id)).toEqual(['s1'])
  expect(now.is.phases).toEqual([{ id: 'p1', name: 'Customs', position: 1 }])
  expect([...now.is.assigned]).toEqual(['s1'])
  expect(now.is.depts).toHaveLength(1)
  expect(now.is.issues).toHaveLength(1)
  await leave()
})

it('a draft that could not be read again stays on the canvas', async () => {
  const { now, does, leave } = await screenOf(() => useFlowData(db(), 't1'))
  server.answers.workflow_nodes = NO
  await does(d => d.load())
  expect(now.is.why).toBe('Not allowed')
  expect(now.is.nodes).toHaveLength(1)
  server.answers.workflow_nodes = []
  await does(d => d.load())
  expect(now.is.why).toBe('')
  expect(now.is.nodes).toEqual([])
  await leave()
})

const empty = (o: object) => {
  const m = {
    ...{
      templateId: 't1',
      supabase: db(),
      steps: [{ id: 's1' }],
      load: vi.fn(),
      recentre: vi.fn(),
      onChanged: vi.fn(),
    },
    ...{ setShowGallery: vi.fn(), setShowDescribe: vi.fn(), run: vi.fn((ask: () => unknown) => ask()), ...o },
  }
  return { m, given: { m: m as unknown as FlowB } }
}

it('nobody is offered to create a workflow that is there but could not be read', async () => {
  const { m, given } = empty({ why: 'Not allowed' })
  const page = await partOf(FlowEmpty, given)
  expect(page.button('CREATE WORKFLOW')).toBeUndefined()
  await page.press('TRY AGAIN')
  expect(m.load).toHaveBeenCalled()
  await page.show(empty({ loading: true }).given)
  expect(page.text()).toContain('LOADING THE WORKFLOW')
  await page.show(empty({ start: { id: 'n1' } }).given)
  expect(page.text()).toBe('')
  await page.leave()
})

it('a template without one gets it empty, from a ready-made one, or from words', async () => {
  const { m, given } = empty({ showGallery: true, showDescribe: true })
  const page = await partOf(FlowEmpty, given)
  expect(page.text()).toContain('The 1 existing steps')
  await page.press('CREATE WORKFLOW')
  expect(server.last('rpc.fn_flow_init', 'call')).toEqual({ p_template: 't1' })
  await page.press('START FROM A READY-MADE ONE')
  await page.press('✨ DESCRIBE IT IN WORDS')
  for (const name of ['gallery', 'describe'])
    await act(async () => {
      windows[name]?.onClose()
      await windows[name]?.onBuilt()
    })
  expect(m.load).toHaveBeenCalledTimes(2)
  expect(m.recentre).toHaveBeenCalledTimes(2)
  expect(m.setShowGallery).toHaveBeenLastCalledWith(false)
  await page.leave()
})

it('phases that could not be read do not hide a new box, and the steps read before stay', async () => {
  const { now, does, leave } = await screenOf(() => useFlowData(db(), 't1'))
  server.answers.phases = NO
  server.answers.workflow_nodes = [{ id: 'n1' }, { id: 'n2' }]
  await does(d => d.load())
  expect(now.is.why).toBe('Not allowed')
  expect(now.is.nodes).toHaveLength(2)
  expect(now.is.steps.map(s => s.id)).toEqual(['s1'])
  expect([...now.is.assigned]).toEqual(['s1'])
  await leave()
})
