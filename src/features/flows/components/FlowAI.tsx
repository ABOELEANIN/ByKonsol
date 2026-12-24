'use client'
import { AppIcon } from '@/shared/ui/PageIcon'
import { WORKFLOW_ICONS } from '@/shared/ui/iconMap'
import type { Json } from '@/infra/supabase/database.types'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { knowledgeDocs } from '../data/reads'
import { deleteKnowledge, insertKnowledge, updateKnowledge } from '../data/tables'
import { flowAiStatus, flowBuild, flowSavePoint } from '../data/flow'
import { setAiKey } from '../data/templates'
import { Badge, Btn, C, Drawer, Field, Input, PasswordInput, TextArea, errMsg, mono, useToast } from '@/shared/ui/kit'
import { unread, whyNot } from '@/shared/lib/answers'
import { Waiting } from '@/shared/ui/NoAnswer'
import { AiRecipients } from './AiRecipients'
import { AiSpending } from './AiSpending'
import { KIND, Kind } from './flowShared'

/** Keeps the draft in HISTORY before it is replaced. Gives the reason when that did not work: then nothing may be replaced. */
const keepDraft = async (template: string, label: string) =>
  whyNot(await flowSavePoint(createClient(), { p_template: template, p_label: label }))

// ── Ready-made workflows ─────────────────────────────────────────────────────
// Rules can name a step by its box key with "@key"; fn_flow_build swaps in the real step.
/** A workflow to build (public.fn_flow_build): boxes by key, the arrows between them and a short summary. */
type FlowSpec = {
  summary?: string
  nodes?: ({ key?: string; kind?: string; label?: string; config?: Record<string, Json> } & Record<
    string,
    Json | undefined
  >)[]
  edges?: Record<string, Json>[]
} & { [key: string]: Json | undefined }

