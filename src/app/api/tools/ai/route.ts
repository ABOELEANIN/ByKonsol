import { toolUseInput } from '@/shared/lib/claude'
import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { askClaude, type Meter } from '@/infra/http/aiService'
import { refuse } from '@/infra/http/refuse'
import { rateKey, rateOk } from '@/features/signup/server'
import { createAdminClient } from '@/infra/supabase/admin'
import type { AnyDb } from '@/infra/supabase/types'
import { asSent, id, readBody, text } from '@/infra/http/input' // eslint-disable-line local/checked-input -- see REQUEST
import { aiMeter } from '@/features/platform/api'
import { flowAiKey, flowAiStatus, isSuperAdmin, toolById, shipmentForTool } from '@/features/shipments/api'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * AI help for system tools.
 *  mode "draft": the Portal Super Admin describes a tool; the AI proposes its definition (not saved).
 *  mode "run":   someone uses an AI-check tool on a shipment; the AI checks the answers against the rules.
 */
const DRAFT_GUIDE = `You design operational tools for MyLogistics, a logistics portal (foreign/local inbound and outbound shipments, forwarders, truckers, customs brokers, Egyptian customs and export subsidy work).
A tool is used on a shipment step. Return its definition:
- name: short, plain words
- code: UPPER_SNAKE_CASE, max 40 chars
- description: one sentence
- kind: FORM (fill fields), CHECKLIST (tick rules pass/fail), AI (fill fields, then AI checks them against the rules), LINK (outside web address; put it in url, {{reference}} = shipment reference)
- fields: [{key (lower_snake), label, type: TEXT|NUMBER|DATE|YES_NO|DROPDOWN|CURRENCY|LONG_TEXT, options (DROPDOWN only), required}]
- checks: [{category, rule}] concrete, checkable rules
- instructions: what the tool does / what the AI must check (for AI tools: precise checking instructions)
- modules: any of FOU, FIN, LOU, LIN that it suits (empty = all)
- icon: one symbol character; color: a hex colour
Keep it to what was asked. Do not invent legal limits or figures you are not sure of; phrase such rules as "matches the ..." instead.`

const DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    code: { type: 'string' },
    description: { type: 'string' },
    kind: { type: 'string', enum: ['FORM', 'CHECKLIST', 'AI', 'LINK'] },
    url: { type: 'string' },
    instructions: { type: 'string' },
    icon: { type: 'string' },
    color: { type: 'string' },
    modules: { type: 'array', items: { type: 'string', enum: ['FOU', 'FIN', 'LOU', 'LIN'] } },
    fields: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          label: { type: 'string' },
          type: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          required: { type: 'boolean' },
        },
        required: ['key', 'label', 'type'],
      },
    },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: { category: { type: 'string' }, rule: { type: 'string' } },
        required: ['category', 'rule'],
      },
    },
    summary: { type: 'string', description: 'One sentence on what was drafted' },
  },
  required: ['name', 'code', 'description', 'kind', 'fields', 'checks', 'summary'],
}

const RUN_SCHEMA = {
  type: 'object',
  properties: {
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          rule: { type: 'string' },
          result: { type: 'string', enum: ['PASS', 'FAIL', 'NA'] },
          note: { type: 'string' },
        },
        required: ['category', 'rule', 'result'],
      },
    },
    verdict: { type: 'string', enum: ['PASS', 'FAIL', 'REVIEW'] },
    summary: { type: 'string' },
    extracted: { type: 'object', description: 'Values picked out of the text, if the instructions ask for them' },
  },
  required: ['checks', 'verdict', 'summary'],
}

/** Who asks, with which key and model */
type Asking = { db: Awaited<ReturnType<typeof createClient>>; admin: AnyDb; key: string; model: string }
type Question = { system: string; user: string; name: string; schema: object }
async function ask({ key, model }: Asking, { system, user, name, schema }: Question, meter: Meter) {
  const question = {
    model,
    max_tokens: 3000,
    system,
    messages: [{ role: 'user', content: user }],
    tools: [{ name, description: 'Your answer', input_schema: schema }],
    tool_choice: { type: 'tool', name },
  }
  return toolUseInput(await askClaude(key, question, 50_000, meter))
}

