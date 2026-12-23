// @vitest-environment jsdom
// The chosen boxes of the workflow drawing: copy, paste, duplicate and delete.
import { beforeEach, expect, it, vi } from 'vitest'
import { useCanvasSelection } from '@/features/flows/components/canvas/useCanvasSelection'
import type { CanvasIn } from '@/features/flows/components/canvas/canvasIn'
import { CLIP, type Slot, type WNode } from '@/features/flows/components/flowShared'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const box = (id: string, kind: string, pos_x: number, pos_y: number) => ({ id, kind, pos_x, pos_y }) as WNode
const BOXES = [box('s', 'START', 0, 0), box('a', 'STEP', 100, 200), box('b', 'STEP', 300, 150)]
const flash = vi.fn()
const setSel = vi.fn()
const load = vi.fn(async () => {})
const checkpoint = vi.fn(async () => {})

async function selection(sel: string[], answers: Record<string, unknown> = {}, more: Partial<CanvasIn> = {}) {
  const { db, calls } = fakeDb(answers)
  const part = {
    ...{
      templateId: 't1',
      supabase: db,
      flash,
      sel: new Set(sel),
      setSel,
      setBusy: vi.fn(),
      load,
      checkpoint,
      ro: false,
    },
    edges: [{ from_node: 'a', to_node: 'b' }],
    nodeById: (id: string) => BOXES.find(b => b.id === id),
    run: async (fn: () => PromiseLike<{ data?: unknown }>) => (await fn()).data,
    ...more,
  }
  const middle = { x: 500, y: 400 } as Slot
  const { now } = await screenOf(() => useCanvasSelection(part as object as CanvasIn, () => middle))
  return { ...now.is, calls }
}
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

it('copies boxes without the start box, and pastes them in the middle of the window', async () => {
  expect((await selection(['s'])).copySel()).toBeNull()
  const s = await selection(['s', 'a', 'b'], { 'rpc.fn_flow_paste': ['n1', 'n2'] })
  expect(s.copySel()).toEqual({ ids: ['a', 'b'], x: 100, y: 150, from: 't1' })
  await s.paste()
  expect(s.calls[0].value).toEqual({ p_template: 't1', p_nodes: ['a', 'b'], p_dx: 400, p_dy: 150 })
  expect(setSel).toHaveBeenCalledWith(new Set(['n1', 'n2']))
  expect(flash).toHaveBeenLastCalledWith('Pasted 2 boxes with their forms and assignments', true)
})

it('says when there is nothing to paste, or no longer', async () => {
  const s = await selection([], { 'rpc.fn_flow_paste': [] })
  await s.paste()
  localStorage.setItem(CLIP, 'no json')
  await s.paste()
  expect(flash.mock.calls).toEqual(Array(2).fill(['Nothing copied yet: select boxes and press Ctrl+C', false]))
  await s.paste({ ids: ['gone'], x: 0, y: 0 })
  expect(flash).toHaveBeenLastCalledWith('The copied boxes no longer exist', false)
})

it('a duplicate lies a little beside its original', async () => {
  const s = await selection(['a'], { 'rpc.fn_flow_paste': ['n1'] })
  await s.duplicate()
  expect(s.calls[0].value).toMatchObject({ p_nodes: ['a'], p_dx: 60, p_dy: 60 })
  expect(flash).toHaveBeenLastCalledWith('Pasted 1 box with their forms and assignments', true)
})

it('deletes after a yes, can be undone, and stops at a refusal', async () => {
  const sure = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await (await selection(['a'])).deleteSel()
  await (await selection(['a'], {}, { ro: true })).deleteSel()
  await (await selection(['s'])).deleteSel()
  expect(sure).toHaveBeenCalledTimes(1)
  expect(checkpoint).not.toHaveBeenCalled()
  sure.mockReturnValue(true)
  const onChanged = vi.fn()
  const s = await selection(['s', 'a', 'b'], {}, { onChanged })
  await s.deleteSel()
  expect(s.calls.map(c => c.value)).toEqual([{ p_node: 'a' }, { p_node: 'b' }])
  expect(checkpoint).toHaveBeenCalledTimes(1)
  expect(onChanged).toHaveBeenCalledTimes(1)
  const refused = await selection(['a', 'b'], { 'rpc.fn_flow_delete_node': { error: { message: 'In use' } } })
  await refused.deleteSel()
  expect(refused.calls).toHaveLength(1)
  expect(flash).toHaveBeenLastCalledWith('In use', false)
  expect(load).toHaveBeenCalledTimes(2)
})

it('chooses everything that follows a box', async () => {
  ;(await selection(['a'])).selectBranch()
  expect(setSel).toHaveBeenCalledWith(new Set(['a', 'b']))
})