export const RECIPES: { id: string; name: string; hint: string; ai?: boolean; spec: FlowSpec }[] = [
  {
    id: 'invoice',
    name: 'Invoice approval',
    hint: 'Receive an invoice; big amounts need a manager, then pay and tell the supplier',
    spec: {
      nodes: [
        { key: 'start', kind: 'START', config: { trigger: 'FORM' } },
        {
          key: 'recv',
          kind: 'TASK',
          label: 'Receive and check invoice',
          sla_hours: 24,
          fields: [
            { key: 'invoice_no', label: 'Invoice number' },
            { key: 'supplier', label: 'Supplier' },
            { key: 'amount', label: 'Amount', type: 'CURRENCY' },
            { key: 'due_date', label: 'Due date', type: 'DATE' },
          ],
        },
        {
          key: 'big',
          kind: 'CONDITION',
          label: 'Over 5,000?',
          config: { match: 'ALL', rules: [{ step_id: '@recv', field_key: 'amount', op: 'gt', value: '5000' }] },
        },
        {
          key: 'appr',
          kind: 'APPROVAL',
          label: 'Manager approves payment',
          config: {
            approver: 'MANAGER',
            message: 'Please approve invoice {{form.invoice_no}} from {{form.supplier}} for {{form.amount}}',
          },
        },
        { key: 'pay', kind: 'TASK', label: 'Pay invoice', sla_hours: 48 },
        {
          key: 'mail',
          kind: 'NOTIFY',
          label: 'Tell finance it is paid',
          config: { message: 'Invoice {{form.invoice_no}} from {{form.supplier}} is paid.' },
        },
        { key: 'rej', kind: 'TASK', label: 'Return invoice to supplier' },
        { key: 'end', kind: 'END', label: 'Done' },
        { key: 'end2', kind: 'END', label: 'Rejected' },
      ],
      edges: [
        { from: 'start', to: 'recv' },
        { from: 'recv', to: 'big' },
        { from: 'big', to: 'appr', branch: 'YES' },
        { from: 'big', to: 'pay', branch: 'NO' },
        { from: 'appr', to: 'pay', branch: 'YES' },
        { from: 'appr', to: 'rej', branch: 'NO' },
        { from: 'pay', to: 'mail' },
        { from: 'mail', to: 'end' },
        { from: 'rej', to: 'end2' },
      ],
    },
  },
  {
    id: 'import',
    name: 'Import clearance (FIN)',
    hint: 'Documents, customs declaration, duty approval, release and delivery to the warehouse',
    spec: {
      nodes: [
        { key: 'start', kind: 'START', config: { trigger: 'FORM' } },
        {
          key: 'docs',
          kind: 'TASK',
          label: 'Collect shipping documents',
          sla_hours: 48,
          fields: [
            { key: 'bl_no', label: 'B/L number' },
            { key: 'invoice_value', label: 'Invoice value', type: 'CURRENCY' },
            { key: 'hs_code', label: 'HS code' },
            { key: 'docs_complete', label: 'All documents received?', type: 'YES_NO' },
          ],
        },
        { key: 'ok', kind: 'DECISION', label: 'Are the documents complete?' },
        {
          key: 'chase',
          kind: 'EMAIL',
          label: 'Ask supplier for missing documents',
          config: {
            to: ['{{trigger.supplier_email}}'],
            subject: 'Missing documents for {{shipment.reference}}',
            body: 'Hello,\n\nWe are still missing documents for shipment {{shipment.reference}} (B/L {{form.bl_no}}). Please send them today.\n\nRegards',
          },
        },
        { key: 'wait', kind: 'WAIT', label: 'Wait 2 days', config: { amount: 2, unit: 'days' } },
        { key: 'decl', kind: 'TASK', label: 'Broker files customs declaration', sla_hours: 24 },
        {
          key: 'duty',
          kind: 'APPROVAL',
          label: 'Approve duty payment',
          config: {
            approver: 'MANAGER',
            message: 'Duties for {{shipment.reference}} (invoice value {{form.invoice_value}})',
          },
        },
        { key: 'rel', kind: 'TASK', label: 'Customs release received', sla_hours: 48 },
        {
          key: 'wh',
          kind: 'NOTIFY',
          label: 'Tell the warehouse',
          config: { message: 'Shipment {{shipment.reference}} is released and on its way.' },
        },
        { key: 'del', kind: 'TASK', label: 'Delivered to warehouse (GRN)' },
        { key: 'end', kind: 'END', label: 'Cleared' },
        { key: 'hold', kind: 'TASK', label: 'Escalate duty question' },
        { key: 'end2', kind: 'END', label: 'On hold' },
      ],
      edges: [
        { from: 'start', to: 'docs' },
        { from: 'docs', to: 'ok' },
        { from: 'ok', to: 'decl', branch: 'YES' },
        { from: 'ok', to: 'chase', branch: 'NO' },
        { from: 'chase', to: 'wait' },
        { from: 'wait', to: 'decl' },
        { from: 'decl', to: 'duty' },
        { from: 'duty', to: 'rel', branch: 'YES' },
        { from: 'duty', to: 'hold', branch: 'NO' },
        { from: 'rel', to: 'wh' },
        { from: 'wh', to: 'del' },
        { from: 'del', to: 'end' },
        { from: 'hold', to: 'end2' },
      ],
    },
  },
  {
    id: 'rfq',
    name: 'Freight quotation (RFQ to LSPs)',
    hint: 'Ask approved LSPs for prices, compare, approve over budget, then book',
    spec: {
      nodes: [
        { key: 'start', kind: 'START', config: { trigger: 'MANUAL' } },
        { key: 'send', kind: 'TASK', label: 'Send RFQ to approved LSPs', sla_hours: 8 },
        { key: 'wait', kind: 'WAIT', label: 'Give LSPs 2 days to answer', config: { amount: 2, unit: 'days' } },
        {
          key: 'cmp',
          kind: 'TASK',
          label: 'Compare quotations',
          fields: [
            { key: 'best_lsp', label: 'Best LSP' },
            { key: 'best_price', label: 'Best price', type: 'CURRENCY' },
          ],
        },
        {
          key: 'over',
          kind: 'CONDITION',
          label: 'Over 10,000?',
          config: { match: 'ALL', rules: [{ step_id: '@cmp', field_key: 'best_price', op: 'gt', value: '10000' }] },
        },
        { key: 'dir', kind: 'APPROVAL', label: 'Director approves the LSP', config: { approver: 'MANAGER' } },
        { key: 'book', kind: 'TASK', label: 'Book with the selected LSP' },
        { key: 'end', kind: 'END', label: 'Booked' },
        { key: 'again', kind: 'TASK', label: 'Re-negotiate' },
        { key: 'end2', kind: 'END', label: 'Not booked' },
      ],
      edges: [
        { from: 'start', to: 'send' },
        { from: 'send', to: 'wait' },
        { from: 'wait', to: 'cmp' },
        { from: 'cmp', to: 'over' },
        { from: 'over', to: 'dir', branch: 'YES' },
        { from: 'over', to: 'book', branch: 'NO' },
        { from: 'dir', to: 'book', branch: 'YES' },
        { from: 'dir', to: 'again', branch: 'NO' },
        { from: 'book', to: 'end' },
        { from: 'again', to: 'end2' },
      ],
    },
  },
  {
    id: 'onboard',
    name: 'Employee onboarding',
    hint: 'HR, IT and facilities work side by side; the manager welcomes when all are done',
    spec: {
      nodes: [
        { key: 'start', kind: 'START', config: { trigger: 'MANUAL' } },
        {
          key: 'hr',
          kind: 'TASK',
          label: 'HR prepares contract',
          fields: [
            { key: 'name', label: 'Name' },
            { key: 'start_date', label: 'Start date', type: 'DATE' },
          ],
        },
        { key: 'it', kind: 'TASK', label: 'IT prepares laptop and accounts' },
        { key: 'fac', kind: 'TASK', label: 'Facilities prepares desk and badge' },
        { key: 'mgr', kind: 'TASK', label: 'Manager welcomes the new joiner' },
        { key: 'end', kind: 'END', label: 'Onboarded' },
      ],
      edges: [
        { from: 'start', to: 'hr' },
        { from: 'hr', to: 'it' },
        { from: 'hr', to: 'fac' },
        { from: 'it', to: 'mgr' },
        { from: 'fac', to: 'mgr' },
        { from: 'mgr', to: 'end' },
      ],
    },
  },
  {
    id: 'lead',
    name: 'Lead follow-up',
    ai: true,
    hint: 'A web form sends a lead; the AI sorts it hot, warm or cold and the right follow-up runs',
    spec: {
      nodes: [
        {
          key: 'start',
          kind: 'START',
          config: {
            trigger: 'WEBHOOK',
            sample: {
              name: 'Mona',
              email: 'mona@example.com',
              message: 'We ship 40 containers a month and need a quote this week.',
            },
          },
        },
        {
          key: 'sort',
          kind: 'AI_ROUTER',
          label: 'How warm is the lead?',
          config: {
            text: '{{trigger.message}}',
            min_confidence: 0.6,
            categories: [
              { name: 'Hot', description: 'Ready to buy soon, clear volume or deadline' },
              { name: 'Warm', description: 'Interested, needs information' },
              { name: 'Cold', description: 'Just browsing or unclear' },
            ],
          },
        },
        { key: 'call', kind: 'TASK', label: 'Call the lead today', sla_hours: 8 },
        {
          key: 'info',
          kind: 'AI_WRITE',
          label: 'Draft follow-up email',
          config: {
            style: 'reply',
            instruction:
              'Write a friendly follow-up to {{trigger.name}} who wrote: {{trigger.message}}. Offer a short call.',
          },
        },
        {
          key: 'chk',
          kind: 'AI_GUARD',
          label: 'Check the email',
          config: { text: '{{vars.draft_follow_up_email.text}}', ai_check: true },
        },
        {
          key: 'send',
          kind: 'EMAIL',
          label: 'Send follow-up',
          config: {
            to: ['{{trigger.email}}'],
            subject: 'Following up on your request',
            body: '{{vars.draft_follow_up_email.text}}',
          },
        },
        { key: 'wait', kind: 'WAIT', label: 'Wait a week', config: { amount: 7, unit: 'days' } },
        {
          key: 'nudge',
          kind: 'EMAIL',
          label: 'Gentle reminder',
          config: {
            to: ['{{trigger.email}}'],
            subject: 'Still interested?',
            body: 'Hello {{trigger.name}},\n\nJust checking whether we can help with your logistics.\n\nRegards',
          },
        },
        { key: 'human', kind: 'TASK', label: 'Sales reviews the lead' },
        { key: 'end', kind: 'END', label: 'Done' },
      ],
      edges: [
        { from: 'start', to: 'sort' },
        { from: 'sort', to: 'call', config: { category: 'Hot' } },
        { from: 'sort', to: 'info', config: { category: 'Warm' } },
        { from: 'sort', to: 'wait', config: { category: 'Cold' } },
        { from: 'sort', to: 'human', config: { fallback: true } },
        { from: 'info', to: 'chk' },
        { from: 'info', to: 'human', config: { fallback: true } },
        { from: 'chk', to: 'send', branch: 'YES' },
        { from: 'chk', to: 'human', branch: 'NO' },
        { from: 'wait', to: 'nudge' },
        { from: 'call', to: 'end' },
        { from: 'send', to: 'end' },
        { from: 'nudge', to: 'end' },
        { from: 'human', to: 'end' },
      ],
    },
  },
  {
    id: 'triage',
    name: 'Customer email triage',
    ai: true,
    hint: 'The AI sorts each email; status questions are answered by an AI worker that looks up the shipment',
    spec: {
      nodes: [
        {
          key: 'start',
          kind: 'START',
          config: {
            trigger: 'WEBHOOK',
            sample: {
              from: 'customer@example.com',
              subject: 'Where is my container?',
              body: 'Hello, what is the status of shipment FOU-2611-001?',
            },
          },
        },
        {
          key: 'sort',
          kind: 'AI_ROUTER',
          label: 'What is the email about?',
          config: {
            text: '{{trigger.subject}}\n{{trigger.body}}',
            min_confidence: 0.65,
            categories: [
              { name: 'Shipment status', description: 'Asks where a shipment is or when it arrives' },
              { name: 'Billing', description: 'Invoices, payments, prices' },
              { name: 'Complaint', description: 'Unhappy, damage, delay complaint' },
            ],
          },
        },
        {
          key: 'agent',
          kind: 'AI_AGENT',
          label: 'Answer the status question',
          config: {
            goal: 'The customer {{trigger.from}} asked: {{trigger.body}}. Look up the shipment they mention and write a short, factual status reply. If you cannot find it, say so.',
            tools: [{ type: 'lookup' }],
            max_steps: 4,
            max_cost: 0.3,
            min_confidence: 0.7,
            memory_key: '{{trigger.from}}',
          },
        },
        {
          key: 'chk',
          kind: 'AI_GUARD',
          label: 'Check the reply',
          config: { text: '{{vars.answer_the_status_question.answer}}', ai_check: true },
        },
        {
          key: 'reply',
          kind: 'EMAIL',
          label: 'Send the reply',
          config: {
            to: ['{{trigger.from}}'],
            subject: 'Re: {{trigger.subject}}',
            body: '{{vars.answer_the_status_question.answer}}',
          },
        },
        { key: 'bill', kind: 'TASK', label: 'Finance answers the billing question' },
        { key: 'comp', kind: 'TASK', label: 'Manager handles the complaint', sla_hours: 4 },
        { key: 'human', kind: 'TASK', label: 'Customer service reviews' },
        { key: 'end', kind: 'END', label: 'Answered' },
      ],
      edges: [
        { from: 'start', to: 'sort' },
        { from: 'sort', to: 'agent', config: { category: 'Shipment status' } },
        { from: 'sort', to: 'bill', config: { category: 'Billing' } },
        { from: 'sort', to: 'comp', config: { category: 'Complaint' } },
        { from: 'sort', to: 'human', config: { fallback: true } },
        { from: 'agent', to: 'chk' },
        { from: 'agent', to: 'human', config: { fallback: true } },
        { from: 'chk', to: 'reply', branch: 'YES' },
        { from: 'chk', to: 'human', branch: 'NO' },
        { from: 'reply', to: 'end' },
        { from: 'bill', to: 'end' },
        { from: 'comp', to: 'end' },
        { from: 'human', to: 'end' },
      ],
    },
  },
]

