// @vitest-environment jsdom
// The version history of a workflow, the sources and search words of the legal registry, and a tool on a shipment.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import FlowHistory from '@/features/flows/components/FlowHistory'
import { QueriesEditor, SourcesEditor } from '@/features/platform/components/legal/LegalSources'
import type { LegalRow } from '@/features/platform/components/legal/legal-shared'
import ToolRunForm from '@/features/shipments/components/ToolRunForm'
import type { SystemTool } from '@/lib/tools'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/x' }))

let server: ReturnType<typeof fakeDb>
const flash = vi.fn()
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  flash.mockClear()
})
afterEach(() => vi.unstubAllGlobals())
const refused = { error: { message: 'Not allowed' } }
const count = (on: string) => server.calls.filter(c => c.on === on).length
/** Presses ENTER in a box, as often as asked. */
const enter = async (box: Element, times = 1) => {
  for (let i = 0; i < times; i++)
    await act(async () => box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
}
/** From now on the database takes its time: no answer comes. Counts the questions. */
const slow = () => Object.assign(server.db, { rpc: vi.fn(() => new Promise(() => {})) }).rpc

const past = [
  { kind: 'CHANGE', ref: 'c1', label: 'moved a step', who: null, at: '2026-12-24T08:00:00Z' },
  { kind: 'SAVE', ref: 's1', label: 'Before customs', who: 'Mona', at: '2026-12-24T07:00:00Z' },
  { kind: 'PUBLISH', ref: '3', label: 'Published', who: null, at: '2026-12-20T07:00:00Z' },
]
const history = (more = {}) => ({
  ...{ templateId: 't1', readOnly: false, onClose: vi.fn(), onRestored: vi.fn(), onCompare: vi.fn(), ...more },
})
/** The buttons of this name, one for each version. */
const each = (at: HTMLElement, name: string) => [...at.querySelectorAll('button')].filter(b => b.textContent === name)
const click = (b: HTMLElement) => act(async () => b.click())

it('history of a workflow: a version is saved once, also when ENTER is pressed twice', async () => {
  server.answers['rpc.fn_flow_history'] = refused
  const part = await partOf(FlowHistory, history())
  expect(part.text()).toContain('Not allowed')
  server.answers['rpc.fn_flow_history'] = past
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('Someone moved a step')
  await part.press('VERSIONS ONLY')
  expect(part.text()).not.toContain('moved a step')
  await part.type(' Before customs ')
  const box = part.at.querySelector('input')!
  await enter(box)
  expect(server.last('rpc.fn_flow_save_point', 'call')).toEqual({ p_template: 't1', p_label: 'Before customs' })
  expect(box.value).toBe('')
  server.answers['rpc.fn_flow_save_point'] = refused
  await part.type('Again')
  await part.press('SAVE THIS VERSION')
  expect(box.value).toBe('Again') // the name stays when it was refused
  const asked = slow()
  await enter(box, 2)
  expect(asked).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('history of a workflow: compares with and goes back to a version only after a yes', async () => {
  server.answers['rpc.fn_flow_history'] = past
  const props = history()
  const part = await partOf(FlowHistory, props)
  const [saved, live] = each(part.at, 'COMPARE')
  server.answers['workflow_snapshots'] = { snapshot: { nodes: [] } }
  server.answers['rpc.fn_flow_snapshot'] = { phases: [] }
  await click(saved)
  await click(live)
  expect(props.onCompare.mock.calls).toEqual([
    ...[
      ['“Before customs”', { nodes: [] }],
      ['version 3', { phases: [] }],
    ],
  ])
  server.answers['workflow_snapshots'] = null
  await click(saved)
  expect(part.text()).toContain('That version could not be read')
  server.answers['rpc.fn_flow_snapshot'] = refused
  await click(live)
  expect(part.text()).toContain('Not allowed')
  expect(props.onCompare).toHaveBeenCalledTimes(2)
  const asked = vi.fn(() => false)
  vi.stubGlobal('confirm', asked)
  const [toSaved, toLive] = each(part.at, 'RESTORE')
  await click(toSaved)
  expect(count('rpc.fn_flow_restore')).toBe(0)
  asked.mockReturnValue(true)
  await click(toSaved)
  expect(server.last('rpc.fn_flow_restore', 'call')).toEqual({ p_template: 't1', p_snapshot: 's1' })
  await click(toLive)
  expect(server.last('rpc.fn_flow_restore', 'call')).toEqual({ p_template: 't1', p_version: 3 })
  server.answers['rpc.fn_flow_restore'] = refused
  await click(toLive)
  expect(props.onRestored).toHaveBeenCalledTimes(2)
  await part.leave()
})

it('who may only read a workflow can compare but not save or restore', async () => {
  server.answers['rpc.fn_flow_history'] = past
  const part = await partOf(FlowHistory, history({ readOnly: true }))
  expect(each(part.at, 'COMPARE')).toHaveLength(2)
  expect([part.button('SAVE THIS VERSION'), part.button('RESTORE')]).toEqual([undefined, undefined])
  await part.leave()
  server.answers['rpc.fn_flow_history'] = []
  const empty = await partOf(FlowHistory, history())
  expect(empty.text()).toContain('NO HISTORY YET')
  await empty.leave()
})

const source = (more = {}) =>
  ({
    ...{ id: 1, name: 'Gazette', url: 'https://gazette.example', tier: 'A', kind: 'corpus', lang: 'ar,en' },
    ...{ cadence: 'daily', active: true, notes: null, failures: 0, last_success_at: null, last_fetch_at: null },
    ...more,
  }) as unknown as LegalRow
const lists = <T extends object>(more: T) => ({ supabase: server.db as never, flash, onChanged: vi.fn(), ...more })

it('watched sources: how each is doing, stopped and watched again', async () => {
  const sources = [
    source({ last_success_at: '2026-12-24T00:00:00Z' }),
    source({ id: 2, active: false, owner_added: true, notes: 'circulars' }),
    ...[source({ id: 3, failures: 1 }), source({ id: 4, failures: 3 }), source({ id: 5 })],
  ]
  const props = lists({ sources })
  const part = await partOf(SourcesEditor, props)
  const health = [...part.at.querySelectorAll('tbody tr')].map(r => r.children[5].textContent)
  expect(health).toEqual(['OK', 'OFF', '1 FAILED', '3 FAILED', 'NOT YET'])
  await part.press('STOP')
  expect(server.last('rpc.fn_lex_source_save', 'call')).toMatchObject({ p_id: 1, p_active: false, p_cadence: 'daily' })
  await part.press('WATCH')
  expect(server.last('rpc.fn_lex_source_save', 'call')).toMatchObject({ p_id: 2, p_active: true })
  expect(flash.mock.calls.map(([text]) => text)).toEqual(['Stopped watching', 'Watching again'])
  server.answers['rpc.fn_lex_source_save'] = refused
  await part.press('STOP')
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(props.onChanged).toHaveBeenCalledTimes(2)
  await part.leave()
})

it('watched sources: a new one, and one that is changed; the window stays open after a refusal', async () => {
  const props = lists({ sources: [source()] })
  const part = await partOf(SourcesEditor, props)
  await part.press('+ ADD SOURCE')
  expect(part.button('ADD SOURCE')?.disabled).toBe(true)
  await part.type('Port news', '[placeholder^="e.g. Alexandria"]')
  await part.type('https://port.example', '[placeholder="https://…"]')
  await part.type('D', 'select')
  expect(part.text()).toContain('unconfirmed signals')
  await part.press('Arabic')
  await part.press('French')
  server.answers['rpc.fn_lex_source_save'] = refused
  await part.press('ADD SOURCE')
  expect(part.text()).toContain('Add a source to watch')
  delete server.answers['rpc.fn_lex_source_save']
  await part.press('ADD SOURCE')
  expect(server.last('rpc.fn_lex_source_save', 'call')).toEqual({
    ...{ p_id: null, p_name: 'Port news', p_url: 'https://port.example', p_tier: 'D', p_kind: 'monitor' },
    ...{ p_langs: ['fr'], p_cadence: 'weekly', p_active: true, p_notes: null },
  })
  expect(part.text()).not.toContain('Add a source to watch')
  await part.press('EDIT')
  await part.type('decrees', '[placeholder^="e.g. circulars"]')
  await part.press('Watch this source')
  await part.press('SAVE SOURCE')
  expect(server.last('rpc.fn_lex_source_save', 'call')).toMatchObject({ p_id: 1, p_notes: 'decrees', p_active: false })
  await part.leave()
})

const words = (id: number, more = {}) =>
  ({ id, query: `query ${id}`, lang: 'en', retired: false, hits: 1, tries: 2, ...more }) as unknown as LegalRow

it('search words: added once, and a stopped query does not close the one being changed', async () => {
  const queries = [words(1), words(2, { note: 'why', owner_added: true }), words(3, { retired: true })]
  const props = lists({ queries })
  const part = await partOf(QueriesEditor, props)
  await part.type('fr', 'select')
  await part.type('douane', '[placeholder^="ex. "]')
  await part.type('new law', '[placeholder="Why (optional)"]')
  await part.press('+ ADD QUERY')
  const sent = () => server.last('rpc.fn_lex_query_save', 'call')
  expect(sent()).toEqual({ p_id: null, p_query: 'douane', p_lang: 'fr', p_retired: false, p_note: 'new law' })
  await part.press('EDIT') // the first query
  await part.type('better words', '[dir=auto]')
  await part.press('USE AGAIN') // the third
  expect(sent()).toMatchObject({ p_id: 3, p_query: 'query 3', p_retired: false })
  expect(part.at.querySelector<HTMLInputElement>('input[dir=auto]')?.value).toBe('better words')
  server.answers['rpc.fn_lex_query_save'] = refused
  await part.press('SAVE')
  expect(part.at.querySelector('input[dir=auto]')).not.toBeNull()
  delete server.answers['rpc.fn_lex_query_save']
  await enter(part.at.querySelector('input[dir=auto]')!)
  expect(sent()).toMatchObject({ p_id: 1, p_query: 'better words', p_retired: false })
  expect(part.at.querySelector('input[dir=auto]')).toBeNull()
  await part.type('loi', '[placeholder^="ex. "]')
  const asked = slow()
  await enter(part.at.querySelector('[placeholder^="ex. "]')!, 2)
  expect(asked).toHaveBeenCalledTimes(1)
  await part.leave()
})

const tool = (kind: SystemTool['kind'], more = {}) =>
  ({
    ...{ id: 'tool', kind, description: 'About', instructions: 'How', fields: [], checks: [] },
    ...more,
  }) as unknown as SystemTool
const rules = [
  { category: 'Papers', rule: 'Invoice there' },
  { category: 'Papers', rule: 'Weights agree' },
]

it('a checklist on a shipment: fails with one failed rule, passes when every rule is answered', async () => {
  const existing = { checks: [{ ...rules[0], result: 'FAIL' as const }], updated_at: '2026-12-24T00:00:00Z' }
  const part = await partOf(ToolRunForm, { tool: tool('CHECKLIST', { checks: rules }), shipmentId: 's1', existing })
  expect(part.text()).toContain('Last saved')
  await part.unfold()
  const verdict = async () => {
    await part.press('SAVE')
    return (server.last('tool_runs', 'upsert') as { verdict: string }).verdict
  }
  expect(await verdict()).toBe('FAIL')
  await part.type('PASS', 'select')
  expect(await verdict()).toBe('REVIEW')
  const second = part.at.querySelectorAll('select')[1]
  await act(async () => {
    second.value = 'NA'
    second.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await part.type('seen', '[placeholder="Note (optional)"]')
  expect(await verdict()).toBe('PASS')
  expect(server.last('tool_runs', 'upsert')).toMatchObject({ checks: [{ note: 'seen' }, { result: 'NA' }] })
  await part.leave()
})

const fields = [
  { key: 'n', label: 'Weight', type: 'NUMBER', required: true },
  ...[
    { key: 'd', label: 'Day', type: 'DATE' },
    { key: 't', label: 'Remarks', type: 'LONG_TEXT' },
  ],
  ...[
    { key: 'o', label: 'Mode', type: 'DROPDOWN', options: ['SEA'] },
    { key: 'y', label: 'Urgent', type: 'YES_NO' },
  ],
]

it('a form on a shipment asks for what is required, and zero is an answer', async () => {
  const part = await partOf(ToolRunForm, { tool: tool('FORM', { fields }), shipmentId: 's1', existing: null })
  await part.unfold()
  await part.press('SAVE')
  expect(part.text()).toContain('Fill in: Weight')
  expect(count('tool_runs')).toBe(0)
  await part.type('0', '[type=number]')
  await part.type('2026-12-24', '[type=date]')
  await part.type('careful', 'textarea')
  await part.type('SEA', 'select')
  server.answers['tool_runs.upsert'] = refused
  await part.press('SAVE')
  expect(part.text()).toContain('Not allowed')
  expect(server.last('tool_runs', 'upsert')).toMatchObject({
    ...{ verdict: null, data: { n: 0, d: '2026-12-24', t: 'careful', o: 'SEA' } },
  })
  await part.leave()
})

it('an AI check keeps the answer of the AI, and says why there is none', async () => {
  const answers = [
    { ok: false, error: 'The AI is resting' },
    {
      ok: true,
      result: { summary: 'All good', verdict: 'PASS', checks: [{ ...rules[0], result: 'PASS', note: 'p. 1' }] },
    },
  ]
  const asked = vi.fn(async () => ({ json: async () => answers.shift() }))
  vi.stubGlobal('fetch', asked)
  const props = { tool: tool('AI', { fields: [fields[0]], checks: rules }), shipmentId: 's1', existing: null }
  const part = await partOf(ToolRunForm, props)
  await part.unfold()
  await part.press('✦ CHECK WITH AI')
  expect(asked).not.toHaveBeenCalled() // the weight is missing
  await part.type('5', '[type=number]')
  await part.press('✦ CHECK WITH AI')
  expect(part.text()).toContain('The AI is resting')
  expect(count('tool_runs')).toBe(0)
  await part.press('✦ CHECK WITH AI')
  await part.unfold()
  expect(part.text()).toContain('All good')
  expect(server.last('tool_runs', 'upsert')).toMatchObject({ verdict: 'PASS', ai_summary: 'All good', data: { n: 5 } })
  // another answer: the AI has not looked at it, so nothing of the old check is kept
  await part.type('6', '[type=number]')
  expect(part.text()).not.toContain('All good')
  expect(part.text()).not.toContain('p. 1')
  await part.press('SAVE')
  expect(server.last('tool_runs', 'upsert')).toMatchObject({ verdict: null, ai_summary: null, data: { n: 6 } })
  await part.leave()
})
