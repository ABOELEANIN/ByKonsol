import { errorText } from '@/shared/lib/format'
import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import {
  askClaude,
  clock,
  type ClaudeAnswer,
  type ClaudeBlock as Block,
  type Clock,
  type Meter,
} from '@/infra/http/aiService'
import { aiCost } from '@/infra/http/aiCost'
import { aiMeter } from '@/features/platform/api'
import { refuse } from '@/infra/http/refuse'
import { readBody, text } from '@/infra/http/input'
import { callPublic, fetchPublic } from '@/infra/http/fetchPublic'
import { asksFirst, flowAiDone, flowAiJob, flowAiPause, flowAiTool } from '@/features/flows/api'
import type { AnyDb } from '@/infra/supabase/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Worker for the AI boxes of a workflow. The database calls this with a shared secret when a run
 * reaches an AI box; the answer is written back with fn_flow_ai_done (or fn_flow_ai_pause when a
 * risky tool needs a person's permission first).
 */

type Obj = Record<string, unknown>
type Usage = { input: number; output: number }
type Msg = { role: 'user' | 'assistant'; content: string | Block[] }
/** one outside tool the agent may use, as set up on the AI box */
type ToolCfg = {
  type: string
  name?: string
  description?: string
  url?: string
  method?: string
  headers?: Record<string, string>
  department_ids?: string[]
  approval?: boolean
}
/** the AI box settings (public.flow_nodes config) */
type BoxConfig = {
  categories?: { name: string; description?: string }[]
  fields?: { key: string; label?: string; type?: string; description?: string }[]
  min_confidence?: number
  style?: string
  language?: string
  checks?: { made_up?: boolean; tone?: boolean; personal?: boolean; custom?: string }
  tools?: ToolCfg[]
  max_steps?: number
  max_cost?: number
}
type Pending = { id: string; name: string; input?: Obj; tool: string; summary: string }
/** what a paused agent saved and gets back when a person answers */
type AgentState = {
  run?: string
  steps?: Step[]
  usage?: Usage
  messages?: Msg[]
  actions?: number
  pending?: Pending
  partial?: Block[]
}
type Job = {
  skip?: boolean
  api_key: string
  tenant_id: string
  model: string
  kind: string
  label: string | null
  config: BoxConfig
  out_key: string
  is_test: boolean
  test_opts: { live_calls?: boolean; auto?: boolean } | null
  context: ({ company?: string } & Obj) | null
  knowledge: { title: string; content: string }[]
  memory_key: string | null
  memory: Msg[]
  state: AgentState | null
  decision: { approve: boolean; by?: string } | null
  goal: string
  text: string
  instruction: string
}
type Step = { thought?: string; tool?: string; input?: unknown; result?: unknown; note?: string }

/**
 * What belongs to one run of a box: the tokens and steps so far (kept when it stops halfway), the time that is left, and a
 * name, so the database sees when the same box is done again and does not send the same e-mail twice.
 */
type Run = { id: string; usage: Usage; steps: Step[]; time: Clock; meter: Meter }
/** The server stops the route after maxDuration (60 s). The box stops before that, with time to save what it did. */
const TOTAL_MS = 45_000
const ONE_CALL_MS = 25_000

async function claude(job: Job, body: Obj, run: Run, most = TOTAL_MS): Promise<ClaudeAnswer> {
  const j = await askClaude(
    job.api_key,
    { model: job.model, max_tokens: 1500, ...body },
    run.time.upTo(most),
    run.meter,
  )
  run.usage.input += j.usage?.input_tokens || 0
  run.usage.output += j.usage?.output_tokens || 0
  return j
}

function contextBlock(job: Job) {
  const ctx = JSON.stringify(job.context || {}, null, 1)
  const kb = (job.knowledge || []).map(k => `### ${k.title}\n${k.content}`).join('\n\n')
  return `Organization: ${job.context?.company || ''}\nRun data (JSON):\n${ctx.slice(0, 12000)}${kb ? `\n\nOrganization documents (use these facts; do not invent others):\n${kb.slice(0, 40000)}` : ''}`
}
const SYS = (job: Job) =>
  `You are an automation worker inside a logistics workflow tool called MyLogistics. You are not chatting with a person; your answer is used by the next boxes of the workflow. Be accurate and brief. Never invent facts that are not in the run data or organization documents; if you are unsure, say so with a low confidence.\n\n${contextBlock(job)}`

function forced(name: string, description: string, schema: Obj) {
  return { tools: [{ name, description, input_schema: schema }], tool_choice: { type: 'tool', name } }
}
/** the input Claude gave to the forced tool; the schema in forced() says its shape */
const toolInput = <T extends Obj>(res: ClaudeAnswer, name: string) =>
  (res.content?.find(c => c.type === 'tool_use' && c.name === name)?.input || {}) as Partial<T>
const textOf = (res: ClaudeAnswer, sep: string) =>
  (res.content || [])
    .filter(c => c.type === 'text')
    .map(c => c.text)
    .join(sep)
    .trim()

/** Is the AI less sure than the box asks for? */
const isUnsure = (job: Job, confidence: unknown) => Number(confidence ?? 0) < Number(job.config.min_confidence ?? 0.6)

async function runRouter(job: Job, run: Run) {
  const cats: { name: string; description?: string }[] = job.config.categories || []
  const res = await claude(
    job,
    {
      system: SYS(job),
      messages: [
        {
          role: 'user',
          content: `Sort this into exactly one category.\n\nCategories:\n${cats.map(c => `- ${c.name}${c.description ? `: ${c.description}` : ''}`).join('\n')}\n\nText:\n"""${job.text.slice(0, 15000)}"""`,
        },
      ],
      ...forced('choose', 'Pick the category', {
        type: 'object',
        properties: {
          category: { type: 'string', enum: cats.map(c => c.name) },
          confidence: { type: 'number', description: '0 to 1' },
          reason: { type: 'string' },
        },
        required: ['category', 'confidence', 'reason'],
      }),
    },
    run,
  )
  const a = toolInput<{ category: string; confidence: number; reason: string }>(res, 'choose')
  const unsure = isUnsure(job, a.confidence)
  return {
    outcome: unsure ? 'FALLBACK' : a.category,
    output: a,
    vars: { category: a.category, confidence: a.confidence, reason: a.reason },
    note: unsure ? `Unsure (${a.confidence}); sent to the fallback path` : `Chose ${a.category}`,
    steps: [{ thought: a.reason, note: `category ${a.category}, confidence ${a.confidence}` }],
  }
}

type Field = NonNullable<BoxConfig['fields']>[number]
const fieldSchema = (f: Field) => ({
  type: f.type === 'number' || f.type === 'boolean' ? f.type : 'string',
  description: [f.label, f.description, f.type === 'date' ? 'YYYY-MM-DD' : ''].filter(Boolean).join(' · '),
})
/** A PDF link in the step text is read as the document: public https hosts only, 10 MB at most. */
async function linkedPdf(url: string, run: Run): Promise<Block[]> {
  const pdf = await fetchPublic(url, { maxBytes: 10_000_000, timeoutMs: run.time.upTo(12_000) })
  if (!pdf) return [] // the text alone is read then
  const data = Buffer.from(pdf).toString('base64')
  return [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }]
}

