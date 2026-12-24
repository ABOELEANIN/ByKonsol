// The fields of a step form while it is being built: new ones, changes, order, checks, and what is saved.
import { evalFormula, formulaRefs, listOptions, lookupCfg, TYPE_LABEL } from '@/features/work/forms'
import type { FieldType, FormFieldDef, Lay, LookupCfg } from '@/features/work/forms'
import { errorText } from '@/shared/lib/format'

export interface BuilderField {
  uid: string
  field_key: string
  label: string
  field_type: FieldType
  is_required: boolean
  section_name: string
  default_value: string
  options: string[] // Value List entries
  lookup?: LookupCfg | null // Data Lookup settings
  props: FieldProps // settings of the other types
  layout?: Lay | null // position on the form grid
  save_to: string // where the answer is stored on submit ('' = automatic by key, 'none' = form only)
}

const EMPTY_LOOKUP: LookupCfg = { table: '', value: '', show: [], filter: null, fill: [] }

export const NO_DEFAULT: FieldType[] = [
  'AUTO_NUMBER',
  'CALCULATED',
  'ATTACHMENT',
  'OLE_OBJECT',
  'FILE_UPLOAD',
  'CHECKBOX',
]

/** Settings of the field types that are not lists or lookups ('' while a number box is empty). */
export type FieldProps = {
  currency?: string
  decimals?: number | ''
  lockCurrency?: boolean
  prefix?: string
  digits?: number | ''
  start?: number | ''
  maxFiles?: number | ''
  accept?: string
  expr?: string
}
/** The number settings, typed in a number box. */
export type NumProp = 'decimals' | 'digits' | 'start' | 'maxFiles'

function startProps(t: FieldType): FieldProps {
  switch (t) {
    case 'CURRENCY':
      return { currency: 'EGP', decimals: 2, lockCurrency: false }
    case 'AUTO_NUMBER':
      return { prefix: 'NO-', digits: 5, start: 1 }
    case 'ATTACHMENT':
      return { maxFiles: 10, accept: '' }
    case 'OLE_OBJECT':
      return { accept: 'image/*,.pdf' }
    case 'CALCULATED':
      return { expr: '', decimals: 2 }
    default:
      return {}
  }
}

export function toDef(f: BuilderField): FormFieldDef {
  return {
    field_key: f.field_key,
    label: f.label,
    field_type: f.field_type,
    is_required: f.is_required,
    default_value: f.default_value,
    options: f.field_type === 'DROPDOWN' ? f.options : f.field_type === 'MASTER_DATA' ? f.lookup : f.props,
    master_data_table: f.field_type === 'MASTER_DATA' ? f.lookup?.table : null,
    layout: f.layout || null,
  }
}

let seq = 0

