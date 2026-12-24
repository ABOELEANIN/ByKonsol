// @vitest-environment jsdom
// The window of one workflow box: every kind of box is filled in and saved the way it runs later.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { NodeDrawer } from '@/features/flows/components/NodeDrawer'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

type Props = Parameters<typeof NodeDrawer>[0]
let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb({
    ...{ 'workflow_nodes.update': [{ id: 'n1' }], 'steps.update': [{ id: 's1' }] },
    system_tools: [
      { code: 'SCAN', name: 'Scanner', status: 'ACTIVE' },
      { code: 'OLD', name: 'Fax', status: 'OFF' },
    ],
  })
  backend.is = server.db
})
const STEP = {
  ...{ id: 's1', name: 'Pack', description: null, phase_id: 'p1', sla_hours: 4, is_optional: false },
  ...{ is_external: false, dependency_mode: 'ALL', tool_type: 'FAX' },
}
const open = async (kind: string, config: object = {}, more: Partial<Props> = {}) => {
  const step = ['TASK', 'DECISION', 'APPROVAL'].includes(kind) ? (STEP as Props['step']) : undefined
  const onSaved = vi.fn()
  const part = await partOf<Props>(NodeDrawer, {
    n: { id: 'n1', kind, label: 'Box', step_id: step ? 's1' : null, config, pos_x: 0, pos_y: 0 } as Props['n'],
    ...{ step, steps: step ? [step] : [], incoming: 1, vars: [], readOnly: false, beforeSave: async () => {} },
    phases: [
      { id: 'p1', name: 'First' },
      { id: 'p2', name: 'Second' },
    ] as Props['phases'],
    fields: [{ step_id: 's1', field_key: 'weight', label: 'Weight', field_type: 'NUMBER' }] as Props['fields'],
    depts: [{ id: 'd1', name: 'Customs' }],
    fns: [{ id: 'f1', name: 'Broker' }],
    templates: [{ id: 't2', name: 'Release' }],
    knowledge: [{ id: 'k1', title: 'Price list' }],
    ...{ onClose: vi.fn(), onForm: vi.fn(), onSaved, onDelete: vi.fn(), ...more },
  })
  /** Chooses in the list that has this choice; the last one when several have it. */
  const choose = (value: string) => {
    part.at.querySelectorAll('[data-at]').forEach(e => e.removeAttribute('data-at'))
    const lists = [...part.at.querySelectorAll('select')].filter(s => [...s.options].some(o => o.value === value))
    lists.at(-1)?.setAttribute('data-at', '')
    return part.type(value, '[data-at]')
  }
  /** Saves, and gives the settings that were written. */
  const saved = async () => {
    await part.press('SAVE')
    return (server.last('workflow_nodes', 'update') as { config: object } | undefined)?.config
  }
  return { ...part, choose, saved, onSaved }
}

it('a waiting time', async () => {
  const box = await open('WAIT')
  await box.type('3', 'input[type=number]')
  await box.choose('hours')
  expect(await box.saved()).toEqual({ amount: 3, unit: 'hours' })
  expect(box.onSaved).toHaveBeenCalledTimes(1)
  await box.leave()
})

it('an e-mail to addresses, departments and functions', async () => {
  const box = await open('EMAIL', { to: ['a@example.com'] })
  await box.type('a@example.com, {{trigger.email}}', 'input[placeholder^="e.g. ops@"]')
  await box.press('Customs')
  await box.press('Broker')
  await box.type('Arrived', 'input[placeholder^="e.g. Shipment"]')
  await box.type('It is here', 'textarea')
  expect(await box.saved()).toEqual({
    ...{ to: ['a@example.com', '{{trigger.email}}'], department_ids: ['d1'], function_ids: ['f1'] },
    ...{ subject: 'Arrived', body: 'It is here' },
  })
  await box.leave()
})

