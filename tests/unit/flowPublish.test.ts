// @vitest-environment jsdom
// The buttons above the workflow drawing: check, publish, go back, start a run and the speed of the boxes.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useFlowPublish } from '@/features/flows/components/useFlowPublish'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const { router } = vi.hoisted(() => ({ router: { push: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const flash = vi.fn()
const said = () => flash.mock.lastCall
const asks = { confirm: vi.fn(() => true), prompt: vi.fn((): string | null => '') }
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('confirm', asks.confirm)
  vi.stubGlobal('prompt', asks.prompt)
})
afterEach(() => vi.unstubAllGlobals())
const NO = { error: { message: 'Not allowed' } }

async function buttons(given: Record<string, unknown> = {}) {
  const fake = fakeDb(given)
  // the change itself, as the drawing runs it: the answer, or null after a refusal
  const run = vi.fn(async (work: () => PromiseLike<{ data: unknown }>, _done?: string) => (await work()).data ?? null)
  const nodes = [
    { id: 'n1', key: 'a', kind: 'STEP' },
    { id: 'n2', key: 'b', kind: 'STEP' },
  ]
  const p = { supabase: fake.db as unknown as Db, templateId: 'flow', nodes, setIssues: vi.fn(), flash, run }
  const asked = (name: string) => fake.calls.filter(c => c.on === `rpc.${name}`)
  return { ...(await screenOf(() => useFlowPublish(p as never))), asked, answers: fake.answers }
}

it('a workflow with mistakes is not published; warnings do not stop it', async () => {
  const { now, does, asked, answers } = await buttons({ 'rpc.fn_flow_validate': NO, 'rpc.fn_flow_publish': 4 })
  await does(h => h.publish())
  expect(said()).toEqual(['Not allowed', false])
  expect(now.is.showIssues).toBe(false)
  answers['rpc.fn_flow_validate'] = [{ severity: 'ERROR' }]
  await does(h => h.publish())
  expect(said()).toEqual(['Fix the mistakes marked in red first', false])
  expect(now.is.showIssues).toBe(true)
  expect(asked('fn_flow_publish')).toHaveLength(0)
  answers['rpc.fn_flow_validate'] = [{ severity: 'WARNING' }]
  await does(h => h.publish())
  expect(said()?.[0]).toBe('Published as version 4. New runs use it from now on.')
})

it('changes are thrown away only after a yes', async () => {
  const { does, asked } = await buttons()
  asks.confirm.mockReturnValueOnce(false)
  await does(h => h.discard())
  expect(asked('fn_flow_discard')).toHaveLength(0)
  await does(h => h.discard())
  expect(asked('fn_flow_discard')).toHaveLength(1)
})

it('a run asks for the mode of transport and the order, and opens its shipment', async () => {
  const { does, asked, answers } = await buttons({ 'rpc.fn_flow_start_manual': NO })
  asks.prompt.mockReturnValueOnce(null)
  await does(h => h.startRun())
  asks.prompt.mockReturnValueOnce('OFCL').mockReturnValueOnce(null)
  await does(h => h.startRun())
  expect(asked('fn_flow_start_manual')).toHaveLength(0)
  await does(h => h.startRun())
  expect(said()).toEqual(['Not allowed', false])
  expect(router.push).not.toHaveBeenCalled()
  answers['rpc.fn_flow_start_manual'] = 's1'
  asks.prompt.mockReturnValueOnce('OLCL').mockReturnValueOnce('PO-1')
  await does(h => h.startRun())
  const sent = { p_template: 'flow', p_order: 'PO-1', p_mode: 'OLCL' }
  expect(asked('fn_flow_start_manual').at(-1)?.value).toEqual(sent)
  expect(router.push).toHaveBeenCalledWith('/shipments/s1')
})

it('SPEED shows the hours of each box, and hides them when pressed again', async () => {
  const { now, does, answers } = await buttons({ 'rpc.fn_flow_stats': NO })
  await does(h => h.toggleSpeed())
  expect(now.is.speed).toBeNull()
  answers['rpc.fn_flow_stats'] = []
  await does(h => h.toggleSpeed())
  expect(said()?.[0]).toContain('No runs yet')
  await does(h => h.toggleSpeed())
  expect(now.is.speed).toBeNull()
  answers['rpc.fn_flow_stats'] = [{ step_key: 'b', avg_hours: 9, runs: '2', running: '1' }]
  await does(h => h.toggleSpeed())
  expect(now.is.speed).toEqual({ b: { avg: 9, runs: 2, running: 1 } })
})
