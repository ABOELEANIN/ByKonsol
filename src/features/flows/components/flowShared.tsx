'use client'
import { useEffect, useRef, useState } from 'react'
import { Btn, C, Field, Input, Select, exo, mono } from '@/shared/ui/kit'

// ── Types ────────────────────────────────────────────────────────────────────
export type Kind =
  | 'START'
  | 'TASK'
  | 'DECISION'
  | 'APPROVAL'
  | 'CONDITION'
  | 'WAIT'
  | 'EMAIL'
  | 'WEBHOOK'
  | 'NOTIFY'
  | 'END'
  | 'SUBFLOW'
  | 'AI_AGENT'
  | 'AI_ROUTER'
  | 'AI_EXTRACT'
  | 'AI_WRITE'
  | 'AI_GUARD'
/** One tool an AI agent box may use. */
export type AgentTool = {
  type?: string
  name?: string
  description?: string
  approval?: boolean
  department_ids?: string[]
  url?: string
  method?: string
}
/** One category of an AI router box, or one field of an AI extract box (edited as rows of text). */
export type ListRow = Record<string, string>
/**
 * The settings of one box (workflow_nodes.config). Which keys a box uses depends on its kind; the node
 * drawer edits them as text first, so some keys hold the typed text until the box is saved.
 */
export interface NodeConfig {
  // START
  trigger?: string
  token?: string
  schedule?: { every?: string; at?: string; weekday?: number; monthday?: number }
  sample?: unknown
  // steps and approvals
  documents?: { key: string; label: string; required?: boolean }[]
  approver?: string
  question?: string
  // CONDITION / arrows
  match?: string
  rules?: Rule[]
  // WAIT, EMAIL, NOTIFY, WEBHOOK
  amount?: number | string
  unit?: string
  to?: string | string[]
  subject?: string
  body?: string
  message?: string
  department_ids?: string[]
  function_ids?: string[]
  url?: string
  method?: string
  headers?: string | Record<string, string>
  retries?: number
  // SUBFLOW
  template_id?: string
  // AI boxes
  goal?: string
  tools?: AgentTool[]
  knowledge_ids?: string[]
  memory_key?: string
  max_steps?: number
  max_cost?: number
  min_confidence?: number
  out_key?: string
  categories?: ListRow[]
  fields?: ListRow[]
  instruction?: string
  text?: string
  language?: string
  style?: string
  fallback?: string
  checks?: { personal?: boolean; words?: string | string[]; custom?: string } & Record<string, unknown>
  ai_check?: boolean
  /** pinned output: test runs reuse it instead of running the box */
  pin?: { outcome?: string | null; data?: unknown } | null
  [key: string]: unknown
}
/** The settings of one arrow (workflow_edges.config): its rules, or the AI router category it follows. */
export type EdgeConfig = {
  rules?: Rule[]
  match?: string
  category?: string
  is_else?: boolean
  [key: string]: unknown
}

/** A saved version of a workflow (public.fn_flow_snapshot): its boxes, arrows and steps. */
export type Snapshot = {
  nodes?: { id: string; kind: string; label: string | null; step_id: string | null; config?: NodeConfig }[]
  edges?: { from_node: string; to_node: string; branch: string | null }[]
  steps?: Step[]
}

export interface WNode {
  id: string
  kind: Kind
  label: string | null
  step_id: string | null
  config: NodeConfig
  pos_x: number
  pos_y: number
}
export interface WEdge {
  id: string
  from_node: string
  to_node: string
  branch: 'YES' | 'NO' | null
  config: EdgeConfig
  created_at: string
}
export interface Step {
  id: string
  name: string
  description: string | null
  phase_id: string
  sla_hours: number | null
  is_optional: boolean
  is_external: boolean
  dependency_mode: 'ALL' | 'ANY'
  tool_type?: string | null
}
export interface Phase {
  id: string
  name: string
  position: number
}
export interface FField {
  step_id: string
  field_key: string
  label: string
  field_type: string
}
export interface Rule {
  step_id: string
  field_key: string
  op: string
  value: string
}
export interface Issue {
  severity: 'ERROR' | 'WARNING'
  node_id: string | null
  message: string
}
export interface Ann {
  id: string
  kind: 'NOTE' | 'GROUP'
  text: string
  color: string
  pos_x: number
  pos_y: number
  width: number
  node_ids: string[]
  collapsed: boolean
}
export type Slot = { after: string | null; branch: 'YES' | 'NO' | null; before: string | null; x: number; y: number }
export interface VarGroup {
  title: string
  items: { token: string; label: string }[]
}

