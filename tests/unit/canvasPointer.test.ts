// @vitest-environment jsdom
// The mouse on the workflow drawing: notes and boxes are moved, boxes chosen with a rectangle, arrows drawn.
import { useState, type PointerEvent } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { CanvasIn } from '@/features/flows/components/canvas/canvasIn'
import { useCanvasPointer } from '@/features/flows/components/canvas/useCanvasPointer'
import type { Ann, Drag, WNode } from '@/features/flows/components/flowShared'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const boxes = [
  { id: 'start', kind: 'START', pos_x: 0, pos_y: 0 },
  { id: 'pack', kind: 'TASK', pos_x: 400, pos_y: 100 },
  { id: 'ship', kind: 'TASK', pos_x: 400, pos_y: 400 },
] as WNode[]
const folder = { id: 'folder', kind: 'GROUP', node_ids: ['pack', 'ship'], pos_x: 0, pos_y: 0 } as unknown as Ann
const note = { id: 'note', kind: 'NOTE', node_ids: [], pos_x: 50, pos_y: 60 } as unknown as Ann
const at = (x: number, y: number, more = {}) =>
  ({ button: 0, clientX: x, clientY: y, pointerId: 1, stopPropagation: () => {}, ...more }) as unknown as PointerEvent

let server: ReturnType<typeof fakeDb>
const spies = { load: vi.fn(async () => {}), flash: vi.fn(), setAdding: vi.fn(), setEditing: vi.fn(), toggle: vi.fn() }
const under = (id: string | null) => {
  const found = document.createElement('div')
  if (id) found.dataset.node = id
  document.elementsFromPoint = () => [found]
}
beforeEach(() => {
  server = fakeDb()
  Object.values(spies).forEach(spy => spy.mockClear())
  under(null)
})

const canvas = (given: Partial<CanvasIn> = {}) =>
  screenOf(() => {
    const [nodes, setNodes] = useState(boxes)
    const [notes, setNotes] = useState([note, folder])
    const [sel, setSel] = useState(new Set<string>())
    const [marquee, setMarquee] = useState<CanvasIn['marquee']>(null)
    const [linkTo, setLinkTo] = useState<unknown>(null)
    const [hover, setHover] = useState<string | null>(null)
    const [pan, setPan] = useState({ x: 0, y: 0 })
    const [drag] = useState<{ current: Drag | null }>({ current: null })
    const pointer = useCanvasPointer(
      {
        ...{ templateId: 'tpl', supabase: server.db, zoom: 2, boxRef: { current: null }, ro: false, replay: null },
        ...{
          nodes,
          setNodes,
          notes,
          setNotes,
          sel,
          setSel,
          marquee,
          setMarquee,
          setLinkTo,
          setHover,
          pan,
          setPan,
          drag,
        },
        ...{ nodeById: (id: string) => nodes.find(n => n.id === id), visible: nodes, ...spies },
        ...{
          gnodes: { 'g:folder': { ann: folder } },
          checkpoint: async () => {},
          run: (what: () => unknown) => what(),
        },
        ...given,
      } as unknown as CanvasIn,
      (x, y) => ({ x: x / 2, y: y / 2 }),
      spies.toggle,
    )
    return { ...pointer, nodes, notes, sel, marquee, linkTo, hover, pan }
  })
type Canvas = Awaited<ReturnType<typeof canvas>>
const drags = async ({ does }: Canvas, take: (c: Canvas['now']['is']) => void, x: number, y: number, more = {}) => {
  await does(take)
  await does(c => c.onMove(at(x, y, more)))
  await does(c => c.onUp(at(x, y, more)))
}
const placeOf = (list: { id: string; pos_x: number; pos_y: number }[], id: string) => {
  const found = list.find(x => x.id === id)
  return [found?.pos_x, found?.pos_y]
}

it('a note goes where it is dragged, in steps of ten, and its place is saved', async () => {
  const screen = await canvas()
  await drags(screen, c => c.onDown(at(100, 100), 'note', 'note'), 147, 100)
  expect(placeOf(screen.now.is.notes, 'note')).toEqual([70, 60])
  expect(server.calls.filter(c => c.verb === 'update')).toMatchObject([{ value: { pos_x: 70, pos_y: 60 } }])
  await screen.leave()
})

