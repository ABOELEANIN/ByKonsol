'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { momentText } from '@/shared/lib/when'
import { wholeList } from '../data/work'
import { C, Input, Select, exo, mono } from '@/shared/ui/kit'
import { fieldOpts, listOptions, type FormFieldDef } from '../lib/fieldTypes'
import { checkFormula } from '../lib/formula'
import { computeValues, webAddress } from '../lib/formValues'
import { filterValue, lookupCfg } from '../lib/lookupCfg'
import { FileList, FilePicker, type FileRef } from './FormFiles'
import { withPicked } from '../lib/pickRow'
import { LookupInput, LookupRow } from './Lookup'

type Shown = (v: unknown, f: FormFieldDef, currency: unknown) => React.ReactNode
/** The kinds of field whose value is not shown as plain text */
const SHOWN = new Map<string, Shown>([
  [
    'CURRENCY',
    (v, f, currency) => {
      const digits = Number(fieldOpts(f).decimals ?? 2)
      const amount = Number(v).toLocaleString(undefined, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
      return `${amount} ${currency || ''}`
    },
  ],
  [
    'HYPERLINK',
    v => (
      <a href={webAddress(String(v))} target="_blank" rel="noopener noreferrer" style={{ color: C.blue }}>
        {String(v)}
      </a>
    ),
  ],
  ['DATETIME', v => (v ? momentText(v as string) : String(v))],
])
const areFiles = (v: unknown): v is FileRef[] => Array.isArray(v) && typeof v[0] === 'object' && 'path' in v[0]

/** Readable text for a stored value (submission history) */
export function displayValue(f: FormFieldDef | undefined, data: Record<string, unknown>, key: string): React.ReactNode {
  const v = data[key]
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  const shown = f && SHOWN.get(f.field_type)
  if (shown) return shown(v, f, data[`${key}__cur`])
  return areFiles(v) ? <FileList files={v} /> : String(v)
}

/* ---------------- The input for one field ---------------- */
let curCache: { value: string; label: string }[] | null = null
export function useCurrencies() {
  const [list, setList] = useState(curCache || [])
  useEffect(() => {
    if (curCache) return
    // the whole list: a search gives 100 rows at most, and there are more currencies than that
    wholeList(createClient(), 'CUR').then(({ data }) => {
      const known = ((data?.rows || []) as [string, { CUR_NAME?: string; ACTIVE?: string }][])
        .filter(([, row]) => row?.ACTIVE !== 'N')
        .map(([value, row]) => ({ value, label: `${value} — ${row?.CUR_NAME ?? ''}` }))
        .sort((a, b) => (a.value < b.value ? -1 : 1))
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

type FieldProps = {
  f: FormFieldDef
  fields: FormFieldDef[]
  vals: Record<string, string>
  setVals: React.Dispatch<React.SetStateAction<Record<string, string>>>
  ssId?: string
  disabled?: boolean
  accent?: string
}
/** What every kind of input gets: the field, what is filled in now, and how to change it. */
type PartProps = FieldProps & { v: string; set: (x: string) => void; pr: ReturnType<typeof fieldOpts>; accent: string }

const LongText = ({ f, v, set, disabled }: PartProps) => (
  <textarea
    aria-label={f.label}
    rows={4}
    value={v}
    disabled={disabled}
    onChange={e => set(e.target.value)}
    style={area}
  />
)

/** The size of one step of a number with this many decimals. */
const stepOf = (decimals: unknown) => String(Math.pow(10, -Number(decimals)))

const NumberInput = ({ f, v, set, pr, disabled }: PartProps) => (
  <Input
    aria-label={f.label}
    type="number"
    step={pr.decimals !== undefined && pr.decimals !== '' ? stepOf(pr.decimals) : 'any'}
    value={v}
    disabled={disabled}
    onChange={e => set(e.target.value)}
  />
)

const LargeNumber = ({ f, v, set, disabled }: PartProps) => (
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

function Money({ f, v, set, pr, vals, setVals, disabled }: PartProps) {
  const currencies = useCurrencies()
  const key = `${f.field_key}__cur`
  const cur = vals[key] || pr.currency || 'EGP'
  return (
    <div className="byk-keepgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 6 }}>
      <Input
        aria-label={`${f.label} amount`}
        type="number"
        step={stepOf(pr.decimals ?? 2)}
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
          onChange={c => setVals(s => ({ ...s, [key]: c }))}
          options={currencies.some(c => c.value === cur) ? currencies : [{ value: cur, label: cur }, ...currencies]}
        />
      )}
    </div>
  )
}

const AutoNumber = ({ v, pr }: PartProps) => (
  <div style={{ ...area, fontFamily: mono, color: C.muted }}>
    {v || `${pr.prefix || ''}${'0'.repeat(Math.max(0, Number(pr.digits || 1) - 1))}#  ·  assigned when submitted`}
  </div>
)

/** A day, a time, or both. */
const moment = (type: 'date' | 'datetime-local' | 'time') =>
  function Moment({ f, v, set, disabled }: PartProps) {
    return <Input aria-label={f.label} type={type} value={v} disabled={disabled} onChange={e => set(e.target.value)} />
  }

const YES_NO = [
  { value: 'YES', label: 'Yes' },
  { value: 'NO', label: 'No' },
]
const YesNo = ({ v, set, disabled }: PartProps) => (
  <Select value={v} onChange={set} disabled={disabled} placeholder="—" options={YES_NO} />
)

const Tick = ({ v, set, disabled }: PartProps) => (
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

const WebLink = ({ f, v, set, disabled, accent }: PartProps) => (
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
        href={webAddress(v)}
        target="_blank"
        rel="noopener noreferrer"
        style={{ alignSelf: 'center', fontFamily: mono, fontSize: 12, color: accent, whiteSpace: 'nowrap' }}
      >
        OPEN ↗
      </a>
    )}
  </div>
)

const Files = ({ f, v, set, ssId, disabled }: PartProps) => (
  <FilePicker f={f} value={v} set={set} ssId={ssId} disabled={disabled} />
)
const OneFile = ({ f, v, set, ssId, disabled }: PartProps) => (
  <FilePicker f={f} value={v} set={set} ssId={ssId} disabled={disabled} single />
)

const FORMULA_ERROR = 'Formula error'
/** The result of a calculated field, as it is shown. */
function resultOf({ f, fields, vals, pr }: PartProps) {
  try {
    if (pr.expr) checkFormula(pr.expr)
    const r = computeValues(fields, vals)[f.field_key]
    if (typeof r === 'boolean') return r ? 'Yes' : 'No'
    return r === '' || r === undefined ? '—' : String(r)
  } catch {
    return FORMULA_ERROR
  }
}
function Calculated(p: PartProps) {
  const shown = resultOf(p)
  return (
    <div
      style={{
        ...area,
        fontFamily: mono,
        color: shown === FORMULA_ERROR ? C.red : C.text,
        display: 'flex',
        justifyContent: 'space-between',
      }}
    >
      <span>{shown}</span>
      <span style={{ color: C.faint, fontSize: 12 }}>ƒ</span>
    </div>
  )
}

function MasterData({ f, fields, vals, setVals, v, disabled, accent }: PartProps) {
  const lk = lookupCfg(f.options, f.master_data_table)
  if (!lk) return <div style={{ fontFamily: exo, fontSize: 13, color: C.muted }}>No source table chosen</div>
  const pick = (x: string, row: LookupRow | null) => setVals(s => withPicked(fields, s, f.field_key, lk, x, row?.data))
  return (
    <LookupInput
      cfg={lk}
      value={v}
      onChange={pick}
      disabled={disabled}
      accent={accent}
      filterVal={filterValue(lk, vals)}
    />
  )
}

const OneOfList = ({ f, v, set, disabled }: PartProps) => (
  <Select
    value={v}
    onChange={set}
    disabled={disabled}
    placeholder="—"
    options={listOptions(f.options).map(o => ({ value: o, label: o }))}
  />
)

const Reference = ({ f, v, set, disabled }: PartProps) => (
  <Input
    aria-label={f.label}
    value={v}
    disabled={disabled}
    placeholder="Document reference or link"
    onChange={e => set(e.target.value)}
  />
)
const Text = ({ f, v, set, disabled }: PartProps) => (
  <Input
    aria-label={f.label}
    value={v}
    disabled={disabled}
    maxLength={f.field_type === 'TEXT' ? 255 : undefined}
    onChange={e => set(e.target.value)}
  />
)

const INPUTS: Partial<Record<FormFieldDef['field_type'], React.ComponentType<PartProps>>> = {
  LONG_TEXT: LongText,
  TABLE: LongText,
  NUMBER: NumberInput,
  LARGE_NUMBER: LargeNumber,
  CURRENCY: Money,
  AUTO_NUMBER: AutoNumber,
  DATE: moment('date'),
  DATETIME: moment('datetime-local'),
  TIME: moment('time'),
  YES_NO: YesNo,
  CHECKBOX: Tick,
  HYPERLINK: WebLink,
  ATTACHMENT: Files,
  OLE_OBJECT: OneFile,
  CALCULATED: Calculated,
  MASTER_DATA: MasterData,
  DROPDOWN: OneOfList,
  FILE_UPLOAD: Reference,
}

export function FieldInput({ accent = C.blue, ...given }: FieldProps) {
  const { f, vals, setVals } = given
  const Part = INPUTS[f.field_type] ?? Text
  return (
    <Part
      {...given}
      accent={accent}
      v={vals[f.field_key] ?? ''}
      set={x => setVals(s => ({ ...s, [f.field_key]: x }))}
      pr={fieldOpts(f)}
    />
  )
}