export const W = 240,
  H = 92
export const BRANCHING: Kind[] = ['CONDITION', 'DECISION', 'APPROVAL', 'AI_GUARD']
export const AI_KINDS: Kind[] = ['AI_AGENT', 'AI_ROUTER', 'AI_EXTRACT', 'AI_WRITE', 'AI_GUARD']
export const FALLBACK_KINDS: Kind[] = ['AI_AGENT', 'AI_ROUTER', 'AI_EXTRACT', 'AI_WRITE', 'SUBFLOW']
export const STEP_KINDS: Kind[] = ['TASK', 'DECISION', 'APPROVAL']
export const KIND: Record<Kind, { label: string; color: string; icon: string; hint: string }> = {
  START: { label: 'TRIGGER', color: C.amber, icon: '⚡', hint: 'What starts a run' },
  TASK: { label: 'TASK', color: C.blue, icon: '☐', hint: 'Work for a department or function, with its form' },
  DECISION: {
    label: 'YES / NO',
    color: C.purple,
    icon: '?',
    hint: 'A person answers Yes or No; the flow follows the answer',
  },
  APPROVAL: { label: 'APPROVAL', color: '#EC4899', icon: '✔', hint: 'Pauses and asks a manager to Approve or Reject' },
  CONDITION: {
    label: 'IF / ELSE',
    color: C.orange,
    icon: '⑂',
    hint: 'Checks form data automatically and picks a path',
  },
  WAIT: { label: 'WAIT', color: '#14B8A6', icon: '⏱', hint: 'Pauses for minutes, hours or days, then continues' },
  EMAIL: { label: 'EMAIL', color: '#60A5FA', icon: '✉', hint: 'Sends an email; placeholders fill in real details' },
  WEBHOOK: {
    label: 'OUTSIDE TOOL',
    color: '#F472B6',
    icon: '⇄',
    hint: 'Calls another app (web address); retries if it fails',
  },
  NOTIFY: { label: 'NOTIFY', color: C.green, icon: '🔔', hint: 'In-app message to departments or functions' },
  END: { label: 'END', color: '#94A3B8', icon: '■', hint: 'The run is finished on this path' },
  SUBFLOW: {
    label: 'SUB-WORKFLOW',
    color: '#0EA5E9',
    icon: '⧉',
    hint: 'Runs another workflow as one block and waits for it to finish',
  },
  AI_AGENT: {
    label: 'AI WORKER',
    color: '#8B5CF6',
    icon: '✦',
    hint: 'Give the AI a goal and tools; it decides the steps itself, within your limits',
  },
  AI_ROUTER: {
    label: 'AI SORTER',
    color: '#D946EF',
    icon: '⤨',
    hint: 'Reads a message and sends the run down the arrow of the right category',
  },
  AI_EXTRACT: {
    label: 'AI READER',
    color: '#6366F1',
    icon: '⊞',
    hint: 'Pulls clean fields (number, total, date…) out of an email, text or PDF',
  },
  AI_WRITE: {
    label: 'AI WRITER',
    color: '#A855F7',
    icon: '✎',
    hint: 'Writes a summary, a reply or a translation from earlier data',
  },
  AI_GUARD: {
    label: 'SAFETY CHECK',
    color: '#F43F5E',
    icon: '⛨',
    hint: 'Checks text before it goes out: secrets, card numbers, rude words, made-up facts',
  },
}
export const AI_PALETTE: Kind[] = ['AI_AGENT', 'AI_ROUTER', 'AI_EXTRACT', 'AI_WRITE', 'AI_GUARD', 'SUBFLOW']
export const PALETTE: Kind[] = [
  'TASK',
  'DECISION',
  'APPROVAL',
  'CONDITION',
  'WAIT',
  'EMAIL',
  'WEBHOOK',
  'NOTIFY',
  'END',
]
export const NOTE_COLORS: Record<string, string> = {
  amber: '#FBBF24',
  blue: '#38BDF8',
  green: '#22C55E',
  pink: '#F472B6',
  purple: '#A855F7',
  grey: '#94A3B8',
}
const OPS: { v: string; l: string; needs: boolean }[] = [
  { v: 'eq', l: 'is', needs: true },
  { v: 'neq', l: 'is not', needs: true },
  { v: 'contains', l: 'contains', needs: true },
  { v: 'gt', l: 'is more than', needs: true },
  { v: 'gte', l: 'is at least', needs: true },
  { v: 'lt', l: 'is less than', needs: true },
  { v: 'lte', l: 'is at most', needs: true },
  { v: 'is_yes', l: 'is Yes', needs: false },
  { v: 'is_no', l: 'is No', needs: false },
  { v: 'empty', l: 'is empty', needs: false },
  { v: 'not_empty', l: 'is filled in', needs: false },
]
const RULE_SKIP = ['TABLE', 'ATTACHMENT', 'OLE_OBJECT', 'FILE_UPLOAD']
export const branchLabel = (from: WNode | undefined, b: 'YES' | 'NO') =>
  from?.kind === 'APPROVAL'
    ? b === 'YES'
      ? 'APPROVED'
      : 'REJECTED'
    : from?.kind === 'AI_GUARD'
      ? b === 'YES'
        ? 'SAFE'
        : 'BLOCKED'
      : b