const uid = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`

export const slug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'field'

function uniqueKey(base: string, taken: string[]) {
  let k = base,
    i = 2
  while (taken.includes(k)) k = `${base}_${i++}`
  return k
}

function inCycle(start: string, fields: BuilderField[]): boolean {
  const refs = (k: string) => {
    const f = fields.find(x => x.field_key === k)
    return f?.field_type === 'CALCULATED' ? formulaRefs(String(f.props.expr || '')) : []
  }
  const seen = new Set<string>()
  const walk = (k: string): boolean => refs(k).some(r => r === start || (!seen.has(r) && (seen.add(r), walk(r))))
  return walk(start)
}

export function calcError(f: BuilderField, others: string[]): string {
  const expr = String(f.props.expr || '').trim()
  if (!expr) return 'write a formula'
  const refs = formulaRefs(expr)
  if (refs.includes(f.field_key)) return 'a formula cannot use its own field'
  const unknown = refs.filter(r => !others.includes(r))
  if (unknown.length) return `unknown field ${unknown.map(u => `[${u}]`).join(', ')}`
  try {
    evalFormula(expr, () => 1)
    return ''
  } catch (e) {
    return errorText(e) || 'formula error'
  }
}

const TWO_OPTIONS = ['Option 1', 'Option 2']

/** A field as the database keeps it (public.step_form_fields). */
interface SavedField {
  field_key: string
  label: string
  field_type: string
  is_required: boolean | null
  section_name: string | null
  default_value: string | null
  options: unknown
  master_data_table: string | null
  layout: unknown
  save_to: string | null
}

function propsOf({ options }: SavedField, t: FieldType): FieldProps {
  const own = options && typeof options === 'object' && !Array.isArray(options) && t !== 'MASTER_DATA'
  return own ? (options as FieldProps) : startProps(t)
}

export function fromSaved(f: SavedField): BuilderField {
  const t = f.field_type as FieldType
  return {
    uid: uid(),
    field_key: f.field_key,
    label: f.label,
    field_type: t,
    is_required: !!f.is_required,
    section_name: f.section_name || '',
    default_value: f.default_value || '',
    options: t === 'DROPDOWN' ? listOptions(f.options) : [],
    lookup: t === 'MASTER_DATA' ? lookupCfg(f.options, f.master_data_table) || { ...EMPTY_LOOKUP } : null,
    props: propsOf(f, t),
    layout: (f.layout as BuilderField['layout']) || null,
    save_to: f.save_to || '',
  }
}

/** A new field, in the section of the last one. */
export function newField(type: FieldType, fields: BuilderField[]): BuilderField {
  const label = TYPE_LABEL[type] || 'Field'
  return {
    uid: uid(),
    field_type: type,
    label,
    field_key: uniqueKey(
      slug(label),
      fields.map(x => x.field_key),
    ),
    is_required: false,
    section_name: fields.length ? fields[fields.length - 1].section_name : '',
    default_value: '',
    options: type === 'DROPDOWN' ? [...TWO_OPTIONS] : [],
    lookup: type === 'MASTER_DATA' ? { ...EMPTY_LOOKUP } : null,
    props: startProps(type),
    save_to: '',
  }
}

/** The fields with one changed. */
export function patched(fields: BuilderField[], u: string, patch: Partial<BuilderField>): BuilderField[] {
  return fields.map(f => {
    if (f.uid !== u) return f
    const merged = { ...f, ...patch }
    // keep the key in step with the label until the user edits the key themselves
    if (
      patch.label !== undefined &&
      f.field_key ===
        uniqueKey(
          slug(f.label),
          fields.filter(x => x.uid !== u).map(x => x.field_key),
        )
    ) {
      merged.field_key = uniqueKey(
        slug(patch.label),
        fields.filter(x => x.uid !== u).map(x => x.field_key),
      )
    }
    return merged
  })
}

/** What changes when a field gets another type. */
export function changedType(f: BuilderField, t: FieldType): Partial<BuilderField> {
  return {
    field_type: t,
    default_value: '',
    options: t === 'DROPDOWN' && f.options.length < 2 ? [...TWO_OPTIONS] : f.options,
    lookup: t === 'MASTER_DATA' ? f.lookup || { ...EMPTY_LOOKUP } : f.lookup,
    props: t === f.field_type ? f.props : startProps(t),
  }
}

/** The fields with one put before the place `to`, counted before it is taken out. */
export function moved(fields: BuilderField[], u: string, to: number): BuilderField[] {
  const from = fields.findIndex(f => f.uid === u)
  if (from < 0) return fields
  const next = [...fields]
  const [item] = next.splice(from, 1)
  next.splice(to > from ? to - 1 : to, 0, item)
  return next
}

export const sectionsOf = (fields: BuilderField[]) => Array.from(new Set(fields.map(f => f.section_name)))

/** What is still missing in the settings of a Data Lookup field. */
function lookupProblems({ label, lookup }: BuilderField, others: string[]): string[] {
  if (!lookup?.table) return [`"${label}" needs a source table`]
  const p: string[] = []
  const { filter } = lookup
  if (filter?.col && !filter.is && !others.includes(filter.field))
    p.push(`"${label}": choose the field or the value for the filter`)
  if ((lookup.fill || []).some(m => !m.col || !others.includes(m.field)))
    p.push(`"${label}": complete or remove the auto-fill rows`)
  return p
}

const digitsFit = (n: number) => n >= 1 && n <= 12
function formulaProblems(f: BuilderField, others: string[], fields: BuilderField[]): string[] {
  const e = calcError(f, others)
  return [
    ...(e ? [`"${f.label}": ${e}`] : []),
    ...(inCycle(f.field_key, fields) ? [`"${f.label}": formulas refer to each other in a circle`] : []),
  ]
}

/** What has to be corrected before the form can be saved. */
export function formProblems(fields: BuilderField[]): string[] {
  const p: string[] = []
  const keys = fields.map(f => f.field_key.toLowerCase())
  if (keys.length !== new Set(keys).size) p.push('Two fields share the same key')
  fields.forEach(f => {
    const others = fields.filter(x => x.uid !== f.uid).map(x => x.field_key)
    if (!f.label.trim()) p.push('A field has no label')
    if (f.field_type === 'DROPDOWN' && f.options.filter(o => o.trim()).length < 2)
      p.push(`"${f.label}" needs at least two options`)
    if (f.field_type === 'MASTER_DATA') p.push(...lookupProblems(f, others))
    if (f.field_type === 'CALCULATED') p.push(...formulaProblems(f, others, fields))
    if (f.field_type === 'AUTO_NUMBER' && !digitsFit(Number(f.props.digits)))
      p.push(`"${f.label}": digits must be 1 to 12`)
  })
  return p
}

/** The fields as public.fn_save_step_form takes them. */
export function toSaved(fields: BuilderField[]) {
  return fields.map(f => ({
    field_key: f.field_key,
    label: f.label,
    field_type: f.field_type,
    is_required: f.is_required,
    section_name: f.section_name,
    default_value: NO_DEFAULT.includes(f.field_type) ? '' : f.default_value,
    options:
      f.field_type === 'DROPDOWN'
        ? f.options.map(o => o.trim()).filter(Boolean)
        : f.field_type === 'MASTER_DATA'
          ? f.lookup
          : Object.keys(f.props || {}).length
            ? f.props
            : null,
    layout: f.layout || null,
    save_to: f.save_to || null,
  }))
}

function lookupSummary(l: BuilderField['lookup']): string {
  if (!l) return 'no table'
  const { field, col, is } = l.filter || {}
  const filled = (l.fill || []).map(m => m.field).filter(Boolean)
  return [
    l.table || 'no table',
    field && `by ${field}`,
    is && `${col} = ${is}`,
    l.fill?.length && `fills ${filled.join(', ')}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

const SUMMARY: Record<string, (f: BuilderField) => string> = {
  DROPDOWN: f => f.options.filter(Boolean).join(' / '),
  MASTER_DATA: f => lookupSummary(f.lookup),
  CURRENCY: ({ props }) => `${props.currency || 'EGP'}${props.lockCurrency ? ' only' : ''}`,
  AUTO_NUMBER: ({ props }) =>
    `${props.prefix || ''}${String(props.start || 1).padStart(Number(props.digits || 1), '0')}…`,
  CALCULATED: ({ props }) => (props.expr ? `= ${props.expr}` : 'no formula'),
  ATTACHMENT: ({ props }) => `up to ${props.maxFiles || 10} files`,
}
/** The settings of a field in a few words. */
export const fieldSummary = (f: BuilderField): string =>
  Object.hasOwn(SUMMARY, f.field_type) ? SUMMARY[f.field_type](f) : ''
