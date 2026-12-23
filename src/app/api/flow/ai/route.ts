import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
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
/** one block of a Claude message (text, tool_use, tool_result or document) */
type Block = { type: string; text?: string; id?: string; name?: string; input?: Obj; [k: string]: unknown }
type Msg = { role: 'user' | 'assistant'; content: string | Block[] }
type ClaudeAnswer = { content?: Block[]; usage?: { input_tokens?: number; output_tokens?: number } }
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

const PRICES: [RegExp, number, number][] = [
  [/haiku/i, 1, 5],
  [/sonnet/i, 3, 15],
  [/opus/i, 5, 25],
  [/fable|mythos/i, 15, 75],
]
function cost(model: string, usage: { input: number; output: number }) {
  const p = PRICES.find(([re]) => re.test(model)) || [null, 3, 15]
  return Math.round(((usage.input * (p[1] as number) + usage.output * (p[2] as number)) / 1e6) * 10000) / 10000
}

async function claude(job: Job, body: Obj, usage: Usage): Promise<ClaudeAnswer> {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': job.api_key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: job.model, max_tokens: 1500, ...body }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.message || `The AI service answered ${r.status}`)
  usage.input += j.usage?.input_tokens || 0
  usage.output += j.usage?.output_tokens || 0
  return j
}

function contextBlock(job: Job) {
  const ctx = JSON.stringify(job.context || {}, null, 1)
  const kb = (job.knowledge || []).map(k => `### ${k.title}\n${k.content}`).join('\n\n')
  return `Organization: ${job.context?.company || ''}\nRun data (JSON):\n${ctx.slice(0, 12000)}${kb ? `\n\nOrganization documents (use these facts; do not invent others):\n${kb.slice(0, 40000)}` : ''}`
}
const SYS = (job: Job) =>
  `You are an automation worker inside a logistics workflow tool called ByKonsol. You are not chatting with a person; your answer is used by the next boxes of the workflow. Be accurate and brief. Never invent facts that are not in the run data or organization documents; if you are unsure, say so with a low confidence.\n\n${contextBlock(job)}`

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

async function runRouter(job: Job, usage: Usage) {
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
    usage,
  )
  const a = toolInput<{ category: string; confidence: number; reason: string }>(res, 'choose')
  const unsure = Number(a.confidence ?? 0) < Number(job.config.min_confidence ?? 0.6)
  return {
    outcome: unsure ? 'FALLBACK' : a.category,
    output: a,
    vars: { category: a.category, confidence: a.confidence, reason: a.reason },
    note: unsure ? `Unsure (${a.confidence}); sent to the fallback path` : `Chose ${a.category}`,
    steps: [{ thought: a.reason, note: `category ${a.category}, confidence ${a.confidence}` }],
  }
}