const areaStyle = (font: string) => ({
  width: '100%',
  boxSizing: 'border-box' as const,
  background: 'transparent',
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: 8,
  fontFamily: font,
  fontSize: 14,
})

export function ruleText(rules: Rule[], match: string | undefined, fields: FField[]) {
  return rules
    .map((r, i) => {
      const f = fields.find(x => x.step_id === r.step_id && x.field_key === r.field_key)
      const op = OPS.find(o => o.v === r.op)
      return `${i ? (match === 'ANY' ? 'or ' : 'and ') : 'if '}${f?.label || r.field_key || '?'} ${op?.l || r.op}${op?.needs ? ` ${r.value || '…'}` : ''}`
    })
    .join(' ')
}

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 172800) return 'yesterday'
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

// ── Rules editor ─────────────────────────────────────────────────────────────
export function Rules({
  rules,
  setRules,
  match,
  setMatch,
  steps,
  fields,
  yesText,
  readOnly,
}: {
  rules: Rule[]
  setRules: (r: Rule[]) => void
  match: string
  setMatch: (m: string) => void
  steps: Step[]
  fields: FField[]
  yesText: string
  readOnly?: boolean
}) {
  const ruleSteps = [...steps, { id: 'vars', name: 'AI and sub-workflow results' } as Step].filter(x =>
    fields.some(f => f.step_id === x.id && !RULE_SKIP.includes(f.field_type)),
  )
  return (
    <>
      <Field label={yesText}>
        <Select
          value={match}
          onChange={setMatch}
          options={[
            { value: 'ALL', label: 'All rules are true (AND)' },
            { value: 'ANY', label: 'Any rule is true (OR)' },
          ]}
        />
      </Field>
      {ruleSteps.length === 0 && (
        <div style={{ fontSize: 13, color: C.amber }}>Rules read the form of a step. Build a form on a step first.</div>
      )}
      {rules.map((r, i) => {
        const sf = fields.filter(f => f.step_id === r.step_id && !RULE_SKIP.includes(f.field_type))
        const op = OPS.find(o => o.v === r.op)
        const set = (p: Partial<Rule>) => setRules(rules.map((x, j) => (j === i ? { ...x, ...p } : x)))
        return (
          <div
            key={i}
            style={{
              border: `1px solid ${C.border}`,
              borderRadius: 8,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontFamily: mono,
                fontSize: 12,
                color: C.faint,
                letterSpacing: '0.03em',
              }}
            >
              <span>{i === 0 ? 'IF' : match === 'ANY' ? 'OR' : 'AND'}</span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setRules(rules.filter((_, j) => j !== i))}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: C.red,
                    cursor: 'pointer',
                    fontFamily: mono,
                    fontSize: 12,
                  }}
                >
                  REMOVE
                </button>
              )}
            </div>
            <Select
              value={r.step_id}
              placeholder="Step…"
              onChange={v => set({ step_id: v, field_key: '' })}
              options={ruleSteps.map(x => ({ value: x.id, label: x.name }))}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Select
                value={r.field_key}
                placeholder="Field…"
                onChange={v => set({ field_key: v })}
                options={sf.map(f => ({ value: f.field_key, label: f.label }))}
              />
              <Select
                value={r.op}
                onChange={v => set({ op: v })}
                options={OPS.map(o => ({ value: o.v, label: o.l }))}
              />
            </div>
            {op?.needs && (
              <Input value={r.value} onChange={e => set({ value: e.target.value })} placeholder="Value, e.g. 500" />
            )}
          </div>
        )
      })}
      {!readOnly && (
        <div>
          <Btn
            small
            variant="ghost"
            color={C.orange}
            onClick={() => setRules([...rules, { step_id: '', field_key: '', op: 'gt', value: '' }])}
          >
            + ADD RULE
          </Btn>
        </div>
      )}
    </>
  )
}