it('a call to another app: headers that cannot be read are refused, a GET has no body', async () => {
  const box = await open('WEBHOOK', { headers: { 'X-Key': '1' }, url: 'https://a.example' })
  expect(box.at.querySelector<HTMLInputElement>('input[placeholder^="{"]')?.value).toBe('{"X-Key":"1"}')
  await box.type('X-Key: 2', 'input[placeholder^="{"]')
  expect(await box.saved()).toBeUndefined()
  expect(box.text()).toContain('Headers must be valid JSON')
  await box.type('{"X-Key":"2"}', 'input[placeholder^="{"]')
  await box.choose('GET')
  expect(box.text()).not.toContain('BODY (JSON, OPTIONAL)')
  await box.choose('5')
  expect(await box.saved()).toEqual({ headers: { 'X-Key': '2' }, url: 'https://a.example', method: 'GET', retries: 5 })
  await box.leave()
})

it('a message to a team, and another workflow with a name for its result', async () => {
  const note = await open('NOTIFY')
  await note.type('Goods arrived', 'input[placeholder^="e.g. Goods"]')
  await note.press('Broker')
  expect(await note.saved()).toEqual({ message: 'Goods arrived', function_ids: ['f1'] })
  await note.leave()

  const other = await open('SUBFLOW')
  await other.choose('t2')
  await other.type('Release No', 'input[placeholder="e.g. invoice"]')
  expect(other.text()).toContain('{{vars.Release No.<field>}}')
  expect(await other.saved()).toEqual({ template_id: 't2', out_key: 'release_no' })
  await other.leave()
})

it('an agent asks a person before it writes or calls, unless that is unticked', async () => {
  const box = await open('AI_AGENT', { tools: [{ type: 'lookup' }] })
  await box.type('Answer the customer', 'textarea')
  const asks = () => box.at.querySelector<HTMLInputElement>('input[type=checkbox]')?.checked
  expect(asks()).toBe(false)
  await box.choose('webhook')
  expect(asks()).toBe(true)
  await box.type('Stock', 'input[placeholder^="Name, e.g."]')
  await box.type('https://stock.example', 'input[placeholder="https://…"]')
  await box.type('Reads the stock', 'input[placeholder^="What it does"]')
  await box.choose('GET')
  await box.press('Ask a person first')
  await box.press('+ ADD TOOL')
  await box.choose('notify')
  await box.press('Customs')
  await box.press('+ ADD TOOL')
  await box.choose('email')
  expect(box.text()).toContain('Goes only to the addresses')
  const removes = [...box.at.querySelectorAll<HTMLButtonElement>('button[aria-label="Remove tool"]')]
  await act(async () => removes.at(-1)?.click())
  await box.press('Price list')
  await box.type('7', 'input[max="20"]')
  await box.type('1.5', 'input[step="0.05"][min="0.01"]')
  await box.type('0.8', 'input[max="1"]')
  expect(await box.saved()).toMatchObject({
    ...{ goal: 'Answer the customer', knowledge_ids: ['k1'], max_steps: 7, max_cost: 1.5, min_confidence: 0.8 },
    tools: [
      {
        ...{ type: 'webhook', name: 'Stock', url: 'https://stock.example', description: 'Reads the stock' },
        ...{ method: 'GET', approval: false },
      },
      { type: 'notify', department_ids: ['d1'] },
    ],
  })
  await box.leave()
})

it('categories of an AI choice, and the fields it pulls out of a text', async () => {
  const router = await open('AI_ROUTER')
  await router.type('{{trigger.body}}', 'textarea')
  await router.press('+ ADD')
  await router.type('Billing', 'input[placeholder^="Name, e.g."]')
  await router.press('+ ADD')
  expect(await router.saved()).toMatchObject({ categories: [{ name: 'Billing', description: '' }] })
  await router.leave()

  const reader = await open('AI_EXTRACT', { fields: [{ key: 'رقم', label: 'Number', type: 'string' }] })
  await reader.press('SAVE')
  expect(reader.text()).toContain('Write the key of each field')
  await reader.type('Invoice No', 'input[placeholder^="key, e.g."]')
  await reader.choose('number')
  expect(await reader.saved()).toMatchObject({ fields: [{ key: 'invoice_no', label: 'Number', type: 'number' }] })
  await reader.press('Remove')
  expect(await reader.saved()).toMatchObject({ fields: [] })
  await reader.leave()
})

