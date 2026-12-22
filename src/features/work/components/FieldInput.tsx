'use client'
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { formFileUrl, uploadFormFile } from '../data/files'
import { mdxLookup } from '../data/work'
import { C, Input, Select, exo, mono } from '@/shared/ui/kit'
import { LookupInput, LookupRow, lookupCfg } from './Lookup'

export type FieldType =
  | 'TEXT'
  | 'LONG_TEXT'
  | 'NUMBER'
  | 'LARGE_NUMBER'
  | 'CURRENCY'
  | 'AUTO_NUMBER'
  | 'DATE'
  | 'DATETIME'
  | 'TIME'
  | 'YES_NO'
  | 'HYPERLINK'
  | 'ATTACHMENT'
  | 'OLE_OBJECT'
  | 'CALCULATED'
  | 'MASTER_DATA'
  | 'DROPDOWN'
  | 'TABLE'
  | 'FILE_UPLOAD'
  | 'CHECKBOX' // older types, still shown if a form uses them

export const FIELD_TYPES: { type: FieldType; label: string; icon: string; hint: string }[] = [
  { type: 'TEXT', label: 'Short Text', icon: 'Aa', hint: 'Names, references, up to 255 characters' },
  { type: 'LONG_TEXT', label: 'Long Text', icon: '¶', hint: 'Notes and multi-line details' },
  { type: 'NUMBER', label: 'Number', icon: '#', hint: 'Quantities, weights, volumes' },
  { type: 'LARGE_NUMBER', label: 'Large Number', icon: '##', hint: 'Whole numbers beyond 15 digits' },
  { type: 'CURRENCY', label: 'Currency', icon: '¤', hint: 'Amount with its currency' },
  { type: 'AUTO_NUMBER', label: 'Auto Number', icon: '№', hint: 'Assigned on submit, e.g. FOU-00042' },
  { type: 'DATE', label: 'Date', icon: '▦', hint: 'ETD, ETA, cut-off' },
  { type: 'DATETIME', label: 'Date and Time', icon: '◷', hint: 'Gate-in, loading start' },
  { type: 'TIME', label: 'Time', icon: '◔', hint: 'Time of day only' },
  { type: 'YES_NO', label: 'Yes/No', icon: '☑', hint: 'Yes or no answer' },
  { type: 'HYPERLINK', label: 'Hyperlink', icon: '↗', hint: 'Tracking page, portal link' },
  { type: 'ATTACHMENT', label: 'Attachment', icon: '⎘', hint: 'One or more files: B/L, invoice, packing list' },
  { type: 'OLE_OBJECT', label: 'OLE Object', icon: '▣', hint: 'One embedded file shown inline: photo, scan' },
  { type: 'CALCULATED', label: 'Calculated', icon: 'ƒ', hint: 'Formula from other fields' },
  { type: 'MASTER_DATA', label: 'Data Lookup', icon: '⌕', hint: 'Search master data, auto-fill' },
  { type: 'DROPDOWN', label: 'Value List', icon: '▾', hint: 'Pick one from a fixed list' },
]
export const TYPE_LABEL: Record<FieldType, string> = {
  ...(Object.fromEntries(FIELD_TYPES.map(t => [t.type, t.label])) as Record<FieldType, string>),
  TABLE: 'Long Text (old)',
  FILE_UPLOAD: 'File link (old)',
  CHECKBOX: 'Checkbox (old)',
}

/** A field as the form renders it */
export interface FormFieldDef {
  field_key: string
  label: string
  field_type: string
  is_required: boolean
  default_value?: string | null
  options?: unknown
  master_data_table?: string | null
  layout?: unknown
}
/** Settings of a field (public.form_fields.options when it is an object). */
type FieldOpts = {
  expr?: string
  decimals?: number | ''
  currency?: string
  accept?: string
  digits?: number
  lockCurrency?: boolean
  maxFiles?: number
  prefix?: string
  [key: string]: unknown
}
type ListOpt = { label?: unknown; value?: unknown }
interface FileRef {
  path: string
  name: string
  size: number
  type: string
}