export function Chips({
  items,
  value,
  set,
}: {
  items: { id: string; name: string }[]
  value: string[]
  set: (v: string[]) => void
}) {
  if (!items.length) return <span style={{ fontSize: 13, color: C.faint }}>None in this organization</span>
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {items.map(i => {
        const on = value.includes(i.id)
        return (
          <button
            key={i.id}
            type="button"
            aria-pressed={on}
            onClick={() => set(on ? value.filter(x => x !== i.id) : [...value, i.id])}
            style={{
              cursor: 'pointer',
              padding: '4px 10px',
              borderRadius: 4,
              fontSize: 13,
              border: `1px solid ${on ? C.green : C.border}`,
              background: on ? `${C.green}18` : 'transparent',
              color: on ? C.text : C.muted,
            }}
          >
            {on ? '✓ ' : ''}
            {i.name}
          </button>
        )
      })}
    </div>
  )
}

// ── Smart variable picker ────────────────────────────────────────────────────
// A text box that offers the data available at this point of the flow. Type "{{" or press the button.
export function VarInput({
  value,
  onChange,
  groups,
  area,
  rows = 5,
  placeholder,
  code,
}: {
  value: string
  onChange: (v: string) => void
  groups: VarGroup[]
  area?: boolean
  rows?: number
  placeholder?: string
  code?: boolean
}) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  function typed(v: string, caret: number | null) {
    onChange(v)
    const m = v.slice(0, caret ?? v.length).match(/\{\{\s*([\w.]*)$/)
    if (m) {
      setQ(m[1])
      setOpen(true)
    } else if (open && q) setOpen(false)
  }
  function insert(token: string) {
    const el = ref.current
    const start = el?.selectionStart ?? value.length,
      end = el?.selectionEnd ?? value.length
    let before = value.slice(0, start)
    const m = before.match(/\{\{\s*[\w.]*$/)
    if (m) before = before.slice(0, before.length - m[0].length)
    const ins = `{{${token}}}`
    onChange(before + ins + value.slice(end))
    setOpen(false)
    setQ('')
    requestAnimationFrame(() => {
      if (el) {
        el.focus()
        const p = before.length + ins.length
        el.setSelectionRange?.(p, p)
      }
    })
  }
  const ql = q.toLowerCase()
  const shown = groups
    .map(g => ({
      ...g,
      items: g.items.filter(i => !ql || i.token.toLowerCase().includes(ql) || i.label.toLowerCase().includes(ql)),
    }))
    .filter(g => g.items.length)
  const style = area ? areaStyle(code ? mono : exo) : undefined
  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      {area ? (
        <textarea
          ref={ref}
          value={value}
          rows={rows}
          placeholder={placeholder}
          style={style}
          onChange={e => typed(e.target.value, e.target.selectionStart)}
        />
      ) : (
        <input
          ref={ref}
          value={value}
          placeholder={placeholder}
          onChange={e => typed(e.target.value, e.target.selectionStart)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: C.bg,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: '9px 74px 9px 12px',
            color: C.text,
            fontFamily: code ? mono : exo,
            fontSize: 14,
            outline: 'none',
          }}
        />
      )}
      <button
        type="button"
        onClick={() => {
          setQ('')
          setOpen(o => !o)
        }}
        title="Insert data from the shipment, the trigger or an earlier step"
        style={{
          position: 'absolute',
          right: 6,
          top: area ? 6 : '50%',
          transform: area ? undefined : 'translateY(-50%)',
          cursor: 'pointer',
          fontFamily: mono,
          fontSize: 12,
          border: `1px solid ${C.purple}66`,
          background: C.surface,
          color: C.purple,
          borderRadius: 4,
          padding: '2px 6px',
        }}
      >
        {'{ } DATA'}
      </button>
      {open && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            zIndex: 5,
            right: 0,
            top: '100%',
            marginTop: 4,
            width: 320,
            maxHeight: 300,
            overflowY: 'auto',
            background: C.surface,
            border: `1px solid ${C.border}`,
            borderRadius: 8,
            boxShadow: '0 12px 30px rgba(0,0,0,0.35)',
            padding: 6,
          }}
        >
          {!shown.length && <div style={{ fontSize: 13, color: C.faint, padding: 8 }}>Nothing matches “{q}”.</div>}
          {shown.map(g => (
            <div key={g.title} style={{ marginBottom: 4 }}>
              <div
                style={{
                  fontFamily: mono,
                  fontSize: 11,
                  color: C.faint,
                  letterSpacing: '0.03em',
                  padding: '6px 6px 2px',
                }}
              >
                {g.title.toUpperCase()}
              </div>
              {g.items.map(i => (
                <button
                  key={i.token}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => insert(i.token)}
                  style={{
                    display: 'flex',
                    width: '100%',
                    justifyContent: 'space-between',
                    gap: 8,
                    cursor: 'pointer',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 4,
                    padding: '5px 6px',
                    textAlign: 'left',
                    color: C.text,
                    fontSize: 13,
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = `${C.purple}18`)}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                >
                  <span>{i.label}</span>
                  <code style={{ fontSize: 12, color: C.faint }}>{i.token}</code>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export { FLOW_CLIP_KEY as CLIP } from '@/infra/cache/privateKeys'
export type Pt = { x: number; y: number }
export type Drag = {
  mode: 'node' | 'pan' | 'link' | 'note' | 'group' | 'marquee'
  id?: string
  branch?: 'YES' | 'NO' | null
  sx: number
  sy: number
  ox: number
  oy: number
  moved?: boolean
  add?: boolean
  origins?: Record<string, Pt>
  w0?: Pt
}
export type Diff = {
  label: string
  marks: Record<string, 'ADDED' | 'CHANGED'>
  removed: string[]
  arrowsAdded: number
  arrowsRemoved: number
}
export type Lock = { mine: boolean; can_edit: boolean; by?: string; since?: string }
