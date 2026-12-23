import { toolUseInput } from '@/shared/lib/claude'
import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { rateKey, rateOk } from '@/features/signup/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { asSent, id, readBody, text } from '@/infra/http/input' // eslint-disable-line local/checked-input -- see REQUEST
import { flowAiKey, flowAiStatus, isSuperAdmin, toolById, shipmentForTool } from '@/features/shipments/api'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * AI help for system tools.
 *  mode "draft": the Portal Super Admin describes a tool; the AI proposes its definition (not saved).
 *  mode "run":   someone uses an AI-check tool on a shipment; the AI checks the answers against the rules.
 */
const DRAFT_GUIDE = `You design operational tools for ByKonsol, a logistics portal (foreign/local inbound and outbound shipments, forwarders, truckers, customs brokers, Egyptian customs and export subsidy work).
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

async function ask(key: string, model: string, system: string, user: string, name: string, schema: object) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 3000,
      system,
      messages: [{ role: 'user', content: user }],
      tools: [{ name, description: 'Your answer', input_schema: schema }],
      tool_choice: { type: 'tool', name },
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.message || `The AI service answered ${r.status}`)
  return toolUseInput(j)
}

// current and data are only quoted, cut to length, in the question to the AI
const REQUEST = { mode: text, prompt: text, toolId: id, shipmentId: id, current: asSent, data: asSent }

export async function POST(req: NextRequest) {
  const body = await readBody(req, REQUEST, { large: true })
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth?.user) return NextResponse.json({ ok: false, error: 'Sign in first' }, { status: 401 })

  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('ai-tool', auth.user.id), 60, 60)))
    return NextResponse.json({ ok: false, error: 'Too many tries. Please wait an hour and try again' }, { status: 429 })
  const [{ data: key }, { data: st }] = await Promise.all([flowAiKey(admin), flowAiStatus(supabase)])
  if (!key)
    return NextResponse.json(
      {
        ok: false,
        error: 'No AI key is saved yet. The Portal Super Admin can add it in AI Logistics Manager › AI KEY.',
      },
      { status: 400 },
    )
  const model = st?.model || 'claude-sonnet-5-5'

  try {
    if (body.mode === 'draft') {
      const { data: isSA } = await isSuperAdmin(supabase)
      if (!isSA)
        return NextResponse.json({ ok: false, error: 'Only the Portal Super Admin can design tools' }, { status: 403 })
      const prompt = body.prompt
      if (prompt.length < 8)
        return NextResponse.json({ ok: false, error: 'Describe the tool in a sentence or two' }, { status: 400 })
      const current = body.current
        ? `\n\nThe tool as it is now (improve it, keep what still fits):\n${JSON.stringify(body.current).slice(0, 8000)}`
        : ''
      const spec = await ask(key as string, model, DRAFT_GUIDE, prompt.slice(0, 4000) + current, 'tool', DRAFT_SCHEMA)
      if (!spec?.name)
        return NextResponse.json(
          { ok: false, error: 'The AI did not return a tool. Try describing it differently.' },
          { status: 502 },
        )
      return NextResponse.json({ ok: true, spec })
    }

    if (body.mode === 'run') {
      const { data: tool } = await toolById(supabase, body.toolId)
      if (!tool) return NextResponse.json({ ok: false, error: 'Tool not found' }, { status: 404 })
      const { data: ship } = await shipmentForTool(supabase, body.shipmentId)
      if (!ship) return NextResponse.json({ ok: false, error: 'Shipment not found' }, { status: 404 })
      const system = `You are the "${tool.name}" tool inside ByKonsol, a logistics portal. Check the answers strictly against the rules. Never invent facts; if something cannot be checked from what is given, mark it NA and say what is missing. Verdict: PASS only if every rule passes, FAIL if any rule fails, REVIEW otherwise.\n\nInstructions:\n${tool.instructions || '(none)'}\n\nRules:\n${((tool.checks || []) as { category?: string; rule?: string }[]).map(c => `- [${c.category}] ${c.rule}`).join('\n') || '(none: judge only by the instructions)'}`
      const user = `Shipment:\n${JSON.stringify(ship).slice(0, 6000)}\n\nAnswers entered in the tool:\n${JSON.stringify(body.data || {}).slice(0, 20000)}`
      const out = await ask(key as string, model, system, user, 'result', RUN_SCHEMA)
      if (!out) return NextResponse.json({ ok: false, error: 'The AI did not return a result' }, { status: 502 })
      return NextResponse.json({ ok: true, result: out })
    }
    return NextResponse.json({ ok: false, error: 'Unknown request' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: errorText(e) || 'The AI service failed' }, { status: 502 })
  }
}