const props = (f: FormFieldDef): FieldOpts =>
  f.options && typeof f.options === 'object' && !Array.isArray(f.options) ? (f.options as FieldOpts) : {}
export function listOptions(options: unknown): string[] {
  if (!options) return []
  if (Array.isArray(options))
    return options
      .map(o => (o && typeof o === 'object' ? String((o as ListOpt).label ?? (o as ListOpt).value ?? '') : String(o)))
      .filter(Boolean)
  const vs = (options as { values?: unknown }).values
  if (Array.isArray(vs)) return vs.map(String)
  return []
}

/* ---------------- Calculated fields: a small, safe formula language ----------------
   [field_key] refers to another field · numbers, "text" · + - * / % ^ · & joins text
   comparisons = <> < > <= >= · IF(cond, a, b) · ROUND(x, n) · MIN · MAX · ABS · SUM
   DAYS(later, earlier) = days between two dates · TODAY() */
type Tok = { t: 'num' | 'str' | 'ref' | 'id' | 'op' | '(' | ')' | ','; v: string }
function tokenize(s: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (c === '[') {
      const j = s.indexOf(']', i)
      if (j < 0) throw new Error('Missing ]')
      out.push({ t: 'ref', v: s.slice(i + 1, j).trim() })
      i = j + 1
      continue
    }
    if (c === '"') {
      const j = s.indexOf('"', i + 1)
      if (j < 0) throw new Error('Missing "')
      out.push({ t: 'str', v: s.slice(i + 1, j) })
      i = j + 1
      continue
    }
    if (/[0-9.]/.test(c)) {
      let j = i
      while (j < s.length && /[0-9.]/.test(s[j])) j++
      out.push({ t: 'num', v: s.slice(i, j) })
      i = j
      continue
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i
      while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++
      out.push({ t: 'id', v: s.slice(i, j).toUpperCase() })
      i = j
      continue
    }
    const two = s.slice(i, i + 2)
    if (['<=', '>=', '<>'].includes(two)) {
      out.push({ t: 'op', v: two })
      i += 2
      continue
    }
    if ('+-*/%^&=<>'.includes(c)) {
      out.push({ t: 'op', v: c })
      i++
      continue
    }
    if (c === '(' || c === ')' || c === ',') {
      out.push({ t: c, v: c })
      i++
      continue
    }
    throw new Error(`Unexpected "${c}"`)
  }
  return out
}
const PREC: Record<string, number> = {
  '=': 1,
  '<>': 1,
  '<': 1,
  '>': 1,
  '<=': 1,
  '>=': 1,
  '&': 2,
  '+': 3,
  '-': 3,
  '*': 4,
  '/': 4,
  '%': 4,
  '^': 5,
}
type Get = (key: string) => unknown
function toNum(v: unknown) {
  if (v === '' || v === null || v === undefined) return 0
  const n = Number(v)
  return isNaN(n) ? 0 : n
}
function toDate(v: unknown) {
  const d = new Date(v as string | number | Date)
  return isNaN(d.getTime()) ? null : d
}
export function evalFormula(expr: string, get: Get): unknown {
  const toks = tokenize(expr)
  let p = 0
  const peek = () => toks[p]
  function primary(): unknown {
    const t = toks[p++]
    if (!t) throw new Error('Formula ends too early')
    if (t.t === 'num') return Number(t.v)
    if (t.t === 'str') return t.v
    if (t.t === 'ref') return get(t.v)
    if (t.t === 'op' && t.v === '-') return -toNum(primary())
    if (t.t === '(') {
      const v = expr2(0)
      if (toks[p++]?.t !== ')') throw new Error('Missing )')
      return v
    }
    if (t.t === 'id') {
      if (t.v === 'TRUE') return true
      if (t.v === 'FALSE') return false
      if (toks[p]?.t !== '(') throw new Error(`Unknown name ${t.v} — put field keys in [brackets]`)
      p++
      const args: unknown[] = []
      if (toks[p]?.t !== ')') {
        do {
          args.push(expr2(0))
        } while (toks[p]?.t === ',' && ++p)
      }
      if (toks[p++]?.t !== ')') throw new Error('Missing )')
      switch (t.v) {
        case 'IF':
          return args[0] ? args[1] : args[2]
        case 'ROUND': {
          const f = Math.pow(10, toNum(args[1]))
          return Math.round(toNum(args[0]) * f) / f
        }
        case 'MIN':
          return Math.min(...args.map(toNum))
        case 'MAX':
          return Math.max(...args.map(toNum))
        case 'SUM':
          return args.reduce((s: number, a) => s + toNum(a), 0)
        case 'ABS':
          return Math.abs(toNum(args[0]))
        case 'TODAY':
          return new Date().toISOString().slice(0, 10)
        case 'DAYS': {
          const a = toDate(args[0]),
            b = toDate(args[1])
          return a && b ? Math.round((a.getTime() - b.getTime()) / 86400000) : ''
        }
        default:
          throw new Error(`Unknown function ${t.v}`)
      }
    }
    throw new Error(`Unexpected ${t.v}`)
  }
  function expr2(min: number): unknown {
    let l = primary()
    while (peek()?.t === 'op' && PREC[peek().v] >= min && PREC[peek().v] !== undefined) {
      const op = toks[p++].v
      const r = expr2(PREC[op] + (op === '^' ? 0 : 1))
      switch (op) {
        case '+':
          l = toNum(l) + toNum(r)
          break
        case '-':
          l = toNum(l) - toNum(r)
          break
        case '*':
          l = toNum(l) * toNum(r)
          break
        case '/':
          l = toNum(r) === 0 ? '' : toNum(l) / toNum(r)
          break
        case '%':
          l = toNum(r) === 0 ? '' : toNum(l) % toNum(r)
          break
        case '^':
          l = Math.pow(toNum(l), toNum(r))
          break
        case '&':
          l = `${l ?? ''}${r ?? ''}`
          break
        case '=':
          l = String(l) === String(r)
          break
        case '<>':
          l = String(l) !== String(r)
          break
        case '<':
          l = toNum(l) < toNum(r)
          break
        case '>':
          l = toNum(l) > toNum(r)
          break
        case '<=':
          l = toNum(l) <= toNum(r)
          break
        case '>=':
          l = toNum(l) >= toNum(r)
          break
      }
    }
    return l
  }
  const v = expr2(0)
  if (p < toks.length) throw new Error(`Unexpected ${toks[p].v}`)
  return v
}
export function formulaRefs(expr: string): string[] {
  return Array.from((expr || '').matchAll(/\[([^\]]+)\]/g)).map(m => m[1].trim())
}