it('what the AI writes, and what may not pass', async () => {
  const writer = await open('AI_WRITE')
  await writer.choose('reply')
  await writer.type('Arabic', 'input[placeholder^="e.g. Arabic"]')
  await writer.type('Thank them', 'textarea')
  expect(await writer.saved()).toEqual({ style: 'reply', language: 'Arabic', instruction: 'Thank them' })
  await writer.leave()

  const guard = await open('AI_GUARD', { checks: { words: ['free'] } })
  await guard.type('{{vars.reply.text}}', 'textarea')
  await guard.press('Personal data')
  await guard.press('Rude or')
  await guard.press('Also ask the AI')
  await guard.type('Never promise', 'input[placeholder^="e.g. Never"]')
  expect(await guard.saved()).toEqual({
    ...{ text: '{{vars.reply.text}}', ai_check: false },
    checks: { words: ['free'], personal: true, tone: false, custom: 'Never promise' },
  })
  await guard.leave()
})

it('when a workflow starts: on the clock, or by a message with its own address', async () => {
  const start = await open('START')
  expect(start.button('DELETE')).toBeUndefined()
  await start.choose('SCHEDULE')
  await start.choose('week')
  await start.choose('3')
  await start.type('09:30', 'input[type=time]')
  await start.type('no json', 'textarea')
  expect(await start.saved()).toBeUndefined()
  expect(start.text()).toContain('Sample data must be valid JSON')
  await start.type('{"reference":"A"}', 'textarea')
  expect(await start.saved()).toEqual({
    ...{ trigger: 'SCHEDULE', schedule: { every: 'week', weekday: 3, at: '09:30' }, sample: { reference: 'A' } },
    token: undefined,
  })
  await start.choose('month')
  await start.type('15', 'input[type=number]')
  expect(await start.saved()).toMatchObject({ schedule: { every: 'month', monthday: 15 } })
  await start.choose('WEBHOOK')
  const { token } = (await start.saved()) as { token: string }
  expect(token).toMatch(/^[0-9a-f]{32}$/)
  expect(start.text()).toContain(`/api/flow/trigger/${token}`)
  await start.leave()
})

it('a step of a person: its tool, its times, and a refusal that keeps the window open', async () => {
  const onForm = vi.fn()
  const box = await open('TASK', {}, { incoming: 2, onForm })
  expect(box.text()).toContain('FAX (not in the tools list)')
  expect(box.text()).toContain('Fax (off)')
  await box.press('BUILD FORM (1 FIELDS)')
  expect(onForm).toHaveBeenCalledWith(STEP)
  await box.choose('SCAN')
  await box.choose('p2')
  await box.choose('ANY')
  await box.type('', 'input[type=number]')
  await box.press('Optional')
  await box.press('Done by an external party')
  server.answers['steps.update'] = { error: { message: 'Not allowed' } }
  expect(await box.saved()).toBeUndefined()
  expect(box.text()).toContain('Not allowed')
  expect(box.onSaved).not.toHaveBeenCalled()
  server.answers['steps.update'] = [{ id: 's1' }]
  expect(await box.saved()).toEqual({})
  expect(server.last('steps', 'update')).toEqual({
    ...{ name: 'Pack', description: null, phase_id: 'p2', sla_hours: null, is_optional: true, is_external: true },
    ...{ dependency_mode: 'ANY', tool_type: 'SCAN' },
  })
  await box.leave()
})

it('an approval names who approves; a box that is only looked at has no buttons', async () => {
  const box = await open('APPROVAL')
  await box.choose('ASSIGNMENTS')
  await box.type('Please approve', 'input[placeholder^="e.g. Please"]')
  expect(await box.saved()).toMatchObject({ approver: 'ASSIGNMENTS', message: 'Please approve' })
  await box.leave()

  const looked = await open('CONDITION', { rules: [] }, { readOnly: true })
  expect(looked.text()).toContain('VIEW ONLY')
  for (const name of ['SAVE', 'DELETE']) expect(looked.button(name)).toBeUndefined()
  await looked.leave()
})

it('a box is removed only after a yes', async () => {
  const onDelete = vi.fn()
  const box = await open('WAIT', {}, { onDelete })
  vi.stubGlobal('confirm', () => false)
  await box.press('DELETE')
  expect(onDelete).not.toHaveBeenCalled()
  vi.stubGlobal('confirm', () => true)
  await box.press('DELETE')
  expect(onDelete).toHaveBeenCalledTimes(1)
  vi.unstubAllGlobals()
  await box.leave()
})
