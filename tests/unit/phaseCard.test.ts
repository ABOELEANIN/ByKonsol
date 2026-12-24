// @vitest-environment jsdom
// One phase of a process template: open or folded, and where a dragged phase or step is dropped.
import { act } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import PhaseCard from '@/features/flows/components/PhaseCard'
import type { Phase } from '@/features/flows/components/TemplateEditorParts'
import type { TplEditor } from '@/features/flows/hooks/useTemplateEditor'
import { partOf } from './support/part'

vi.mock('@/features/flows/components/PhaseEditForm', () => ({ default: () => 'EDITING THE PHASE' }))
vi.mock('@/features/flows/components/PhaseHeader', () => ({ default: () => 'HEAD' }))
vi.mock('@/features/flows/components/PhaseStep', () => ({
  default: (p: { step: { name: string } }) => `STEP ${p.step.name};`,
}))
vi.mock('@/features/flows/components/StepAddForm', () => ({ default: () => 'NEW STEP' }))

const PHASE = {
  ...{ id: 'p1', name: 'Customs', position: 1 },
  steps: [
    { id: 's2', name: 'Release', position: 2 },
    { id: 's1', name: 'Declare', position: 1 },
  ],
} as unknown as Phase
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const show = async (given: object) => {
  const m = {
    ...{ accent: 'red', editingPhaseId: null, addingStepToPhase: null, collapsed: new Set(), btnGhost: {} },
    ...{ dragPhase: null, dragStep: null, dropHint: null, setDropHint: vi.fn(), startAddStep: vi.fn() },
    ...{ dropPhaseOn: vi.fn(), placeStep: vi.fn(), endDrag: vi.fn(), ...given },
  }
  page = await partOf(PhaseCard, { m: m as unknown as TplEditor, phase: PHASE, pi: 0 })
  return m
}
const card = () => page.at.firstElementChild as HTMLElement
const body = () => card().children[1] as HTMLElement
/** Whether the browser may drop here: only then the page stops the event. */
const drag = async (at: HTMLElement, type: 'dragover' | 'drop') => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  await act(async () => void at.dispatchEvent(event))
  return event.defaultPrevented
}
afterEach(() => page.leave())

it('shows its steps in order and adds one', async () => {
  const m = await show({})
  expect(page.text()).toContain('STEP Declare;STEP Release;')
  await page.press('+ ADD STEP')
  expect(m.startAddStep).toHaveBeenCalledWith('p1')
  expect(await drag(card(), 'dragover')).toBe(false)
})

it('a folded phase opens while it is edited or gets a step', async () => {
  const collapsed = new Set(['p1'])
  await show({ collapsed })
  expect(page.text()).toBe('HEAD')
  await page.leave()
  await show({ collapsed, editingPhaseId: 'p1' })
  expect(page.text()).toContain('EDITING THE PHASE')
  expect(page.text()).toContain('STEP Declare;')
  await page.leave()
  await show({ collapsed, addingStepToPhase: 'p1' })
  expect(page.text()).toContain('NEW STEP')
})

it('another phase is dropped before it, never itself', async () => {
  const m = await show({ dragPhase: 'p2' })
  expect(await drag(card(), 'dragover')).toBe(true)
  expect(m.setDropHint).toHaveBeenLastCalledWith('p:p1')
  await drag(card(), 'drop')
  expect(m.dropPhaseOn).toHaveBeenCalledWith('p1')
  expect(m.endDrag).toHaveBeenCalledTimes(1)
  await page.leave()
  await show({ dragPhase: 'p1' })
  expect(await drag(card(), 'dragover')).toBe(false)
  expect(card().style.opacity).toBe('0.45')
})

it('a step is dropped at the end, once, also in a folded phase', async () => {
  const dragStep = { id: 's9' }
  const m = await show({ dragStep, dropHint: 'end:p1' })
  expect(await drag(body(), 'dragover')).toBe(true)
  await drag(body(), 'drop')
  expect(m.placeStep.mock.calls).toEqual([['s9', 'p1', null]])
  await page.leave()
  const between = await show({ dragStep, dropHint: 's:s1' })
  await drag(body(), 'dragover')
  expect(between.setDropHint).not.toHaveBeenCalled()
  await drag(body(), 'drop')
  expect(between.placeStep).not.toHaveBeenCalled()
  await page.leave()
  const folded = await show({ dragStep, collapsed: new Set(['p1']) })
  await drag(card(), 'dragover')
  expect(folded.setDropHint).toHaveBeenLastCalledWith('end:p1')
  await drag(card(), 'drop')
  expect(folded.placeStep.mock.calls).toEqual([['s9', 'p1', null]])
})