function SpecPreview({ spec }: { spec: FlowSpec | null }) {
  const ns = spec?.nodes || []
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      {ns.map((n, i) => {
        const asked = String(n.kind || 'TASK').toUpperCase()
        const kind = asked in KIND ? (asked as Kind) : 'TASK'
        const k = KIND[kind]
        return (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: C.sec }}>
            <AppIcon name={WORKFLOW_ICONS[kind]} size={24} />
            <Badge color={k.color}>{k.label}</Badge>
            <span style={{ color: C.text }}>{n.label || (n.kind === 'START' ? 'Trigger' : '')}</span>
          </div>
        )
      })}
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
        {ns.length} BOXES · {(spec?.edges || []).length} ARROWS
      </div>
    </div>
  )
}

export function GalleryDrawer({
  templateId,
  hasBoxes,
  onClose,
  onBuilt,
}: {
  templateId: string
  hasBoxes: boolean
  onClose: () => void
  onBuilt: () => void
}) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [pick, setPick] = useState(RECIPES[0].id)
  const [busy, setBusy] = useState(false)
  const r = RECIPES.find(x => x.id === pick)!
  async function use(replace: boolean) {
    if (
      replace &&
      hasBoxes &&
      !window.confirm(
        'Replace the boxes on the canvas with this ready-made workflow? (Ctrl+Z will not undo this, but HISTORY keeps the old draft.)',
      )
    )
      return
    setBusy(true)
    const refused = replace && hasBoxes && (await keepDraft(templateId, `Before using the “${r.name}” template`))
    if (refused) {
      setBusy(false)
      return flash(refused, false)
    }
    const { error } = await flowBuild(supabase, {
      p_template: templateId,
      p_spec: r.spec,
      p_replace: replace,
      p_summary: `used the ready-made “${r.name}” workflow`,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    onBuilt()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="PICK ONE AND CHANGE IT TO FIT"
      title="READY-MADE WORKFLOWS"
      width={620}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          {hasBoxes && (
            <Btn variant="ghost" color={C.blue} disabled={busy} onClick={() => use(false)}>
              ADD BELOW MY BOXES
            </Btn>
          )}
          <Btn disabled={busy} onClick={() => use(true)}>
            {busy ? 'BUILDING…' : hasBoxes ? 'REPLACE MY BOXES' : 'USE THIS WORKFLOW'}
          </Btn>
        </>
      }
    >
      {toast}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {RECIPES.map(x => (
          <button
            key={x.id}
            type="button"
            aria-pressed={pick === x.id}
            onClick={() => setPick(x.id)}
            style={{
              textAlign: 'left',
              cursor: 'pointer',
              padding: '10px 12px',
              borderRadius: 8,
              border: `1px solid ${pick === x.id ? C.blue : C.border}`,
              background: pick === x.id ? `${C.blue}14` : 'transparent',
            }}
          >
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{x.name}</span>
              {x.ai && <Badge color={C.purple}>AI</Badge>}
            </div>
            <div style={{ fontSize: 13, color: C.muted, marginTop: 3, lineHeight: 1.45 }}>{x.hint}</div>
          </button>
        ))}
      </div>
      <Field label="WHAT IT CONTAINS">
        <SpecPreview spec={r.spec} />
      </Field>
      {r.ai && (
        <div style={{ fontSize: 13, color: C.amber }}>
          Uses AI boxes. Until an AI key is saved they take their fallback arrow (to a person), so the workflow still
          works.
        </div>
      )}
      <div style={{ fontSize: 13, color: C.faint }}>
        Afterwards, set who does each task in Assignments, check the boxes marked with a badge, then publish.
      </div>
    </Drawer>
  )
}