/** Value of every field as it will be stored, Calculated fields included */
function computeValues(fields: FormFieldDef[], vals: Record<string, string>): Record<string, unknown> {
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
      const pr = props(f)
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
      return raw && !/^[a-z]+:\/\//i.test(raw) && !raw.startsWith('mailto:') ? `https://${raw}` : raw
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
    if (f.field_type === 'CURRENCY') out[`${f.field_key}__cur`] = vals[`${f.field_key}__cur`] || props(f).currency || ''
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
    if (f.field_type === 'CURRENCY') v[`${f.field_key}__cur`] = props(f).currency || 'EGP'
  })
  return v
}

/** Readable text for a stored value (submission history) */
export function displayValue(f: FormFieldDef | undefined, data: Record<string, unknown>, key: string): React.ReactNode {
  const v = data[key]
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (f?.field_type === 'CURRENCY')
    return `${Number(v).toLocaleString(undefined, { minimumFractionDigits: Number(props(f).decimals ?? 2), maximumFractionDigits: Number(props(f).decimals ?? 2) })} ${data[`${key}__cur`] || ''}`
  if (f?.field_type === 'HYPERLINK')
    return (
      <a href={String(v)} target="_blank" rel="noopener noreferrer" style={{ color: C.blue }}>
        {String(v)}
      </a>
    )
  if (f?.field_type === 'DATETIME' && v) return new Date(v as string).toLocaleString()
  if (Array.isArray(v) && v.length && typeof v[0] === 'object' && 'path' in v[0])
    return <FileList files={v as FileRef[]} />
  return String(v)
}

