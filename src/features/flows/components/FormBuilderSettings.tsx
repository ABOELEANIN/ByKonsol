'use client'

import { useCurrencies, LookupSettings } from '@/features/work/forms'
import { Field, Input, C, Btn, Select, mono, exo } from '@/shared/ui/kit'
import { useState, useEffect, type ReactNode } from 'react'
import { formSaveTargets } from '../data/forms'
import { createClient } from '@/infra/supabase/client'
import { calcError } from '../lib/formFields'
import type { BuilderField, FieldProps, NumProp } from '../lib/formFields'

type Props = {
  f: BuilderField
  fields: BuilderField[]
  accent: string
  setProp: <K extends keyof FieldProps>(k: K, v: FieldProps[K]) => void
  update: (p: Partial<BuilderField>) => void
}
const Say = ({ children, ...style }: { children: ReactNode; lineHeight?: number }) => (
  <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, ...style }}>{children}</div>
)
/** A number that belongs to a field; empty is allowed */
const NumberOf = ({ p, k, unset = '', ...limits }: NumberProps) => (
  <Input
    type="number"
    {...limits}
    value={p.f.props[k] ?? unset}
    onChange={e => p.setProp(k, e.target.value === '' ? '' : Number(e.target.value))}
  />
)
type NumberProps = { p: Props; k: NumProp; min: number; max?: number; unset?: number | '' }

const Choices = ({ f, accent, update }: Props) => (
  <Field label="LIST VALUES">
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {f.options.map((o, oi) => (
        <div key={oi} style={{ display: 'flex', gap: 6 }}>
          <Input
            value={o}
            onChange={e => update({ options: f.options.map((x, xi) => (xi === oi ? e.target.value : x)) })}
          />
          <button
            aria-label="Remove value"
            onClick={() => update({ options: f.options.filter((_, xi) => xi !== oi) })}
            style={{ ...arrowBtn(false), color: C.red }}
          >
            ×
          </button>
        </div>
      ))}
      <Btn
        small
        variant="ghost"
        color={accent}
        onClick={() => update({ options: [...f.options, `Option ${f.options.length + 1}`] })}
      >
        + ADD VALUE
      </Btn>
    </div>
  </Field>
)

const Table = ({ f, fields, accent, update }: Props) =>
  f.lookup ? (
    <LookupSettings
      cfg={f.lookup}
      accent={accent}
      onChange={c => update({ lookup: c })}
      otherFields={fields.filter(x => x.uid !== f.uid).map(x => ({ key: x.field_key, label: x.label }))}
    />
  ) : null

const Decimals = (p: Props) => (
  <Field label="DECIMAL PLACES (BLANK = ANY)">
    <NumberOf p={p} k="decimals" min={0} max={6} />
  </Field>
)

function Money(p: Props) {
  const { f, setProp } = p
  const currencies = useCurrencies()
  const chosen = f.props.currency || 'EGP'
  return (
    <>
      <Field label="CURRENCY">
        <Select
          value={chosen}
          onChange={v => setProp('currency', v)}
          options={currencies.length ? currencies : [{ value: chosen, label: chosen }]}
        />
      </Field>
      <Field label="DECIMAL PLACES">
        <NumberOf p={p} k="decimals" min={0} max={4} unset={2} />
      </Field>
      <label style={chk}>
        <input
          type="checkbox"
          checked={!!f.props.lockCurrency}
          onChange={e => setProp('lockCurrency', e.target.checked)}
        />{' '}
        Always this currency (users cannot change it)
      </label>
    </>
  )
}

function AutoNumber(p: Props) {
  const { f, accent, setProp } = p
  const { digits, start, prefix } = f.props
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 70px 80px', gap: 6 }}>
        <Field label="PREFIX">
          <Input
            value={prefix || ''}
            onChange={e => setProp('prefix', e.target.value.toUpperCase())}
            style={{ fontFamily: mono }}
          />
        </Field>
        <Field label="DIGITS">
          <NumberOf p={p} k="digits" min={1} max={12} unset={5} />
        </Field>
        <Field label="START AT">
          <NumberOf p={p} k="start" min={1} unset={1} />
        </Field>
      </div>
      <Say lineHeight={1.5}>
        First number:{' '}
        <span style={{ fontFamily: mono, color: accent }}>
          {prefix || ''}
          {String(start || 1).padStart(Number(digits || 1), '0')}
        </span>
        . Numbers are assigned when a record is submitted and run separately for each organization.
      </Say>
    </>
  )
}

const Files = (p: Props) => (
  <>
    <Field label="MAXIMUM FILES">
      <NumberOf p={p} k="maxFiles" min={1} max={50} unset={10} />
    </Field>
    <Field label="ALLOWED FILE TYPES (BLANK = ANY)">
      <Input
        value={p.f.props.accept || ''}
        placeholder=".pdf,.xlsx,image/*"
        onChange={e => p.setProp('accept', e.target.value)}
      />
    </Field>
    <Say>Files up to 25 MB each, stored privately with the shipment step.</Say>
  </>
)

const Embedded = ({ f, setProp }: Props) => (
  <>
    <Field label="ALLOWED FILE TYPES">
      <Input
        value={f.props.accept || ''}
        placeholder="image/*,.pdf"
        onChange={e => setProp('accept', e.target.value)}
      />
    </Field>
    <Say>One file embedded in the record. Images are shown inside the form.</Say>
  </>
)

/** The other fields, to be put into the formula with a click */
const Insert = ({ f, fields, setProp }: Props) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
    {fields
      .filter(x => x.uid !== f.uid)
      .map(o => (
        <button
          type="button"
          key={o.uid}
          title={`Insert ${o.label}`}
          onClick={() => setProp('expr', [f.props.expr, `[${o.field_key}]`].filter(Boolean).join(' '))}
          style={{
            fontFamily: mono,
            fontSize: 12,
            padding: '3px 6px',
            borderRadius: 4,
            border: `1px solid ${C.line}`,
            background: 'transparent',
            color: C.sec,
            cursor: 'pointer',
          }}
        >
          [{o.field_key}]
        </button>
      ))}
  </div>
)

