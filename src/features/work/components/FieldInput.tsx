'use client'
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { formFileUrl, uploadFormFile } from '../data/files'
import { mdxLookup } from '../data/work'
import { C, Input, Select, exo, mono } from '@/shared/ui/kit'
import { fieldOpts, listOptions, type FormFieldDef } from '../lib/fieldTypes'
import { checkFormula } from '../lib/formula'
import { computeValues } from '../lib/formValues'
import { lookupCfg } from '../lib/lookupCfg'
import { LookupInput, LookupRow } from './Lookup'

interface FileRef {
  path: string
  name: string
  size: number
  type: string
}

/** Readable text for a stored value (submission history) */
export function displayValue(f: FormFieldDef | undefined, data: Record<string, unknown>, key: string): React.ReactNode {
  const v = data[key]
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (f?.field_type === 'CURRENCY')
    return `${Number(v).toLocaleString(undefined, { minimumFractionDigits: Number(fieldOpts(f).decimals ?? 2), maximumFractionDigits: Number(fieldOpts(f).decimals ?? 2) })} ${data[`${key}__cur`] || ''}`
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
  const pr = fieldOpts(f)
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
  const pr = fieldOpts(f)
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
        if (pr.expr) checkFormula(pr.expr)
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