/* ---------------- Files ---------------- */
async function openFile(path: string) {
  const { data } = await formFileUrl(createClient(), path)
  if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener')
}
function FileList({ files, onRemove }: { files: FileRef[]; onRemove?: (i: number) => void }) {
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 3 }}>
      {files.map((x, i) => (
        <span key={x.path} style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => openFile(x.path)}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              color: C.blue,
              cursor: 'pointer',
              fontFamily: exo,
              fontSize: 13,
              textAlign: 'left',
            }}
          >
            ⎘ {x.name}
          </button>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>{(x.size / 1024).toFixed(0)} KB</span>
          {onRemove && (
            <button
              type="button"
              aria-label={`Remove ${x.name}`}
              onClick={() => onRemove(i)}
              style={{ background: 'none', border: 'none', color: C.red, cursor: 'pointer' }}
            >
              ×
            </button>
          )}
        </span>
      ))}
    </span>
  )
}
function FilePicker({
  f,
  value,
  set,
  ssId,
  disabled,
  single,
}: {
  f: FormFieldDef
  value: string
  set: (v: string) => void
  ssId?: string
  disabled?: boolean
  single?: boolean
}) {
  const pr = props(f)
  const files: FileRef[] = (() => {
    try {
      return value ? JSON.parse(value) : []
    } catch {
      return []
    }
  })()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [preview, setPreview] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const max = single ? 1 : Number(pr.maxFiles || 10)

  const firstPath = files[0]?.path
  useEffect(() => {
    const first = files[0]
    if (!single || !first || !first.type.startsWith('image/')) {
      setPreview('')
      return
    }
    formFileUrl(createClient(), first.path, 600).then(({ data }) => setPreview(data?.signedUrl || ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-sign only when the first file changes
  }, [single, firstPath])

  async function upload(list: FileList | null) {
    if (!list || !ssId) return
    setErr('')
    setBusy(true)
    const sb = createClient()
    const added: FileRef[] = []
    for (const file of Array.from(list).slice(0, Math.max(0, max - (single ? 0 : files.length)))) {
      if (file.size > 25 * 1024 * 1024) {
        setErr(`${file.name} is over 25 MB`)
        continue
      }
      const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)
      const path = `${ssId}/${crypto.randomUUID()}-${safe}`
      const { error } = await uploadFormFile(sb, path, file)
      if (error) {
        setErr(error.message)
        continue
      }
      added.push({ path, name: file.name, size: file.size, type: file.type || '' })
    }
    setBusy(false)
    if (added.length) set(JSON.stringify(single ? added.slice(0, 1) : [...files, ...added]))
    if (input.current) input.current.value = ''
  }

  if (!ssId)
    return (
      <div
        style={{
          fontFamily: exo,
          fontSize: 13,
          color: C.muted,
          border: `1px dashed ${C.line}`,
          borderRadius: 6,
          padding: '10px 12px',
        }}
      >
        {single ? 'One file, shown inline' : `Up to ${max} files`}
        {pr.accept ? ` · ${pr.accept}` : ''} — uploaded when the form is filled in
      </div>
    )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {single && preview && (
        <img
          src={preview}
          alt={files[0]?.name || ''}
          style={{
            maxWidth: '100%',
            maxHeight: 260,
            objectFit: 'contain',
            borderRadius: 6,
            border: `1px solid ${C.border}`,
            background: C.bg,
          }}
        />
      )}
      {files.length > 0 && (
        <FileList
          files={files}
          onRemove={disabled ? undefined : i => set(JSON.stringify(files.filter((_, j) => j !== i)))}
        />
      )}
      {!disabled && (single || files.length < max) && (
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            alignSelf: 'flex-start',
            cursor: busy ? 'wait' : 'pointer',
            border: `1px dashed ${C.line}`,
            borderRadius: 6,
            padding: '8px 12px',
            fontFamily: mono,
            fontSize: 12,
            letterSpacing: '0.03em',
            color: C.sec,
          }}
        >
          {busy ? 'UPLOADING…' : single && files.length ? 'REPLACE FILE' : single ? 'CHOOSE FILE' : 'ADD FILES'}
          <input
            ref={input}
            type="file"
            multiple={!single}
            accept={pr.accept || (single ? 'image/*,.pdf' : undefined)}
            disabled={busy}
            onChange={e => upload(e.target.files)}
            style={{ display: 'none' }}
          />
        </label>
      )}
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
    </div>
  )
}