it('a folder takes its boxes along; a place that was refused is shown as it really is', async () => {
  const screen = await canvas()
  server.answers['workflow_nodes.update'] = { error: { message: 'This version is published' } }
  await drags(screen, c => c.onDown(at(0, 0), 'group', 'folder'), 20, 40)
  expect(placeOf(screen.now.is.nodes, 'pack')).toEqual([410, 120])
  expect(placeOf(screen.now.is.nodes, 'ship')).toEqual([410, 420])
  expect(placeOf(screen.now.is.nodes, 'start')).toEqual([0, 0])
  expect(spies.flash).toHaveBeenCalledWith('This version is published', false)
  expect(spies.load).toHaveBeenCalledTimes(1)
  await screen.leave()
})

it('a rectangle drawn with SHIFT chooses the boxes it touches, never the start', async () => {
  const screen = await canvas()
  await screen.does(c => c.onDown(at(-400, -400, { shiftKey: true }), 'pan'))
  await screen.does(c => c.onMove(at(900, 300)))
  expect(screen.now.is.marquee).toEqual({ a: { x: -200, y: -200 }, b: { x: 450, y: 150 } })
  await screen.does(c => c.onUp(at(900, 300)))
  expect([...screen.now.is.sel]).toEqual(['pack'])
  expect(screen.now.is.marquee).toBeNull()
  await screen.does(c => c.onDown(at(0, 0), 'pan'))
  await screen.does(c => c.onUp(at(0, 0))) // a click beside the boxes chooses none
  expect(screen.now.is.sel.size).toBe(0)
  await screen.leave()
})

it('an arrow joins two boxes; one that ends beside them asks for a new box there', async () => {
  const screen = await canvas()
  under('ship')
  await screen.does(c => c.onDown(at(0, 0), 'link', 'pack', 'YES'))
  await screen.does(c => c.onMove(at(300, 200)))
  expect(screen.now.is.hover).toBe('ship')
  expect(screen.now.is.linkTo).toEqual({ x: 150, y: 100 })
  await screen.does(c => c.onUp(at(300, 200)))
  expect(server.last('workflow_edges', 'insert')).toEqual({
    ...{ template_id: 'tpl', from_node: 'pack', to_node: 'ship', branch: 'YES' },
  })
  expect(screen.now.is.linkTo).toBeNull()
  under(null)
  await drags(screen, c => c.onDown(at(0, 0), 'link', 'pack'), 300, 201)
  expect(spies.setAdding).toHaveBeenCalledWith({
    kind: 'TASK',
    slot: { after: 'pack', branch: null, before: null, x: 150, y: 101 },
  })
  await screen.leave()
})

it('a click opens a box or a folder; with CTRL it is added to the choice and taken out again', async () => {
  const screen = await canvas()
  const click = async (id: string, more = {}) => {
    await screen.does(c => c.onDown(at(0, 0, more), 'node', id))
    await screen.does(c => c.onUp(at(0, 0, more)))
  }
  await click('pack', { ctrlKey: true })
  expect([...screen.now.is.sel]).toEqual(['pack'])
  await click('pack', { ctrlKey: true })
  expect(screen.now.is.sel.size).toBe(0)
  await click('pack')
  expect(spies.setEditing).toHaveBeenCalledWith(boxes[1])
  await click('g:folder')
  expect(spies.toggle).toHaveBeenCalledWith(folder)
  await screen.leave()
})

it('a gesture of the browser changes nothing; a published version is only looked at', async () => {
  const screen = await canvas()
  await screen.does(c => c.onDown(at(0, 0), 'node', 'pack'))
  await screen.does(c => c.onMove(at(80, 0)))
  await screen.does(c => c.onCancel())
  expect(spies.load).toHaveBeenCalledTimes(1)
  expect(server.writes()).toEqual([])
  await screen.leave()

  const published = await canvas({ ro: true })
  await drags(published, c => c.onDown(at(0, 0), 'note', 'note'), 80, 0)
  await drags(published, c => c.onDown(at(0, 0), 'node', 'pack'), 80, 0)
  expect(placeOf(published.now.is.nodes, 'pack')).toEqual([400, 100])
  await drags(published, c => c.onDown(at(0, 0), 'pan'), 80, 30)
  expect(published.now.is.pan).toEqual({ x: 80, y: 30 })
  expect(server.writes()).toEqual([])
  await published.leave()
})