export function DescribeDrawer({
  templateId,
  hasBoxes,
  connected,
  onClose,
  onBuilt,
}: {
  templateId: string
  hasBoxes: boolean
  connected: boolean
  onClose: () => void
  onBuilt: () => void
}) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [prompt, setPrompt] = useState('')
  const [spec, setSpec] = useState<FlowSpec | null>(null)
  const [busy, setBusy] = useState(false)
  async function draft() {
    setBusy(true)
    setSpec(null)
    const j = await fetch('/api/flow/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ templateId, prompt }),
    })
      .then(r => r.json())
      .catch(() => ({ ok: false }))
    setBusy(false)
    if (!j.ok) {
      flash(j.error || 'Could not draft the workflow', false)
      return
    }
    setSpec(j.spec)
  }
  async function build(replace: boolean) {
    setBusy(true)
    const refused = replace && hasBoxes && (await keepDraft(templateId, 'Before drawing from a description'))
    if (refused) {
      setBusy(false)
      return flash(refused, false)
    }
    const { error } = await flowBuild(supabase, {
      p_template: templateId,
      p_spec: spec,
      p_replace: replace,
      p_summary: 'drew the workflow from a description',
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    onBuilt()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="TYPE IT IN PLAIN WORDS · THE BOXES ARE DRAWN FOR YOU"
      title="DESCRIBE THE WORKFLOW"
      width={600}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          {!spec ? (
            <Btn color={C.purple} disabled={busy || !connected || prompt.trim().length < 8} onClick={draft}>
              {busy ? 'DRAFTING…' : '✨ DRAFT IT'}
            </Btn>
          ) : (
            <>
              <Btn variant="ghost" color={C.purple} disabled={busy} onClick={draft}>
                TRY AGAIN
              </Btn>
              {hasBoxes && (
                <Btn variant="ghost" color={C.blue} disabled={busy} onClick={() => build(false)}>
                  ADD BELOW MY BOXES
                </Btn>
              )}
              <Btn disabled={busy} onClick={() => build(true)}>
                {hasBoxes ? 'REPLACE MY BOXES' : 'DRAW IT'}
              </Btn>
            </>
          )}
        </>
      }
    >
      {toast}
      {!connected && (
        <div style={{ fontSize: 13, color: C.amber, border: `1px solid ${C.amber}55`, borderRadius: 6, padding: 10 }}>
          This needs an AI service key. The Portal Super Admin can save one under AI SETTINGS. Meanwhile, the ready-made
          workflows work without AI.
        </div>
      )}
      <Field label="DESCRIBE IT">
        <TextArea
          rows={6}
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          disabled={!connected}
          placeholder={
            'e.g. When a supplier emails an invoice, have AI pull out the number, total and due date. If the total is over 5,000 a manager approves, then finance pays and the supplier gets an email.'
          }
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: 'transparent',
            color: C.text,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: 10,
            fontSize: 14,
          }}
        />
      </Field>
      {spec && (
        <Field label={spec.summary ? `DRAFT · ${String(spec.summary).toUpperCase()}` : 'DRAFT'}>
          <SpecPreview spec={spec} />
        </Field>
      )}
      <div style={{ fontSize: 13, color: C.faint }}>
        Nothing changes until you press DRAW IT. You can edit, move or delete any box afterwards.
      </div>
    </Drawer>
  )
}

