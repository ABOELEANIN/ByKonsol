// The SYSTEM TOOLS screen: a new tool, a copy, the draft of the AI, and the check before a tool is saved. No React.
import { FIELD_TYPES, MODULES, toCode, toKey, type SystemTool, type ToolField } from '@/lib/tools'

export type ToolDraft = Partial<SystemTool>
export type ToolUsage = { code: string; steps: number; templates: number; runs: number }

const COLOR = '#38BDF8'
const ICON = '◎'

export const blankTool = (): ToolDraft => ({
  code: '',
  name: '',
  description: '',
  color: COLOR,
  icon: ICON,
  status: 'ACTIVE',
  kind: 'FORM',
  route: '',
  url: '',
  instructions: '',
  fields: [],
  checks: [],
  modules: [],
  show_on_shipment: true,
  sort: 100,
})

export const copyOf = (t: SystemTool): ToolDraft => ({
  ...t,
  id: undefined,
  code: `${t.code}_COPY`.slice(0, 40),
  name: `${t.name} (copy)`,
  is_system: false,
})

export const filterTools = (tools: SystemTool[], words: string, status: string) =>
  tools.filter(
    t =>
      (!status || t.status === status) &&
      `${t.name} ${t.code} ${t.description || ''}`.toLowerCase().includes(words.toLowerCase()),
  )

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
/** "2 fields, 1 rule · used by 3 steps in 1 workflow · 0 results" */
export const toolFacts = (t: SystemTool, u?: ToolUsage) =>
  `${many(t.fields.length, 'field')}, ${many(t.checks.length, 'rule')}` +
  (u ? ` · used by ${many(u.steps, 'step')} in ${many(u.templates, 'workflow')} · ${many(u.runs, 'result')}` : '')

/** The question before a tool is deleted */
export function deleteQuestion(t: SystemTool, u?: ToolUsage) {
  const where =
    u && (u.steps || u.runs)
      ? `\n\nIt is used by ${u.steps} step(s) in ${u.templates} workflow(s) and has ${u.runs} saved result(s). Those steps will no longer show a tool, and the saved results are deleted.`
      : ''
  return `Delete the tool "${t.name}"?${where}\n\nThis cannot be undone.`
}

/** A tool as the AI drafts it: loose, checked field by field. */
export type AiSpec = {
  name?: string
  code?: string
  description?: string
  kind?: string
  url?: string
  instructions?: string
  icon?: string
  color?: string
  modules?: string[]
  fields?: { key?: string; label?: string; type?: string; options?: unknown; required?: boolean }[]
  checks?: { category?: string; rule?: string }[]
}
const AI_KINDS = ['FORM', 'CHECKLIST', 'AI', 'LINK']

const fieldOf = (f: NonNullable<AiSpec['fields']>[number]) => ({
  key: toKey(f.key || f.label || ''),
  label: f.label ?? '',
  type: f.type && FIELD_TYPES.includes(f.type) ? f.type : 'TEXT',
  options: Array.isArray(f.options) ? f.options.map(String) : undefined,
  required: !!f.required,
})
const lookOf = ({ kind = '', icon, color = '' }: AiSpec) => ({
  kind: AI_KINDS.includes(kind) ? (kind as SystemTool['kind']) : 'FORM',
  icon: (icon || ICON).slice(0, 2),
  color: /^#[0-9a-f]{6}$/i.test(color) ? color : COLOR,
})

export function cleanSpec(spec: AiSpec): ToolDraft {
  return {
    name: spec.name,
    code: toCode(spec.code || spec.name || ''),
    description: spec.description || '',
    url: spec.url || '',
    instructions: spec.instructions || '',
    ...lookOf(spec),
    modules: (spec.modules || []).filter(m => MODULES.includes(m)),
    fields: (spec.fields || []).map(fieldOf),
    checks: (spec.checks || []).map(c => ({ category: c.category ?? '', rule: c.rule ?? '' })),
  }
}

/**
 * The open tool with the changes of the AI. What the AI leaves out stays as it is; the code of a saved tool stays, because
 * steps use it; and a built-in screen stays one, because the AI does not know that kind.
 */
export function improved(t: ToolDraft, spec: AiSpec): ToolDraft {
  const next = cleanSpec(spec)
  const kept = (['name', 'description', 'url', 'instructions', 'icon', 'color', 'modules'] as const).filter(
    k => spec[k] === undefined,
  )
  for (const k of kept) delete next[k]
  if (t.id) delete next.code
  if (t.kind === 'BUILT_IN') delete next.kind
  return { ...t, ...next }
}

/** A field with another label: the key follows it until somebody writes a key. */
export const labelled = (f: ToolField, label: string): ToolField => ({
  ...f,
  label,
  key: !f.key || f.key === toKey(f.label) ? toKey(label) : f.key,
})

/** The list with one row moved up (-1) or down (1); at the end of the list nothing moves. */
export function moved<T>(rows: T[], i: number, by: number): T[] {
  const k = i + by
  if (k < 0 || k >= rows.length) return rows
  const next = [...rows]
  ;[next[i], next[k]] = [next[k], next[i]]
  return next
}

const words = (v: string | null | undefined) => v?.trim() || null

/** The fields as they are stored: each with a key, choices only for a list. */
const storedFields = (fields: ToolField[]) =>
  fields
    .filter(f => f.label?.trim())
    .map(f => ({
      ...f,
      key: toKey(f.key || f.label),
      label: f.label.trim(),
      options: f.type === 'DROPDOWN' ? (f.options || []).map(o => o.trim()).filter(Boolean) : undefined,
    }))

/** Where a tool of this kind leads: a built-in screen to its route, a link to its web address. */
function targetOf(t: ToolDraft) {
  const route = t.kind === 'BUILT_IN' ? words(t.route) : null
  const url = t.kind === 'LINK' ? words(t.url) : null
  let problem = ''
  if (t.kind === 'BUILT_IN' && !route) problem = 'A built-in screen needs its route'
  if (t.kind === 'LINK' && !/^https?:\/\//.test(url || ''))
    problem = 'A link needs a web address starting with https://'
  return { route, url, problem }
}

const storedSettings = (t: ToolDraft) => ({
  color: t.color,
  icon: t.icon || ICON,
  status: t.status,
  kind: t.kind,
  instructions: words(t.instructions),
  checks: (t.checks || []).filter(c => c.rule?.trim()),
  modules: t.modules || [],
  show_on_shipment: !!t.show_on_shipment,
  sort: Number(t.sort) || 100,
})

/** What is stored, or what is still missing. */
export function toolRow(t: ToolDraft) {
  const name = words(t.name)
  const code = toCode(t.code || t.name || '')
  if (!name || code.length < 2) return { problem: 'A name and a code are needed', row: null }
  const fields = storedFields(t.fields || [])
  if (new Set(fields.map(f => f.key)).size !== fields.length)
    return { problem: 'Two fields have the same key', row: null }
  const { route, url, problem } = targetOf(t)
  if (problem) return { problem, row: null }
  const row = {
    ...{ code, name, route, url, fields },
    description: words(t.description),
    ...storedSettings(t),
  }
  return { problem: null, row }
}