// current and data are only quoted, cut to length, in the question to the AI
const REQUEST = { mode: text, prompt: text, toolId: id, shipmentId: id, current: asSent, data: asSent }

type Body = Awaited<ReturnType<typeof readBody<typeof REQUEST>>>

async function draft(a: Asking, { prompt, current }: Body) {
  const { data: isSA } = await isSuperAdmin(a.db)
  if (!isSA) return refuse('Only the Portal Super Admin can design tools', 403)
  if (prompt.length < 8) return refuse('Describe the tool in a sentence or two', 400)
  const now = current
    ? `\n\nThe tool as it is now (improve it, keep what still fits):\n${JSON.stringify(current).slice(0, 8000)}`
    : ''
  const question = { system: DRAFT_GUIDE, user: prompt.slice(0, 4000) + now, name: 'tool', schema: DRAFT_SCHEMA }
  const spec = await ask(a, question, aiMeter(a.admin, null, 'tool-draft'))
  if (!spec?.name) return refuse('The AI did not return a tool. Try describing it differently.', 502)
  return NextResponse.json({ ok: true, spec })
}

type Tool = NonNullable<Awaited<ReturnType<typeof toolById>>['data']>
function guideOf(tool: Tool) {
  const checks = (tool.checks || []) as { category?: string; rule?: string }[]
  const rules = checks.map(c => `- [${c.category}] ${c.rule}`).join('\n') || '(none: judge only by the instructions)'
  return `You are the "${tool.name}" tool inside MyLogistics, a logistics portal. Check the answers strictly against the rules. Never invent facts; if something cannot be checked from what is given, mark it NA and say what is missing. Verdict: PASS only if every rule passes, FAIL if any rule fails, REVIEW otherwise.\n\nInstructions:\n${tool.instructions || '(none)'}\n\nRules:\n${rules}`
}

async function check(a: Asking, { toolId, shipmentId, data }: Body) {
  const { data: tool } = await toolById(a.db, toolId)
  if (!tool) return refuse('Tool not found', 404)
  const { data: ship } = await shipmentForTool(a.db, shipmentId)
  if (!ship) return refuse('Shipment not found', 404)
  const user = `Shipment:\n${JSON.stringify(ship).slice(0, 6000)}\n\nAnswers entered in the tool:\n${JSON.stringify(data || {}).slice(0, 20000)}`
  const question = { system: guideOf(tool), user, name: 'result', schema: RUN_SCHEMA }
  const result = await ask(a, question, aiMeter(a.admin, ship.tenant_id, 'tool'))
  if (!result) return refuse('The AI did not return a result', 502)
  return NextResponse.json({ ok: true, result })
}

const WORK = new Map<string, (a: Asking, b: Body) => Promise<NextResponse>>([
  ['draft', draft],
  ['run', check],
])

export async function POST(req: NextRequest) {
  const body = await readBody(req, REQUEST, { large: true })
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth?.user) return refuse('Sign in first', 401)

  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('ai-tool', auth.user.id), 60, 60)))
    return refuse('Too many tries. Please wait an hour and try again', 429)
  const [{ data: key }, { data: st }] = await Promise.all([flowAiKey(admin), flowAiStatus(supabase)])
  if (!key)
    return refuse('No AI key is saved yet. The Portal Super Admin can add it in AI Logistics Manager › AI KEY.', 400)
  const asking = { db: supabase, admin, key: key as string, model: st?.model || 'claude-sonnet-5-5' }

  const work = WORK.get(body.mode)
  if (!work) return refuse('Unknown request', 400)
  try {
    return await work(asking, body)
  } catch (e) {
    return refuse(errorText(e) || 'The AI service failed', 502)
  }
}