type AiStatus = { connected: boolean; model: string; can_set: boolean }

/** The key and the model of the AI service. A model that is being typed stays when the rest of the window is read again. */
function AiKey({
  st,
  flash,
  onSaved,
}: {
  st: AiStatus
  flash: (m: string, ok?: boolean) => void
  onSaved: () => void
}) {
  const supabase = createClient()
  const [key, setKey] = useState('')
  const [typed, setModel] = useState<string | null>(null)
  const model = typed ?? (st.model || '')
  const [busy, setBusy] = useState(false)
  async function saveKey(clear = false) {
    if (clear && !window.confirm('Remove the AI key? AI boxes will take their fallback arrows.')) return
    setBusy(true)
    const { error } = await setAiKey(supabase, {
      p_key: clear ? '' : key.trim() || null,
      p_model: model || null,
    })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setKey('')
    setModel(null)
    flash(clear ? 'AI key removed' : 'Saved')
    onSaved()
  }
  return (
    <>
      <Field label={st.connected ? 'REPLACE THE AI SERVICE KEY (ANTHROPIC)' : 'AI SERVICE KEY (ANTHROPIC)'}>
        <PasswordInput
          eyeName="Show"
          autoComplete="off"
          value={key}
          onChange={e => setKey(e.target.value)}
          placeholder="sk-ant-…"
        />
      </Field>
      <Field label="MODEL">
        <Input value={model} onChange={e => setModel(e.target.value)} placeholder="claude-sonnet-5-5" />
      </Field>
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn disabled={busy || (!key.trim() && model === st.model)} onClick={() => saveKey()}>
          SAVE
        </Btn>
        {st.connected && (
          <Btn variant="ghost" color={C.red} disabled={busy} onClick={() => saveKey(true)}>
            REMOVE KEY
          </Btn>
        )}
      </div>
      <div style={{ fontSize: 13, color: C.faint, lineHeight: 1.6 }}>
        The key is kept encrypted in the database vault and is only used on the server. It is never shown again after
        saving. Each AI box shows its approximate cost per run.
      </div>
    </>
  )
}