async function runExtract(job: Job, usage: Usage) {
  const fields: { key: string; label?: string; type?: string; description?: string }[] = job.config.fields || []
  const props: Record<string, { type: string; description: string }> = {}
  for (const f of fields)
    props[f.key] = {
      type: f.type === 'number' ? 'number' : f.type === 'boolean' ? 'boolean' : 'string',
      description: [f.label, f.description, f.type === 'date' ? 'YYYY-MM-DD' : ''].filter(Boolean).join(' · '),
    }
  props.confidence = { type: 'number', description: '0 to 1: how sure you are that the values are right' }
  const content: Block[] = []
  // A PDF link in the step text is read as the document: public https hosts only, 10 MB at most.
  const url = (job.text.match(/https:\/\/[^\s?#]{1,2000}?\.pdf(\?[^\s]{0,2000})?/i) || [])[0]
  if (url) {
    const pdf = await fetchPublic(url, { maxBytes: 10_000_000 })
    if (pdf)
      content.push({
        type: 'document',
        source: { type: 'base64', media_type: 'application/pdf', data: Buffer.from(pdf).toString('base64') },
      })
    /* otherwise fall back to the text */
  }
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
    usage,
  )
  const a = toolInput<Record<string, unknown>>(res, 'fields')
  const { confidence, ...vals } = a
  const unsure = Number(confidence ?? 0) < Number(job.config.min_confidence ?? 0.6)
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

async function runWrite(job: Job, usage: Usage) {
  const style = job.config.style || 'free'
  const how =
    style === 'summary'
      ? 'Write a short, clear summary.'
      : style === 'translate'
        ? `Translate into ${job.config.language || 'English'}. Keep names, numbers and references unchanged.`
        : style === 'reply'
          ? 'Draft a polite, professional reply that can be sent as it is.'
          : ''
  const res = await claude(
    job,
    {
      system: SYS(job) + (job.config.language && style !== 'translate' ? `\n\nWrite in ${job.config.language}.` : ''),
      messages: [
        {
          role: 'user',
          content: `${how}\n\nInstruction: ${job.instruction}\n\nReturn only the text, with no preamble.`,
        },
      ],
    },
    usage,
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

async function runGuard(job: Job, usage: Usage) {
  const c = job.config.checks || {}
  const asks = [
    c.made_up !== false && 'claims that are not supported by the run data or organization documents (made-up facts)',
    c.tone !== false && 'rude, abusive or unprofessional language',
    c.personal &&
      'personal data that should not be shared (ID numbers, home addresses, phone numbers of private people)',
    c.custom && `this rule: ${c.custom}`,
  ].filter(Boolean)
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
    usage,
  )
  const a = toolInput<{ safe: boolean; problems: string[]; confidence: number }>(res, 'verdict')
  const safe = !!a.safe && Number(a.confidence ?? 1) >= 0.5
  return {
    outcome: safe ? 'YES' : 'NO',
    output: a,
    vars: { safe, problems: a.problems },
    note: safe ? 'Passed the checks' : `Blocked: ${(a.problems || []).join('; ')}`,
    steps: [{ note: (a.problems || []).join('; ') || 'no problems found' }],
  }
}

// ── The autonomous agent ─────────────────────────────────────────────────────
function agentTools(job: Job) {
  const tools: { name: string; description: string; input_schema: Obj }[] = []
  const map: Record<string, ToolCfg> = {}
  for (const t of job.config.tools || []) {
    let def: (typeof tools)[number] | undefined
    if (t.type === 'webhook')
      def = {
        name: `call_${(t.name || 'tool')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .slice(0, 40)}`,
        description: t.description || `Call ${t.name}`,
        input_schema: { type: 'object', properties: { payload: { type: 'object', description: 'JSON to send' } } },
      }
    else if (t.type === 'email')
      def = {
        name: 'send_email',
        description: 'Send an email',
        input_schema: {
          type: 'object',
          properties: { to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } },
          required: ['to', 'subject', 'body'],
        },
      }
    else if (t.type === 'notify')
      def = {
        name: 'notify_team',
        description: 'Send an in-app message to a team',
        input_schema: {
          type: 'object',
          properties: { title: { type: 'string' }, message: { type: 'string' } },
          required: ['message'],
        },
      }
    else if (t.type === 'lookup')
      def = {
        name: 'lookup_shipment',
        description: 'Look up a shipment by its reference: status, steps, data',
        input_schema: { type: 'object', properties: { reference: { type: 'string' } }, required: ['reference'] },
      }
    else if (t.type === 'knowledge')
      def = {
        name: 'search_knowledge',
        description: 'Search the organization documents',
        input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      }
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

async function useTool(
  job: Job,
  admin: AnyDb,
  secret: string,
  ship: string,
  node: string,
  name: string,
  def: ToolCfg,
  input: Obj | undefined,
): Promise<unknown> {
  if (def.type === 'webhook') {
    if (job.is_test && !job.test_opts?.live_calls)
      return { dry_run: true, note: 'Test run: the outside tool was not called', would_send: input?.payload ?? {} }
    const r = await callPublic(String(def.url), {
      maxBytes: 1024 * 1024,
      timeoutMs: 30_000,
      method: def.method || 'POST',
      headers: { 'content-type': 'application/json', ...(def.headers || {}) },
      body: (def.method || 'POST') === 'GET' ? undefined : JSON.stringify(input?.payload ?? {}),
    })
    if (!r) return { error: 'The outside service could not be reached' }
    return { status: r.status, body: r.text.slice(0, 4000) }
  }
  const tool =
    def.type === 'email'
      ? 'send_email'
      : def.type === 'notify'
        ? 'notify'
        : def.type === 'lookup'
          ? 'lookup_shipment'
          : 'search_knowledge'
  const args = def.type === 'notify' ? { ...input, department_ids: def.department_ids || [] } : (input ?? null)
  const { data, error } = await flowAiTool(admin, {
    p_secret: secret,
    p_ship: ship,
    p_node: node,
    p_tool: tool,
    p_args: args,
  })
  if (error) return { error: error.message }
  return data
}

/** Why this e-mail cannot go out (public.workflow_ai_recipients), or null. */
async function emailRefusal(admin: AnyDb, secret: string, ship: string, node: string, input: Obj | undefined) {
  const args = { p_secret: secret, p_ship: ship, p_node: node, p_tool: 'check_email', p_args: input ?? null }
  const { data, error } = await flowAiTool(admin, args)
  if (error) return { error: error.message }
  return data && typeof data === 'object' && 'error' in data ? data : null
}

/** The question to a person: may the AI do exactly this? */
const askFor = (u: Block, def: ToolCfg): Pending => ({
  id: String(u.id),
  name: String(u.name),
  input: u.input,
  tool: def.name || String(u.name),
  summary: `The AI wants to ${def.type === 'email' ? `email ${u.input?.to}` : `use “${def.name || u.name}”`}`,
})

async function runAgent(job: Job, admin: AnyDb, secret: string, ship: string, node: string, usage: Usage) {
  const { tools, map } = agentTools(job)
  const st: AgentState = job.state || {}
  const steps: Step[] = st.steps || []
  const maxSteps = Math.max(1, Math.min(20, Number(job.config.max_steps ?? 5)))
  const maxCost = Number(job.config.max_cost ?? 0.5)
  if (st.usage) {
    usage.input = st.usage.input || 0
    usage.output = st.usage.output || 0
  }
  const mem = (job.memory || []).slice(-10)
  const messages: Msg[] = st.messages || [
    ...mem,
    {
      role: 'user',
      content: `Goal: ${job.goal}\n\nWork step by step with the tools. Explain your thinking briefly before each tool. When done, call finish.`,
    },
  ]
  let actions = st.actions || 0

  // Resuming after a person answered a permission request
  if (st.pending && job.decision) {
    const p = st.pending
    const result = job.decision.approve
      ? await useTool(job, admin, secret, ship, node, p.name, map[p.name], p.input)
      : {
          refused: true,
          note: `${job.decision.by || 'The manager'} refused this action. Do not try it again; finish or choose another way.`,
        }
    steps.push({
      tool: p.name,
      input: p.input,
      result,
      note: job.decision.approve
        ? `allowed by ${job.decision.by || 'a manager'}`
        : `refused by ${job.decision.by || 'a manager'}`,
    })
    messages.push({
      role: 'user',
      content: [
        ...(st.partial || []),
        { type: 'tool_result', tool_use_id: p.id, content: JSON.stringify(result).slice(0, 8000) },
      ],
    })
    actions++
  }

  const done = (outcome: string | null, answer: string, confidence: number | null, note: string) => ({
    outcome,
    output: { answer, confidence },
    vars: { answer, confidence },
    note,
    steps,
    memory: job.memory_key
      ? [...mem, { role: 'user' as const, content: job.goal }, { role: 'assistant' as const, content: answer }].slice(
          -20,
        )
      : undefined,
  })

  while (true) {
    if (actions >= maxSteps) return done('FALLBACK', '', null, `Stopped: reached the limit of ${maxSteps} actions`)
    if (cost(job.model, usage) > maxCost)
      return done('FALLBACK', '', null, `Stopped: the AI cost went over $${maxCost}`)
    const res = await claude(job, { system: SYS(job), tools, messages }, usage)
    messages.push({ role: 'assistant', content: res.content || [] })
    const thought = textOf(res, ' ')
    const uses = (res.content || []).filter(c => c.type === 'tool_use')
    if (!uses.length) {
      steps.push({ thought })
      return done('FALLBACK', thought, null, 'The AI stopped without finishing')
    }
    const results: Block[] = []
    for (let i = 0; i < uses.length; i++) {
      const u = uses[i]
      if (u.name === 'finish') {
        steps.push({ thought, note: 'finished' })
        const conf = Number(u.input?.confidence ?? 0)
        const unsure = conf < Number(job.config.min_confidence ?? 0.6)
        return done(
          unsure ? 'FALLBACK' : null,
          String(u.input?.answer || ''),
          conf,
          unsure ? `Unsure (${conf}); sent to the fallback path` : 'Goal done',
        )
      }
      const def = map[String(u.name)]
      if (!def) {
        results.push({ type: 'tool_result', tool_use_id: u.id, content: 'Unknown tool', is_error: true })
        continue
      }
      // an address that is not allowed is told to the AI at once: nobody is asked for an e-mail that cannot go out
      const refused = def.type === 'email' ? await emailRefusal(admin, secret, ship, node, u.input) : null
      if (refused) {
        steps.push({ thought, tool: u.name, input: u.input, result: refused })
        results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(refused), is_error: true })
        actions++
        continue
      }
      if (asksFirst(def) && !(job.is_test && job.test_opts?.auto !== false)) {
        const pending = askFor(u, def)
        steps.push({ thought, tool: u.name, input: u.input, note: 'waiting for permission' })
        const partial = [
          ...results,
          ...uses.slice(i + 1).map(x => ({
            type: 'tool_result',
            tool_use_id: x.id,
            content: 'Not run: an earlier action is waiting for permission. Ask again if it is still needed.',
          })),
        ]
        return {
          pause: {
            pending,
            ai: {
              steps,
              usage,
              cost_usd: cost(job.model, usage),
              model: job.model,
              messages,
              actions,
              pending,
              partial,
            },
          },
        }
      }
      const result = await useTool(job, admin, secret, ship, node, String(u.name), def, u.input)
      steps.push({
        thought,
        tool: u.name,
        input: u.input,
        result,
        note: asksFirst(def) ? 'test run: allowed automatically' : undefined,
      })
      results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(result).slice(0, 8000) })
      actions++
    }
    messages.push({ role: 'user', content: results })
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

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-flow-secret') || ''
  const { ship, node } = await readBody(req, { ship: text, node: text })
  if (!secret || !ship || !node) return refuse('The secret, the shipment and the step are needed', 400)
  const admin = createAdminClient()
  const { data: job, error } = await flowAiJob(admin, { p_secret: secret, p_ship: ship, p_node: node })
  if (error) return refuse(error.message, 403)
  const j = job as Job
  if (j.skip) return NextResponse.json({ ok: true, skipped: true })
  const usage = { input: 0, output: 0 }
  let result: Obj
  try {
    if (!j.api_key) throw new Error('No AI service key is saved')
    const r: AgentResult =
      j.kind === 'AI_ROUTER'
        ? await runRouter(j, usage)
        : j.kind === 'AI_EXTRACT'
          ? await runExtract(j, usage)
          : j.kind === 'AI_WRITE'
            ? await runWrite(j, usage)
            : j.kind === 'AI_GUARD'
              ? await runGuard(j, usage)
              : await runAgent(j, admin, secret, ship, node, usage)
    if (r.pause) {
      await flowAiPause(admin, {
        p_secret: secret,
        p_ship: ship,
        p_node: node,
        p_pending: r.pause.pending,
        p_ai: r.pause.ai,
      })
      return NextResponse.json({ ok: true, paused: true })
    }
    result = {
      outcome: r.outcome,
      output: r.output,
      vars: r.vars,
      note: r.note,
      memory: r.memory,
      memory_key: r.memory ? j.memory_key : undefined,
      ai: { steps: r.steps || [], usage, cost_usd: cost(j.model, usage), model: j.model },
    }
  } catch (e) {
    const msg = errorText(e) || 'The AI box failed'
    result = {
      outcome: j.kind === 'AI_GUARD' ? 'NO' : 'FALLBACK',
      error: msg,
      output: { error: msg },
      note: msg,
      ai: { steps: [{ note: msg }], usage, cost_usd: cost(j.model, usage), model: j.model },
    }
  }
  const { error: e2 } = await flowAiDone(admin, {
    p_secret: secret,
    p_ship: ship,
    p_node: node,
    p_result: result,
  })
  if (e2) return refuse(e2.message, 500)
  return NextResponse.json({ ok: true })
}
