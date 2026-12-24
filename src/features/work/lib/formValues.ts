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
function valueOf(f: FormFieldDef, vals: Record<string, string>, get: Get): unknown {
  const raw = vals[f.field_key] ?? ''
  switch (f.field_type) {
    case 'NUMBER':
    case 'CURRENCY':
      return raw === '' ? '' : Number(raw)
    case 'YES_NO':
    case 'CHECKBOX':
      return raw === '' ? '' : raw === 'YES'
    case 'ATTACHMENT':
    case 'OLE_OBJECT':
      try {
        return raw ? JSON.parse(raw) : []
      } catch {
        return []
      }
    case 'CALCULATED': {
      const pr = fieldOpts(f)
      if (!pr.expr) return ''
      try {
        const v = evalFormula(pr.expr, k => get(k))
        if (typeof v === 'number' && isFinite(v) && pr.decimals !== undefined && pr.decimals !== '')
          return Number(v.toFixed(Number(pr.decimals)))
        return typeof v === 'number' && !isFinite(v) ? '' : v
      } catch {
        return ''
      }
    }
    case 'HYPERLINK':
      return raw && webAddress(raw)
    default:
      return raw
  }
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
