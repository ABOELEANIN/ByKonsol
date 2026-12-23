import { toolUseInput } from '@/shared/lib/claude'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { rateKey, rateOk } from '@/features/signup/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { jsonBody, BODY_MAX_LARGE } from '@/infra/http/body'
import { flowAiKey, flowAiStatus, flowSnapshot } from '@/features/flows/api'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const GUIDE = `You design workflows for ByKonsol, a logistics workflow builder. Turn the user's description into boxes and arrows.

Box kinds (field "kind"):
- START: the trigger, key "start". config.trigger is one of FORM (a shipment form is submitted), MANUAL (a button), SCHEDULE (config.schedule {every: hour|day|week|month, at: "08:00"}), WEBHOOK (another app sends data). Optional config.sample = example starting data.
- TASK: work for a person. "label" is the step name. Optional "fields": [{key, label, type: TEXT|NUMBER|DATE|YES_NO|DROPDOWN|CURRENCY|LONG_TEXT|FILE_UPLOAD}], "sla_hours".
- DECISION: a person answers Yes/No; label is the question. Arrows out need branch YES and NO.
- APPROVAL: a manager approves or rejects; config.approver MANAGER. Arrows out need branch YES (approved) and NO (rejected).
- CONDITION: automatic if/else on a form field: config {match: ALL, rules: [{step_id: "@<key of the TASK box with the field>", field_key, op: eq|neq|gt|gte|lt|lte|contains|is_yes|is_no|empty|not_empty, value}]}. Arrows: branch YES and NO.
- WAIT: config {amount, unit: minutes|hours|days}.
- EMAIL: config {to: ["a@b.com" or "{{trigger.email}}"], subject, body}. Placeholders: {{shipment.reference}}, {{trigger.<field>}}, {{form.<field_key>}}, {{vars.<out_key>.<field>}}, {{company}}, {{today}}.
- WEBHOOK: call another app: config {method: POST, url, body}.
- NOTIFY: in-app message: config {message}.
- AI_ROUTER: AI reads config.text (a placeholder like {{trigger.message}}) and picks one of config.categories [{name, description}]. Each arrow out has config {category: "<name>"}; add one arrow with config {fallback: true} to a human TASK for unsure cases.
- AI_EXTRACT: AI pulls config.fields [{key, label, type: string|number|date|boolean}] out of config.text. Results are {{vars.<out_key>.<key>}}. Add a fallback arrow.
- AI_WRITE: AI writes text: config {style: summary|reply|translate|free, instruction, language}. Result {{vars.<out_key>.text}}.
- AI_GUARD: checks config.text before sending; arrows branch YES (safe) and NO (blocked).
- AI_AGENT: AI works toward config.goal using config.tools [{type: lookup|knowledge|email|notify|webhook, name, approval: true for risky actions}], config.max_steps 5. Add a fallback arrow to a human.
- END: finishes a path. Every path must end in an END.

Arrows ("edges"): {from: <box key>, to: <box key>, branch?: YES|NO, config?: {...}}. Several plain arrows out of one box run in parallel. Use short, clear labels in the user's language. Give every box a unique "key". Keep it to what was asked; do not add extra steps.`

export async function POST(req: NextRequest) {
  const { templateId, prompt } = (await jsonBody(req, { max: BODY_MAX_LARGE })) as {
    templateId?: string
    prompt?: unknown
  }
  if (!templateId || !prompt || String(prompt).trim().length < 8)
    return NextResponse.json({ ok: false, error: 'Describe the workflow in a sentence or two' }, { status: 400 })
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth?.user) return NextResponse.json({ ok: false, error: 'Sign in first' }, { status: 401 })
  // Only people who can change this template may use it
  const { error: permErr } = await flowSnapshot(supabase, { p_template: templateId })
  if (permErr) return NextResponse.json({ ok: false, error: permErr.message }, { status: 403 })
  const admin = createAdminClient()
  if (!(await rateOk(admin, rateKey('ai-flow', auth.user.id), 30, 60)))
    return NextResponse.json({ ok: false, error: 'Too many tries. Please wait an hour and try again' }, { status: 429 })
  const [{ data: key }, { data: st }] = await Promise.all([flowAiKey(admin), flowAiStatus(supabase)])
  if (!key)
    return NextResponse.json(
      { ok: false, error: 'No AI service key is saved yet. The Portal Super Admin can add it under AI SETTINGS.' },
      { status: 400 },
    )
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key as string, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: st?.model || 'claude-sonnet-5-5',
      max_tokens: 4000,
      system: GUIDE,
      messages: [{ role: 'user', content: String(prompt).slice(0, 4000) }],
      tools: [
        {
          name: 'build',
          description: 'The workflow to draw',
          input_schema: {
            type: 'object',
            properties: {
              nodes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    key: { type: 'string' },
                    kind: { type: 'string' },
                    label: { type: 'string' },
                    description: { type: 'string' },
                    sla_hours: { type: 'number' },
                    config: { type: 'object' },
                    fields: { type: 'array', items: { type: 'object' } },
                  },
                  required: ['key', 'kind'],
                },
              },
              edges: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    from: { type: 'string' },
                    to: { type: 'string' },
                    branch: { type: 'string' },
                    config: { type: 'object' },
                  },
                  required: ['from', 'to'],
                },
              },
              summary: { type: 'string', description: 'One sentence describing what was built' },
            },
            required: ['nodes', 'edges', 'summary'],
          },
        },
      ],
      tool_choice: { type: 'tool', name: 'build' },
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok)
    return NextResponse.json(
      { ok: false, error: j?.error?.message || `The AI service answered ${r.status}` },
      { status: 502 },
    )
  const spec = toolUseInput<{ nodes?: unknown[] }>(j)
  if (!spec?.nodes?.length)
    return NextResponse.json(
      { ok: false, error: 'The AI did not return a workflow. Try describing it differently.' },
      { status: 502 },
    )
  return NextResponse.json({ ok: true, spec })
}