/* ---------------- The input for one field ---------------- */
let curCache: { value: string; label: string }[] | null = null
export function useCurrencies() {
  const [list, setList] = useState(curCache || [])
  useEffect(() => {
    if (curCache) return
    mdxLookup(createClient(), { p_code: 'CUR', p_limit: 100 }).then(({ data }) => {
      curCache = ((data || []) as LookupRow[]).map(r => ({
        value: r.row_key,
        label: `${r.row_key} — ${r.data?.CUR_NAME ?? ''}`,
      }))
      if (!curCache.length) curCache = ['EGP', 'USD', 'EUR'].map(c => ({ value: c, label: c }))
      setList(curCache)
    })
  }, [])
  return list
}

const area: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  background: C.bg,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '9px 12px',
  color: C.text,
  fontFamily: exo,
  fontSize: 14,
}

export function FieldInput({
  f,
  fields,
  vals,
  setVals,
  ssId,
  disabled,
  accent = C.blue,
}: {
  f: FormFieldDef
  fields: FormFieldDef[]
  vals: Record<string, string>
  setVals: React.Dispatch<React.SetStateAction<Record<string, string>>>
  ssId?: string
  disabled?: boolean
  accent?: string
}) {
  const v = vals[f.field_key] ?? ''
  const set = (x: string) => setVals(s => ({ ...s, [f.field_key]: x }))
  const pr = props(f)
  const currencies = useCurrencies()
  switch (f.field_type) {
    case 'LONG_TEXT':
    case 'TABLE':
      return (
        <textarea
          aria-label={f.label}
          rows={4}
          value={v}
          disabled={disabled}
          onChange={e => set(e.target.value)}
          style={area}
        />
      )
    case 'NUMBER':
      return (
        <Input
          aria-label={f.label}
          type="number"
          step={pr.decimals !== undefined && pr.decimals !== '' ? String(Math.pow(10, -Number(pr.decimals))) : 'any'}
          value={v}
          disabled={disabled}
          onChange={e => set(e.target.value)}
        />
      )
    case 'LARGE_NUMBER':
      return (
        <Input
          aria-label={f.label}
          inputMode="numeric"
          value={v}
          disabled={disabled}
          placeholder="Whole number"
          onChange={e => set(e.target.value.replace(/[^0-9-]/g, '').replace(/(?!^)-/g, ''))}
          style={{ fontFamily: mono }}
        />
      )
    case 'CURRENCY': {
      const cur = vals[`${f.field_key}__cur`] || pr.currency || 'EGP'
      return (
        <div className="byk-keepgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 6 }}>
          <Input
            aria-label={`${f.label} amount`}
            type="number"
            step={String(Math.pow(10, -(pr.decimals ?? 2)))}
            value={v}
            disabled={disabled}
            onChange={e => set(e.target.value)}
            placeholder="0.00"
          />
          {pr.lockCurrency ? (
            <div style={{ ...area, fontFamily: mono, display: 'flex', alignItems: 'center' }}>{cur}</div>
          ) : (
            <Select
              value={cur}
              onChange={c => setVals(s => ({ ...s, [`${f.field_key}__cur`]: c }))}
              options={currencies.length ? currencies : [{ value: cur, label: cur }]}
            />
          )}
        </div>
      )
    }
    case 'AUTO_NUMBER':
      return (
        <div style={{ ...area, fontFamily: mono, color: C.muted }}>
          {v || `${pr.prefix || ''}${'0'.repeat(Math.max(0, Number(pr.digits || 1) - 1))}#  ·  assigned when submitted`}
        </div>
      )
    case 'DATE':
      return (
        <Input aria-label={f.label} type="date" value={v} disabled={disabled} onChange={e => set(e.target.value)} />
      )
    case 'DATETIME':
      return (
        <Input
          aria-label={f.label}
          type="datetime-local"
          value={v}
          disabled={disabled}
          onChange={e => set(e.target.value)}
        />
      )
    case 'TIME':
      return (
        <Input aria-label={f.label} type="time" value={v} disabled={disabled} onChange={e => set(e.target.value)} />
      )
    case 'YES_NO':
      return (
        <Select
          value={v}
          onChange={set}
          placeholder="—"
          options={[
            { value: 'YES', label: 'Yes' },
            { value: 'NO', label: 'No' },
          ]}
        />
      )
    case 'CHECKBOX':
      return (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: exo, fontSize: 14, color: C.sec }}>
          <input
            type="checkbox"
            checked={v === 'YES'}
            disabled={disabled}
            onChange={e => set(e.target.checked ? 'YES' : '')}
          />{' '}
          Yes
        </label>
      )
    case 'HYPERLINK':
      return (
        <div style={{ display: 'flex', gap: 6 }}>
          <Input
            aria-label={f.label}
            type="url"
            value={v}
            disabled={disabled}
            placeholder="https://…"
            onChange={e => set(e.target.value)}
          />
          {v && (
            <a
              href={/^[a-z]+:\/\//i.test(v) ? v : `https://${v}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ alignSelf: 'center', fontFamily: mono, fontSize: 12, color: accent, whiteSpace: 'nowrap' }}
            >
              OPEN ↗
            </a>
          )}
        </div>
      )
    case 'ATTACHMENT':
      return <FilePicker f={f} value={v} set={set} ssId={ssId} disabled={disabled} />
    case 'OLE_OBJECT':
      return <FilePicker f={f} value={v} set={set} ssId={ssId} disabled={disabled} single />
    case 'CALCULATED': {
      let shown: string
      try {
        if (pr.expr) tokenize(pr.expr)
        const r = computeValues(fields, vals)[f.field_key]
        shown = r === '' || r === undefined ? '—' : typeof r === 'boolean' ? (r ? 'Yes' : 'No') : String(r)
      } catch {
        shown = 'Formula error'
      }
      return (
        <div
          style={{
            ...area,
            fontFamily: mono,
            color: shown === 'Formula error' ? C.red : C.text,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>{shown}</span>
          <span style={{ color: C.faint, fontSize: 12 }}>ƒ</span>
        </div>
      )
    }
    case 'MASTER_DATA': {
      const lk = lookupCfg(f.options, f.master_data_table)
      if (!lk) return <div style={{ fontFamily: exo, fontSize: 13, color: C.muted }}>No source table chosen</div>
      const pick = (x: string, row: LookupRow | null) =>
        setVals(s => {
          const n: Record<string, string> = { ...s, [f.field_key]: x }
          ;(lk.fill || []).forEach(m => {
            if (m.col && m.field) n[m.field] = row ? String(row.data?.[m.col] ?? '') : ''
          })
          const changed = new Set([f.field_key, ...(lk.fill || []).map(m => m.field)])
          fields.forEach(o => {
            if (o.field_type !== 'MASTER_DATA' || o.field_key === f.field_key) return
            const oc = lookupCfg(o.options, o.master_data_table)
            if (oc?.filter?.field && changed.has(oc.filter.field) && n[oc.filter.field] !== s[oc.filter.field])
              n[o.field_key] = ''
          })
          return n
        })
      return (
        <LookupInput
          cfg={lk}
          value={v}
          onChange={pick}
          disabled={disabled}
          accent={accent}
          filterVal={lk.filter?.field ? vals[lk.filter.field] : undefined}
        />
      )
    }
    case 'DROPDOWN': {
      const opts = listOptions(f.options)
      return <Select value={v} onChange={set} placeholder="—" options={opts.map(o => ({ value: o, label: o }))} />
    }
    case 'FILE_UPLOAD':
    default:
      return (
        <Input
          aria-label={f.label}
          value={v}
          disabled={disabled}
          maxLength={f.field_type === 'TEXT' ? 255 : undefined}
          placeholder={f.field_type === 'FILE_UPLOAD' ? 'Document reference or link' : undefined}
          onChange={e => set(e.target.value)}
        />
      )
  }
}
