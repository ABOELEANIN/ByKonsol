// @vitest-environment jsdom
// Trying a workflow: start a test run, answer a box, let the AI act or not, keep an output, and look at what happened.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RunRow } from '@/features/flows/components/FlowDebug'
import { InspectDrawer, RunPicker, TestDrawer, dur } from '@/features/flows/components/FlowDebug'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

type Inspected = Parameters<typeof InspectDrawer>[0]
let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
})
afterEach(() => vi.unstubAllGlobals())

const refused = { error: { message: 'Only an administrator can do this' } }
const run: RunRow = {
  ...{ id: 'run', reference: 'TEST-1', is_test: true, flow_status: 'RUNNING' },
  ...{ flow_version: 0, created_at: '2026-12-24T08:00:00Z', done: 1, total: 3 },
}
const box = (kind: string, config = {}) => ({ id: 'n1', kind, step_id: 's1', config }) as unknown as Inspected['node']
const row = (status: string, data: unknown = null, outcome: string | null = null) =>
  ({
    ...{ node_id: 'n1', status, outcome, attempts: 1, last_error: null, data },
    ...{ entered_at: '2026-12-24T08:00:00Z', done_at: '2026-12-24T08:01:00Z' },
  }) as Inspected['row']
const field = (key: string, type = 'SHORT_TEXT') =>
  ({ step_id: 's1', field_key: key, field_type: type }) as unknown as Inspected['fields'][number]
const inspect = (given: Partial<Inspected>) =>
  partOf(InspectDrawer, {
    ...{ run, node: box('TASK'), runNodeId: 'n1', fields: [], title: 'Pack', canPin: true },
    ...{ onClose: vi.fn(), onChanged: vi.fn(), ...given },
  })

it.each([
  [0.4, '<1s'],
  [42, '42s'],
  [600, '10m'],
  [5400, '1.5h'],
  [216000, '2.5d'],
])('%s seconds are shown as %s', (seconds, text) => {
  const start = new Date('2026-12-24T08:00:00Z').getTime()
  expect(dur(new Date(start).toISOString(), new Date(start + seconds * 1000).toISOString())).toBe(text)
})
it('a box that did not start has no time', () => expect(dur(null)).toBe(''))

it('starts a test run with the answers chosen, not with data that cannot be read', async () => {
  const onStarted = vi.fn()
  const nodes = [box('DECISION'), { ...box('TASK'), id: 'n2' }]
  const part = await partOf(TestDrawer, {
    ...{ templateId: 'tpl', nodes, title: () => 'Is it urgent?', onClose: vi.fn(), onStarted },
    start: box('START', { sample: { reference: 'PO-7' } }),
  })
  await part.type('{ not json')
  await part.press('▶ RUN THE TEST')
  expect(part.text()).toContain('The sample data must be valid JSON')
  expect(server.calls).toHaveLength(0)

  await part.type('{"reference":"PO-8"}')
  await part.press('NO')
  await part.press('Skip waiting times')
  await part.press('Really call outside tools')
  server.answers['rpc.fn_flow_test_start'] = refused
  await part.press('▶ RUN THE TEST')
  expect(part.text()).toContain('Only an administrator can do this')
  expect(onStarted).not.toHaveBeenCalled()

  server.answers['rpc.fn_flow_test_start'] = 'new-run'
  await part.press('▶ RUN THE TEST')
  expect(onStarted).toHaveBeenCalledWith('new-run')
  expect(server.last('rpc.fn_flow_test_start', 'call')).toEqual({
    p_template: 'tpl',
    p_payload: { reference: 'PO-8' },
    p_opts: { auto: true, skip_waits: false, live_calls: true, answers: { n1: 'NO' } },
  })
  await part.leave()
})

