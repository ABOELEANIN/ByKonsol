// What a filled-in step form saves, and what is still missing.
import { fieldOpts, type FormFieldDef } from './fieldTypes'
import { evalFormula, type Get } from './formula'

/** An address typed without its beginning ("example.com") leads to the website, not to a page of this app. */
export const webAddress = (typed: string) => (/^([a-z]+:\/\/|mailto:)/i.test(typed) ? typed : `https://${typed}`)

/** Value of every field as it will be stored, Calculated fields included */
export function computeValues(fields: FormFieldDef[], vals: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const byKey = new Map(fields.map(f => [f.field_key, f]))
  const seen = new Set<string>()
  const get = (k: string): unknown => {
    if (k in out) return out[k]
    const f = byKey.get(k)
    if (!f) return vals[k] ?? ''
    if (seen.has(k)) return '' // circular formula
    seen.add(k)
    const v = valueOf(f, vals, get)
    out[k] = v
    return v
  }
  fields.forEach(f => get(f.field_key))
  return out
}
const filesOf = (raw: string): unknown => {
  try {
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}
/** The result of a formula, rounded as the field says; empty when it cannot be worked out. */
function calculated(f: FormFieldDef, get: Get): unknown {
  const { expr, decimals } = fieldOpts(f)
  try {
    const v = expr ? evalFormula(expr, get) : ''
    if (typeof v !== 'number') return v
    if (!isFinite(v)) return ''
    return decimals !== undefined && decimals !== '' ? Number(v.toFixed(Number(decimals))) : v
  } catch {
    return ''
  }
}
const number = (raw: string) => (raw === '' ? '' : Number(raw))
const yes = (raw: string) => (raw === '' ? '' : raw === 'YES')
/** How what was typed becomes a value; the other kinds of fields keep their text. */
const VALUE: Partial<Record<FormFieldDef['field_type'], (raw: string, f: FormFieldDef, get: Get) => unknown>> = {
  NUMBER: number,
  CURRENCY: number,
  YES_NO: yes,
  CHECKBOX: yes,
  ATTACHMENT: filesOf,
  OLE_OBJECT: filesOf,
  CALCULATED: (_, f, get) => calculated(f, get),
  HYPERLINK: raw => raw && webAddress(raw),
}
function valueOf(f: FormFieldDef, vals: Record<string, string>, get: Get): unknown {
  const raw = vals[f.field_key] ?? ''
  const read = VALUE[f.field_type]
  return read ? read(raw, f, get) : raw
}

/** What gets saved for a submission */
export function buildPayload(fields: FormFieldDef[], vals: Record<string, string>): Record<string, unknown> {
  const all = computeValues(fields, vals)
  const out: Record<string, unknown> = {}
  fields.forEach(f => {
    if (f.field_type === 'AUTO_NUMBER') return // assigned by the server
    const v = all[f.field_key]
    if (v === '' || v === undefined || v === null || (Array.isArray(v) && !v.length)) return
    out[f.field_key] = v
    if (f.field_type === 'CURRENCY')
      out[`${f.field_key}__cur`] = vals[`${f.field_key}__cur`] || fieldOpts(f).currency || ''
  })
  return out
}
export function missingRequired(fields: FormFieldDef[], vals: Record<string, string>): FormFieldDef[] {
  const all = computeValues(fields, vals)
  return fields
    .filter(f => f.is_required && !['AUTO_NUMBER', 'CALCULATED'].includes(f.field_type))
    .filter(f => {
      const v = all[f.field_key]
      return v === '' || v === undefined || v === null || (Array.isArray(v) && !v.length)
    })
}
export function initialValues(fields: FormFieldDef[]): Record<string, string> {
  const v: Record<string, string> = {}
  fields.forEach(f => {
    if (f.default_value) v[f.field_key] = f.default_value
    if (f.field_type === 'CURRENCY') v[`${f.field_key}__cur`] = fieldOpts(f).currency || 'EGP'
  })
  return v
}
