'use client'

import { FieldType, LookupCfg, Lay, FormFieldDef, formulaRefs, evalFormula } from '@/features/work/forms'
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

export const EMPTY_LOOKUP: LookupCfg = { table: '', value: '', show: [], filter: null, fill: [] }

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

export function startProps(t: FieldType): FieldProps {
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

export let seq = 0

export const uid = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`

export const slug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'field'

export function uniqueKey(base: string, taken: string[]) {
  let k = base,
    i = 2
  while (taken.includes(k)) k = `${base}_${i++}`
  return k
}

export function inCycle(start: string, fields: BuilderField[]): boolean {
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