async function runExtract(job: Job, run: Run) {
  const fields = job.config.fields || []
  const props = Object.fromEntries(fields.map(f => [f.key, fieldSchema(f)]))
  props.confidence = { type: 'number', description: '0 to 1: how sure you are that the values are right' }
  const url = job.text.match(/https:\/\/[^\s?#]{1,2000}?\.pdf(\?[^\s]{0,2000})?/i)?.[0]
  const content = url ? await linkedPdf(url, run) : []
  content.push({
    type: 'text',
    text: `Pull these fields out of the ${url ? 'attached document and the' : ''} text below. Leave a field empty if it is not there; never guess.\n\nText:\n"""${job.text.slice(0, 20000)}"""`,
  })
  const res = await claude(
    job,
    {
      system: SYS(job),
      messages: [{ role: 'user', content }],
      ...forced('fields', 'Return the fields', { type: 'object', properties: props, required: ['confidence'] }),
    },
    run,
  )
  const a = toolInput<Record<string, unknown>>(res, 'fields')
  const { confidence, ...vals } = a
  const unsure = isUnsure(job, confidence)
  return {
    outcome: unsure ? 'FALLBACK' : null,
    output: a,
    vars: { ...vals, confidence },
    note: unsure
      ? `Unsure (${confidence}); sent to the fallback path`
      : `Found ${Object.values(vals).filter(v => v !== '' && v != null).length} of ${fields.length} fields`,
    steps: [{ note: `read ${url ? 'a PDF and ' : ''}${job.text.length} characters of text` }],
  }
}

const HOW: Record<string, (language: string) => string> = {
  summary: () => 'Write a short, clear summary.',
  translate: language => `Translate into ${language}. Keep names, numbers and references unchanged.`,
  reply: () => 'Draft a polite, professional reply that can be sent as it is.',
}

async function runWrite(job: Job, run: Run) {
  const style = job.config.style || 'free'
  const language = job.config.language
  const how = HOW[style]?.(language || 'English') ?? ''
  const res = await claude(
    job,
    {
      system: SYS(job) + (language && style !== 'translate' ? `\n\nWrite in ${language}.` : ''),
      messages: [
        {
          role: 'user',
          content: `${how}\n\nInstruction: ${job.instruction}\n\nReturn only the text, with no preamble.`,
        },
      ],
    },
    run,
  )
  const text = textOf(res, '\n')
  return {
    outcome: text ? null : 'FALLBACK',
    output: { text },
    vars: { text },
    note: `${text.length} characters written`,
    steps: [] as Step[],
  }
}

const guardAsks = (c: NonNullable<Job['config']['checks']>) =>
  [
    c.made_up !== false && 'claims that are not supported by the run data or organization documents (made-up facts)',
    c.tone !== false && 'rude, abusive or unprofessional language',
    c.personal &&
      'personal data that should not be shared (ID numbers, home addresses, phone numbers of private people)',
    c.custom && `this rule: ${c.custom}`,
  ].filter(Boolean)

async function runGuard(job: Job, run: Run) {
  const asks = guardAsks(job.config.checks || {})
  const res = await claude(
    job,
    {
      system: SYS(job),
      messages: [
        {
          role: 'user',
          content: `Check this text before it is sent out. Look for: ${asks.join('; ')}.\n\nText:\n"""${job.text.slice(0, 15000)}"""`,
        },
      ],
      ...forced('verdict', 'Give the verdict', {
        type: 'object',
        properties: {
          safe: { type: 'boolean' },
          problems: { type: 'array', items: { type: 'string' } },
          confidence: { type: 'number' },
        },
        required: ['safe', 'problems', 'confidence'],
      }),
    },
    run,
  )
  const a = toolInput<{ safe: boolean; problems: string[]; confidence: number }>(res, 'verdict')
  const safe = !!a.safe && Number(a.confidence ?? 1) >= 0.5
  const problems = (a.problems || []).join('; ')
  return {
    outcome: safe ? 'YES' : 'NO',
    output: a,
    vars: { safe, problems: a.problems },
    note: safe ? 'Passed the checks' : `Blocked: ${problems}`,
    steps: [{ note: problems || 'no problems found' }],
  }
}

// ── The autonomous agent ─────────────────────────────────────────────────────
type ToolDef = { name: string; description: string; input_schema: Obj }
const words = (names: string[], required = names) => ({
  type: 'object',
  properties: Object.fromEntries(names.map(n => [n, { type: 'string' }])),
  required,
})
const TOOL_DEF: Record<string, (t: ToolCfg) => ToolDef> = {
  webhook: t => ({
    name: `call_${(t.name || 'tool')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .slice(0, 40)}`,
    description: t.description || `Call ${t.name}`,
    input_schema: { type: 'object', properties: { payload: { type: 'object', description: 'JSON to send' } } },
  }),
  email: () => ({
    name: 'send_email',
    description: 'Send an email',
    input_schema: words(['to', 'subject', 'body']),
  }),
  notify: () => ({
    name: 'notify_team',
    description: 'Send an in-app message to a team',
    input_schema: words(['title', 'message'], ['message']),
  }),
  lookup: () => ({
    name: 'lookup_shipment',
    description: 'Look up a shipment by its reference: status, steps, data',
    input_schema: words(['reference']),
  }),
  knowledge: () => ({
    name: 'search_knowledge',
    description: 'Search the organization documents',
    input_schema: words(['query']),
  }),
}
function agentTools(job: Job) {
  const tools: ToolDef[] = []
  const map: Record<string, ToolCfg> = {}
  for (const t of job.config.tools || []) {
    const def = Object.hasOwn(TOOL_DEF, t.type) ? TOOL_DEF[t.type](t) : undefined
    if (def && !map[def.name]) {
      tools.push(def)
      map[def.name] = t
    }
  }
  tools.push({
    name: 'finish',
    description: 'Call this when the goal is done (or cannot be done). Give the final answer and how sure you are.',
    input_schema: {
      type: 'object',
      properties: { answer: { type: 'string' }, confidence: { type: 'number', description: '0 to 1' } },
      required: ['answer', 'confidence'],
    },
  })
  return { tools, map }
}

/** Where the agent works: the box of a shipment, and the secret the database gave for it. */
type Place = { admin: AnyDb; secret: string; ship: string; node: string }
/** public.fn_flow_ai_tool. It checks the permission and writes what is sent to the history of the run. */
async function dbTool(at: Place, run: Run, tool: string, input: Obj | undefined): Promise<unknown> {
  const { data, error } = await flowAiTool(at.admin, {
    p_secret: at.secret,
    p_ship: at.ship,
    p_node: at.node,
    p_tool: tool,
    p_args: { ...input, _run: run.id },
  })
  return error ? { error: error.message } : data
}
const refusal = (x: unknown) => (x && typeof x === 'object' && 'error' in x ? x : null)
const hostOf = (url: unknown) => (URL.canParse(String(url)) ? new URL(String(url)).host : '')

/** Calls the web address of another app. Written down before and after the call, so a run that is cut off still shows it. */
async function callApp(job: Job, at: Place, run: Run, name: string, def: ToolCfg, input: Obj = {}) {
  const payload = input.payload ?? {}
  if (job.is_test && !job.test_opts?.live_calls)
    return { dry_run: true, note: 'Test run: the outside tool was not called', would_send: payload }
  const refused = refusal(await dbTool(at, run, 'webhook_start', { name, host: hostOf(def.url), input }))
  if (refused) return refused
  const method = def.method || 'POST'
  const r = await callPublic(String(def.url), {
    maxBytes: 1024 * 1024,
    timeoutMs: run.time.upTo(ONE_CALL_MS),
    method,
    headers: { 'content-type': 'application/json', ...def.headers },
    body: method === 'GET' ? undefined : JSON.stringify(payload),
  })
  const done = (answer: string) => dbTool(at, run, 'webhook_done', { name, answer })
  if (!r) {
    await done('no answer')
    return { error: 'The outside service could not be reached' }
  }
  await done(`HTTP ${r.status}`)
  return { status: r.status, body: r.text.slice(0, 4000) }
}

const DB_TOOL: Record<string, string> = { email: 'send_email', notify: 'notify', lookup: 'lookup_shipment' }
async function useTool(job: Job, at: Place, run: Run, name: string, def: ToolCfg, input: Obj | undefined) {
  if (def.type === 'webhook') return callApp(job, at, run, name, def, input)
  const args = def.type === 'notify' ? { ...input, department_ids: def.department_ids || [] } : input
  return dbTool(at, run, DB_TOOL[def.type] || 'search_knowledge', args)
}

/** The question to a person: may the AI do exactly this? */
const askFor = (u: Block, def: ToolCfg): Pending => ({
  id: String(u.id),
  name: String(u.name),
  input: u.input,
  tool: def.name || String(u.name),
  summary: `The AI wants to ${def.type === 'email' ? `email ${u.input?.to}` : `use “${def.name || u.name}”`}`,
})

/** The answer to one tool, as the AI reads it. */
const toolResult = (id: unknown, content: string, failed?: boolean): Block => ({
  type: 'tool_result',
  tool_use_id: id as string,
  content,
  ...(failed ? { is_error: true } : {}),
})
const shortJson = (x: unknown) => JSON.stringify(x).slice(0, 8000)

/** One run of the agent: what it may use, what was said, and how much it did. */
type Agent = {
  job: Job
  at: Place
  run: Run
  tools: ToolDef[]
  map: Record<string, ToolCfg>
  mem: Msg[]
  messages: Msg[]
  actions: number
}
/** Goes on where the agent stopped to ask a person. */
function goOn(run: Run, st: AgentState) {
  run.steps.push(...(st.steps || []))
  run.id = st.run || run.id
  run.usage.input = st.usage?.input || run.usage.input
  run.usage.output = st.usage?.output || run.usage.output
}

/** The agent as it starts, or as it was when it stopped to ask a person. */
function openAgent(job: Job, at: Place, run: Run): Agent {
  const st: AgentState = job.state || {}
  goOn(run, st)
  const mem = (job.memory || []).slice(-10)
  const goal = `Goal: ${job.goal}\n\nWork step by step with the tools. Explain your thinking briefly before each tool. When done, call finish.`
  const messages = st.messages || [...mem, { role: 'user' as const, content: goal }]
  return { job, at, run, ...agentTools(job), mem, messages, actions: st.actions || 0 }
}

/** Goes on after a person answered: does what was allowed, or tells the AI that it was refused. */
async function resume(a: Agent, p: Pending, decision: NonNullable<Job['decision']>) {
  const { job, at, run } = a
  const result = decision.approve
    ? await useTool(job, at, run, p.name, a.map[p.name], p.input)
    : {
        refused: true,
        note: `${decision.by || 'The manager'} refused this action. Do not try it again; finish or choose another way.`,
      }
  const note = `${decision.approve ? 'allowed' : 'refused'} by ${decision.by || 'a manager'}`
  run.steps.push({ tool: p.name, input: p.input, result, note })
  a.messages.push({ role: 'user', content: [...(job.state?.partial || []), toolResult(p.id, shortJson(result))] })
  a.actions++
}

function agentDone(a: Agent, outcome: string | null, answer: string, confidence: number | null, note: string) {
  const said: Msg[] = [
    { role: 'user', content: a.job.goal },
    { role: 'assistant', content: answer },
  ]
  return {
    outcome,
    output: { answer, confidence },
    vars: { answer, confidence },
    note,
    steps: a.run.steps,
    memory: a.job.memory_key ? [...a.mem, ...said].slice(-20) : undefined,
  }
}

const OUT_OF_TIME = 'Stopped: out of time'
/** Why the agent may not go on, or null. */
function limitReached({ job, run, actions }: Agent) {
  const maxSteps = Math.max(1, Math.min(20, Number(job.config.max_steps ?? 5)))
  const maxCost = Number(job.config.max_cost ?? 0.5)
  if (actions >= maxSteps) return `Stopped: reached the limit of ${maxSteps} actions`
  if (aiCost(job.model, run.usage) > maxCost) return `Stopped: the AI cost went over $${maxCost}`
  return run.time.left() < 2_000 ? OUT_OF_TIME : null
}

/** The AI says it is done: its answer, or the fallback path when it is not sure enough. */
function finished(a: Agent, input: Obj | undefined) {
  const sure = Number(input?.confidence ?? 0)
  const unsure = isUnsure(a.job, sure)
  return agentDone(
    a,
    unsure ? 'FALLBACK' : null,
    String(input?.answer || ''),
    sure,
    unsure ? `Unsure (${sure}); sent to the fallback path` : 'Goal done',
  )
}

/** Stops here until a person has answered. What was done and what is still open is kept. */
function pauseFor(a: Agent, u: Block, def: ToolCfg, results: Block[], after: Block[]) {
  const pending = askFor(u, def)
  const { job, run, messages, actions } = a
  const partial = [
    ...results,
    ...after.map(x =>
      toolResult(x.id, 'Not run: an earlier action is waiting for permission. Ask again if it is still needed.'),
    ),
  ]
  const ai = {
    run: run.id,
    steps: run.steps,
    usage: run.usage,
    cost_usd: aiCost(job.model, run.usage),
    model: job.model,
    messages,
    actions,
    pending,
    partial,
  }
  return { pause: { pending, ai } }
}

/** Does one action the AI asks for. Returns its answer, or 'ask' when a person must allow it first. */
async function act(a: Agent, u: Block, thought: string): Promise<Block | 'ask'> {
  const { job, at, run } = a
  const def = a.map[String(u.name)]
  if (!def) return toolResult(u.id, 'Unknown tool', true)
  const step: Step = { thought, tool: u.name, input: u.input }
  // an address that is not allowed is told to the AI at once: nobody is asked for an e-mail that cannot go out
  const refused = def.type === 'email' ? refusal(await dbTool(at, run, 'check_email', u.input)) : null
  if (refused) {
    run.steps.push({ ...step, result: refused })
    a.actions++
    return toolResult(u.id, JSON.stringify(refused), true)
  }
  if (asksFirst(def) && !(job.is_test && job.test_opts?.auto !== false)) {
    run.steps.push({ ...step, note: 'waiting for permission' })
    return 'ask'
  }
  const result = await useTool(job, at, run, String(u.name), def, u.input)
  run.steps.push({ ...step, result, note: asksFirst(def) ? 'test run: allowed automatically' : undefined })
  a.actions++
  return toolResult(u.id, shortJson(result))
}

/** Asks the AI once and does what it wants. Returns the end of the run, or null when the AI has to be asked again. */
async function oneRound(a: Agent): Promise<AgentResult | null> {
  const { job, run, tools, messages } = a
  const res = await claude(job, { system: SYS(job), tools, messages }, run, ONE_CALL_MS)
  const said = res.content || []
  messages.push({ role: 'assistant', content: said })
  const thought = textOf(res, ' ')
  const uses = said.filter(c => c.type === 'tool_use')
  if (!uses.length) {
    run.steps.push({ thought })
    return agentDone(a, 'FALLBACK', thought, null, 'The AI stopped without finishing')
  }
  const results: Block[] = []
  for (const [i, u] of uses.entries()) {
    if (u.name === 'finish') {
      run.steps.push({ thought, note: 'finished' })
      return finished(a, u.input)
    }
    if (run.time.left() < 2_000) return agentDone(a, 'FALLBACK', '', null, OUT_OF_TIME)
    const answer = await act(a, u, thought)
    if (answer === 'ask') return pauseFor(a, u, a.map[String(u.name)], results, uses.slice(i + 1))
    results.push(answer)
  }
  messages.push({ role: 'user', content: results })
  return null
}

async function runAgent(job: Job, at: Place, run: Run): Promise<AgentResult> {
  const agent = openAgent(job, at, run)
  if (job.state?.pending && job.decision) await resume(agent, job.state.pending, job.decision)
  while (true) {
    const stop = limitReached(agent)
    if (stop) return agentDone(agent, 'FALLBACK', '', null, stop)
    const end = await oneRound(agent)
    if (end) return end
  }
}

/** what each kind of AI box returns: a result, or a pause while a person decides */
type AgentResult = {
  pause?: { pending: Pending; ai: Obj }
  outcome?: string | null
  output?: unknown
  vars?: unknown
  note?: string
  memory?: Msg[]
  steps?: Step[]
}

const BOXES: Record<string, (job: Job, run: Run) => Promise<AgentResult>> = {
  AI_ROUTER: runRouter,
  AI_EXTRACT: runExtract,
  AI_WRITE: runWrite,
  AI_GUARD: runGuard,
}
function runBox(job: Job, at: Place, run: Run) {
  if (!job.api_key) throw new Error('No AI service key is saved')
  const box = Object.hasOwn(BOXES, job.kind) ? BOXES[job.kind] : undefined
  return box ? box(job, run) : runAgent(job, at, run)
}

/** Runs the box. A failure is a result too: the workflow goes on along the arrow for it. */
async function resultOf(
  j: Job,
  at: Place,
  run: Run,
): Promise<{ pause: NonNullable<AgentResult['pause']>; result?: undefined } | { pause?: undefined; result: Obj }> {
  const ai = (steps: Step[]) => ({ steps, usage: run.usage, cost_usd: aiCost(j.model, run.usage), model: j.model })
  try {
    const { pause, steps, ...r } = await runBox(j, at, run)
    if (pause) return { pause }
    const { outcome, output, vars, note, memory } = r
    const memory_key = memory ? j.memory_key : undefined
    return { result: { outcome, output, vars, note, memory, memory_key, ai: ai(steps || []) } }
  } catch (e) {
    const msg = errorText(e) || 'The AI box failed'
    return {
      result: {
        outcome: j.kind === 'AI_GUARD' ? 'NO' : 'FALLBACK',
        error: msg,
        output: { error: msg },
        note: msg,
        // what the agent did before it stopped stays in the log
        ai: ai([...run.steps, { note: msg }]),
      },
    }
  }
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-flow-secret') || ''
  const { ship, node } = await readBody(req, { ship: text, node: text })
  if (!secret || !ship || !node) return refuse('The secret, the shipment and the step are needed', 400)
  const admin = createAdminClient()
  const { data: job, error } = await flowAiJob(admin, { p_secret: secret, p_ship: ship, p_node: node })
  if (error) return refuse(error.message, 403)
  const j = job as Job
  if (j.skip) return NextResponse.json({ ok: true, skipped: true })
  const run: Run = {
    id: randomUUID(),
    usage: { input: 0, output: 0 },
    steps: [],
    time: clock(TOTAL_MS),
    meter: aiMeter(admin, j.tenant_id, 'process'),
  }
  const at = { p_secret: secret, p_ship: ship, p_node: node }
  const { pause, result } = await resultOf(j, { admin, secret, ship, node }, run)
  if (pause) {
    await flowAiPause(admin, { ...at, p_pending: pause.pending, p_ai: pause.ai })
    return NextResponse.json({ ok: true, paused: true })
  }
  const { error: e2 } = await flowAiDone(admin, { ...at, p_result: result })
  if (e2) return refuse(e2.message, 500)
  return NextResponse.json({ ok: true })
}