const AiState = ({ st }: { st: AiStatus }) => (
  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
    <Badge color={st.connected ? C.green : C.amber}>{st.connected ? 'AI CONNECTED' : 'NO AI KEY YET'}</Badge>
    <span style={{ fontSize: 13, color: C.muted }}>
      {st.connected ? `AI boxes run with ${st.model}.` : 'AI boxes take their fallback arrow until a key is saved.'}
    </span>
  </div>
)

export function AiSettingsDrawer({
  company,
  onClose,
  onChanged,
}: {
  company: string
  onClose: () => void
  onChanged: () => void
}) {
  const supabase = createClient()
  const { flash, node: toast } = useToast()
  const [st, setSt] = useState<AiStatus | null>(null)
  const [docs, setDocs] = useState<{ id: string; title: string; content: string; updated_at: string }[] | null>(null)
  const [edit, setEdit] = useState<{ id?: string; title: string; content: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    const [status, texts] = await Promise.all([flowAiStatus(supabase), knowledgeDocs(supabase, company)])
    const why = unread(status, texts)
    setFailed(why)
    setSt(why ? null : status.data)
    setDocs(texts.data || [])
  }, [company, supabase])
  useEffect(() => {
    load()
  }, [company, load])
  async function saveDoc() {
    if (!edit?.title.trim()) return
    setBusy(true)
    const row = {
      tenant_id: company,
      title: edit.title.trim(),
      content: edit.content,
      updated_at: new Date().toISOString(),
    }
    const { error } = edit.id ? await updateKnowledge(supabase, edit.id, row) : await insertKnowledge(supabase, row)
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setEdit(null)
    load()
    onChanged()
  }
  async function delDoc(id: string) {
    if (!window.confirm('Delete this document? AI boxes that use it will no longer see it.')) return
    const refused = whyNot(await deleteKnowledge(supabase, id))
    if (refused) return flash(refused, false)
    load()
    onChanged()
  }
  async function fromFile(f: File) {
    if (!/\.(txt|md|csv|json)$/i.test(f.name)) {
      flash('Upload a .txt, .md, .csv or .json file (for PDFs, paste the text)', false)
      return
    }
    const text = await f.text()
    if (text.length > 200000) flash('The file is too long: only the first 200,000 characters were taken.', false)
    setEdit({ title: f.name.replace(/\.[^.]+$/, ''), content: text.slice(0, 200000) })
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="AI SERVICE AND ORGANIZATION DOCUMENTS"
      title="AI SETTINGS"
      width={620}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CLOSE
          </Btn>
        </>
      }
    >
      {toast}
      {!st ? (
        <Waiting why={failed} again={load} />
      ) : (
        <>
          <AiState st={st} />
          {st.can_set ? (
            <AiKey
              st={st}
              flash={flash}
              onSaved={() => {
                load()
                onChanged()
              }}
            />
          ) : (
            <div style={{ fontSize: 13, color: C.muted }}>
              Only the Portal Super Admin can add or change the AI key.
            </div>
          )}

          <AiSpending organization={company} flash={flash} />
          <AiRecipients organization={company} flash={flash} />

          <Field label="ORGANIZATION DOCUMENTS (KNOWLEDGE THE AI MAY USE)">
            <div style={{ display: 'grid', gap: 6 }}>
              {docs === null ? null : !docs.length ? (
                <div style={{ fontSize: 13, color: C.faint }}>
                  No documents yet. Add policies, price lists or FAQs so AI answers use your facts.
                </div>
              ) : (
                docs.map(d => (
                  <div
                    key={d.id}
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      padding: '6px 0',
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    <span style={{ flex: 1, fontSize: 14, color: C.text }}>{d.title}</span>
                    <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
                      {Math.round(d.content.length / 1000)}K CHARACTERS
                    </span>
                    <Btn
                      small
                      variant="ghost"
                      color={C.sec}
                      onClick={() => setEdit({ id: d.id, title: d.title, content: d.content })}
                    >
                      EDIT
                    </Btn>
                    <Btn small variant="ghost" color={C.red} onClick={() => delDoc(d.id)}>
                      DELETE
                    </Btn>
                  </div>
                ))
              )}
              {!edit && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <Btn small variant="ghost" color={C.purple} onClick={() => setEdit({ title: '', content: '' })}>
                    + WRITE OR PASTE
                  </Btn>
                  <label
                    style={{
                      cursor: 'pointer',
                      fontFamily: mono,
                      fontSize: 12,
                      color: C.purple,
                      border: `1px solid ${C.purple}66`,
                      borderRadius: 6,
                      padding: '5px 10px',
                    }}
                  >
                    + UPLOAD TEXT FILE
                    <input
                      type="file"
                      accept=".txt,.md,.csv,.json"
                      style={{ display: 'none' }}
                      onChange={e => {
                        const f = e.target.files?.[0]
                        if (f) fromFile(f)
                        e.target.value = ''
                      }}
                    />
                  </label>
                </div>
              )}
              {edit && (
                <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, display: 'grid', gap: 8 }}>
                  <Input
                    value={edit.title}
                    onChange={e => setEdit({ ...edit, title: e.target.value })}
                    placeholder="Title, e.g. Refund policy"
                  />
                  <textarea
                    rows={8}
                    value={edit.content}
                    onChange={e => setEdit({ ...edit, content: e.target.value })}
                    placeholder="Paste the text here"
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      background: 'transparent',
                      color: C.text,
                      border: `1px solid ${C.border}`,
                      borderRadius: 6,
                      padding: 8,
                      fontSize: 13,
                    }}
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Btn small disabled={busy || !edit.title.trim()} onClick={saveDoc}>
                      SAVE DOCUMENT
                    </Btn>
                    <Btn small variant="ghost" color={C.muted} onClick={() => setEdit(null)}>
                      CANCEL
                    </Btn>
                  </div>
                </div>
              )}
            </div>
          </Field>
        </>
      )}
    </Drawer>
  )
}
