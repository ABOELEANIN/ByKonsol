'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { mdxLookup } from '../data/work'
import { C, Input, Select, exo, mono } from '@/shared/ui/kit'
import { rowsOf } from '@/shared/lib/answers'
import { fieldOpts, listOptions, type FormFieldDef } from '../lib/fieldTypes'
import { checkFormula } from '../lib/formula'
import { computeValues } from '../lib/formValues'
import { lookupCfg } from '../lib/lookupCfg'
import { FileList, FilePicker, type FileRef } from './FormFiles'
import { LookupInput, LookupRow } from './Lookup'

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

/* ---------------- The input for one field ---------------- */
let curCache: { value: string; label: string }[] | null = null
export function useCurrencies() {
  const [list, setList] = useState(curCache || [])
  useEffect(() => {
    if (curCache) return
    mdxLookup(createClient(), { p_code: 'CUR', p_limit: 100 }).then(({ data }) => {
      const known = rowsOf<LookupRow>(data).map(r => ({
        value: r.row_key,
        label: `${r.row_key} — ${r.data?.CUR_NAME ?? ''}`,
      }))
      if (known.length) curCache = known // an empty answer is not kept: the next form asks again
      setList(known.length ? known : ['EGP', 'USD', 'EUR'].map(c => ({ value: c, label: c })))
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
              disabled={disabled}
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
          disabled={disabled}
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
      return (
        <Select
          value={v}
          onChange={set}
          disabled={disabled}
          placeholder="—"
          options={opts.map(o => ({ value: o, label: o }))}
        />
      )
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