it('answers a task with its form, and only a form that can be read', async () => {
  const onChanged = vi.fn()
  const part = await inspect({
    ...{ row: row('ACTIVE'), fields: [field('weight'), field('photo', 'FILE_UPLOAD')], onChanged },
  })
  expect(part.at.querySelector('textarea')?.value).toBe('{\n  "weight": ""\n}')
  await part.type('weight 12')
  await part.press('MARK DONE')
  expect(part.text()).toContain('Form data must be valid JSON')
  await part.type('{"weight":12}')
  server.answers['rpc.fn_flow_test_answer'] = refused
  await part.press('MARK DONE')
  expect(part.text()).toContain('Only an administrator can do this')
  expect(onChanged).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_flow_test_answer']
  await part.press('MARK DONE')
  expect(server.last('rpc.fn_flow_test_answer', 'call')).toEqual({
    ...{ p_ship: 'run', p_node: 'n1', p_outcome: null, p_data: { weight: 12 } },
  })
  expect(onChanged).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('a real run is only looked at: nobody answers it here', async () => {
  const part = await inspect({ run: { ...run, is_test: false }, row: row('ACTIVE') })
  expect(part.button('MARK DONE')).toBeUndefined()
  await part.leave()
})

it('the AI asks before it acts: allowed, refused, and a decision that was not saved', async () => {
  const onChanged = vi.fn()
  const pending = { summary: 'Send an e-mail to the carrier', input: { to: 'carrier' } }
  const part = await inspect({ node: box('AI_AGENT'), row: row('WAITING', { pending }), onChanged })
  expect(part.text()).toContain('Send an e-mail to the carrier')
  server.answers['rpc.fn_flow_ai_decide'] = refused
  await part.press('ALLOW')
  expect(part.text()).toContain('Only an administrator can do this')
  expect(onChanged).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_flow_ai_decide']
  await part.press('ALLOW')
  expect(part.text()).toContain('Allowed · the AI carries on')
  await part.press('REFUSE')
  expect(part.text()).toContain('Refused · the AI was told')
  expect(server.last('rpc.fn_flow_ai_decide', 'call')).toMatchObject({ p_approve: false })
  expect(onChanged).toHaveBeenCalledTimes(2)
  await part.leave()
})

it.each([
  ['TASK', { form: { weight: 12 }, outcome: 'YES' }, { p_data: { weight: 12 }, p_outcome: 'YES' }],
  ['WEBHOOK', { status: 200, dry_run: true }, { p_data: { status: 200 }, p_outcome: null }],
  ['DECISION', { outcome: 'NO' }, { p_data: null, p_outcome: 'NO' }],
])('keeps what a box %s gave for the next test runs', async (kind, output, kept) => {
  const onChanged = vi.fn()
  const part = await inspect({ node: box(kind), row: row('DONE', { output }), onChanged })
  server.answers['rpc.fn_flow_pin'] = refused
  await part.press('📌 PIN THIS OUTPUT')
  expect(part.text()).toContain('Only an administrator can do this')
  delete server.answers['rpc.fn_flow_pin']
  await part.press('📌 PIN THIS OUTPUT')
  expect(server.last('rpc.fn_flow_pin', 'call')).toEqual({ p_node: 'n1', ...kept })
  expect(onChanged).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('a kept output is let go', async () => {
  const part = await inspect({ node: box('TASK', { pin: { outcome: null, data: { weight: 1 } } }), row: row('DONE') })
  expect(part.text()).toContain('PINNED OUTPUT')
  await part.press('UNPIN')
  expect(server.last('rpc.fn_flow_pin', 'call')).toEqual({ p_node: 'n1', p_data: null, p_outcome: null })
  await part.leave()
})

it('what happened that cannot be read is told, and read again', async () => {
  server.answers.workflow_events = { error: { message: 'Failed to fetch' } }
  const part = await inspect({ row: row('DONE') })
  expect(part.at.querySelector('[role=alert]')?.textContent).toContain('TRY AGAIN')
  server.answers.workflow_events = [{ kind: 'STEP_DONE', detail: { note: 'by hand' }, at: '2026-12-24T08:01:00Z' }]
  await part.press('TRY AGAIN')
  expect(part.at.querySelector('[role=alert]')).toBeNull()
  expect(part.text()).toContain('step done')
  expect(part.text()).toContain('by hand')
  await part.leave()
})

it('the list of runs: a test run is deleted after a yes, a refusal is told', async () => {
  const onPick = vi.fn()
  vi.stubGlobal('confirm', () => false)
  server.answers['rpc.fn_flow_runs'] = [
    run,
    { ...run, id: 'real', reference: 'IMP-1', is_test: false, flow_version: 3 },
  ]
  const part = await partOf(RunPicker, { templateId: 'tpl', onPick, onClose: vi.fn(), canClear: true })
  await part.press('CLEAR TESTS')
  expect(server.last('rpc.fn_flow_test_clear', 'call')).toBeUndefined()
  vi.stubGlobal('confirm', () => true)
  server.answers['rpc.fn_flow_test_clear'] = refused
  await part.press('CLEAR TESTS')
  expect(part.text()).toContain('Only an administrator can do this')
  delete server.answers['rpc.fn_flow_test_clear']
  server.answers['rpc.fn_flow_runs'] = []
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('No runs yet')
  await part.leave()
})