function Formula(p: Props) {
  const { f, fields, setProp } = p
  const others = fields.filter(x => x.uid !== f.uid).map(o => o.field_key)
  const wrong = f.props.expr ? calcError(f, others) : null
  return (
    <>
      <Field label="FORMULA">
        <textarea
          aria-label="Formula"
          rows={3}
          value={f.props.expr || ''}
          onChange={e => setProp('expr', e.target.value)}
          placeholder="[quantity] * [unit_price]"
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: C.surface,
            border: `1px solid ${wrong ? C.amber : C.border}`,
            borderRadius: 6,
            padding: '9px 12px',
            color: C.text,
            fontFamily: mono,
            fontSize: 13,
          }}
        />
      </Field>
      <Insert {...p} />
      <Field label="DECIMAL PLACES FOR NUMBERS">
        <NumberOf p={p} k="decimals" min={0} max={6} />
      </Field>
      <Say lineHeight={1.6}>
        Use <b>+ − * / ^</b>, <b>&amp;</b> to join text, and <b>IF(cond, a, b)</b>, <b>ROUND(x, 2)</b>, <b>MIN</b>,{' '}
        <b>MAX</b>, <b>SUM</b>, <b>ABS</b>, <b>DAYS([eta], [etd])</b>, <b>TODAY()</b>. Comparisons: = &lt;&gt; &lt; &gt;
        &lt;= &gt;=.
      </Say>
      {wrong && <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>{wrong}</div>}
    </>
  )
}

/** What can be set for each kind of field */
const SETTINGS: Partial<Record<BuilderField['field_type'], (p: Props) => ReactNode>> = {
  DROPDOWN: Choices,
  MASTER_DATA: Table,
  NUMBER: Decimals,
  CURRENCY: Money,
  AUTO_NUMBER: AutoNumber,
  ATTACHMENT: Files,
  OLE_OBJECT: Embedded,
  CALCULATED: Formula,
  TEXT: () => <Say>Up to 255 characters. Use Long Text for more.</Say>,
  LARGE_NUMBER: () => <Say>Whole numbers of any length, kept exactly (no rounding).</Say>,
}
export function TypeSettings(p: Props) {
  const Settings = SETTINGS[p.f.field_type]
  return Settings ? <Settings {...p} /> : null
}

const chk: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontFamily: exo,
  fontSize: 13,
  color: C.sec,
  cursor: 'pointer',
}

export function arrowBtn(disabled: boolean): React.CSSProperties {
  return {
    background: 'transparent',
    border: `1px solid ${C.line}`,
    borderRadius: 4,
    width: 24,
    height: 24,
    color: disabled ? C.faint : C.sec,
    cursor: disabled ? 'default' : 'pointer',
    fontSize: 13,
    padding: 0,
  }
}

export interface SaveTarget {
  std_field: string
  target: string
  detail: string | null
  description: string
  aliases: string[]
}

let targetCache: SaveTarget[] | null = null

/** Places in the app tables a form answer can be saved to (ops.field_dictionary) */
export function useSaveTargets() {
  const [list, setList] = useState<SaveTarget[]>(targetCache || [])
  useEffect(() => {
    if (targetCache) return
    formSaveTargets(createClient()).then(({ data, error }) => {
      if (error) return // read again when the builder opens the next time
      targetCache = ((data || []) as SaveTarget[]).filter(t => t.std_field !== 'none')
      setList(targetCache)
    })
  }, [])
  return list
}

/** The table place this field's answer goes to, or null when it stays only in the form */
export function savedTo(f: BuilderField, targets: SaveTarget[]): SaveTarget | null {
  if (f.save_to === 'none') return null
  if (f.save_to) return targets.find(t => t.std_field === f.save_to) || null
  return targets.find(t => t.aliases.includes(f.field_key.toLowerCase())) || null
}

const TARGET_GROUP: Record<string, string> = {
  shipment: 'Shipment',
  leg: 'Main transport leg',
  reference: 'Shipment references',
  milestone_planned: 'Planned dates',
  milestone_actual: 'Actual dates',
  unit: 'Containers',
  cargo: 'Cargo totals',
  charge: 'Charges',
}

export function SaveToSetting({
  f,
  targets,
  onChange,
}: {
  f: BuilderField
  targets: SaveTarget[]
  onChange: (v: string) => void
}) {
  if (['FILE_UPLOAD', 'ATTACHMENT', 'OLE_OBJECT', 'TABLE'].includes(f.field_type)) return null
  const auto = targets.find(t => t.aliases.includes(f.field_key.toLowerCase())) || null
  const now = savedTo(f, targets)
  return (
    <Field label="SAVE ANSWER TO">
      <Select
        value={f.save_to}
        onChange={v => onChange(v)}
        options={[
          { value: '', label: 'Automatic' },
          { value: 'none', label: 'Only in this form' },
          ...targets.map(t => ({
            value: t.std_field,
            label: t.description,
            group: TARGET_GROUP[t.target] || t.target,
          })),
        ]}
      />
      <div style={{ fontFamily: exo, fontSize: 12, color: C.muted, marginTop: 4 }}>
        {now ? (
          <>
            <span>{TARGET_GROUP[now.target] || now.target}</span> · <span>{now.description}</span>
          </>
        ) : (
          <span>{f.save_to === '' && !auto ? 'Not saved outside this form' : 'Only in this form'}</span>
        )}
      </div>
    </Field>
  )
}
