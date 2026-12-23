'use client'

import { useCurrencies, LookupSettings } from '@/features/work/forms'
import { Field, Input, C, Btn, Select, mono, exo } from '@/shared/ui/kit'
import { useState, useEffect } from 'react'
import { formSaveTargets } from '../data/forms'
import { createClient } from '@/infra/supabase/client'
import { calcError } from '../lib/formFields'
import type { BuilderField, FieldProps, NumProp } from '../lib/formFields'

export function TypeSettings({
  f,
  fields,
  accent,
  setProp,
  update,
}: {
  f: BuilderField
  fields: BuilderField[]
  accent: string
  setProp: <K extends keyof FieldProps>(k: K, v: FieldProps[K]) => void
  update: (p: Partial<BuilderField>) => void
}) {
  const currencies = useCurrencies()
  const others = fields.filter(x => x.uid !== f.uid)
  const num = (k: NumProp, v: string) => setProp(k, v === '' ? '' : Number(v))
  switch (f.field_type) {
    case 'DROPDOWN':
      return (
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
    case 'MASTER_DATA':
      return f.lookup ? (
        <LookupSettings
          cfg={f.lookup}
          accent={accent}
          onChange={c => update({ lookup: c })}
          otherFields={others.map(x => ({ key: x.field_key, label: x.label }))}
        />
      ) : null
    case 'NUMBER':
      return (
        <Field label="DECIMAL PLACES (BLANK = ANY)">
          <Input
            type="number"
            min={0}
            max={6}
            value={f.props.decimals ?? ''}
            onChange={e => num('decimals', e.target.value)}
          />
        </Field>
      )
    case 'CURRENCY':
      return (
        <>
          <Field label="CURRENCY">
            <Select
              value={f.props.currency || 'EGP'}
              onChange={v => setProp('currency', v)}
              options={
                currencies.length
                  ? currencies
                  : [{ value: f.props.currency || 'EGP', label: f.props.currency || 'EGP' }]
              }
            />
          </Field>
          <Field label="DECIMAL PLACES">
            <Input
              type="number"
              min={0}
              max={4}
              value={f.props.decimals ?? 2}
              onChange={e => num('decimals', e.target.value)}
            />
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
    case 'AUTO_NUMBER': {
      const digits = Number(f.props.digits || 1),
        start = Number(f.props.start || 1)
      return (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 70px 80px', gap: 6 }}>
            <Field label="PREFIX">
              <Input
                value={f.props.prefix || ''}
                onChange={e => setProp('prefix', e.target.value.toUpperCase())}
                style={{ fontFamily: mono }}
              />
            </Field>
            <Field label="DIGITS">
              <Input
                type="number"
                min={1}
                max={12}
                value={f.props.digits ?? 5}
                onChange={e => num('digits', e.target.value)}
              />
            </Field>
            <Field label="START AT">
              <Input type="number" min={1} value={f.props.start ?? 1} onChange={e => num('start', e.target.value)} />
            </Field>
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
            First number:{' '}
            <span style={{ fontFamily: mono, color: accent }}>
              {f.props.prefix || ''}
              {String(start).padStart(digits, '0')}
            </span>
            . Numbers are assigned when a record is submitted and run separately for each organization.
          </div>
        </>
      )
    }
    case 'ATTACHMENT':
      return (
        <>
          <Field label="MAXIMUM FILES">
            <Input
              type="number"
              min={1}
              max={50}
              value={f.props.maxFiles ?? 10}
              onChange={e => num('maxFiles', e.target.value)}
            />
          </Field>
          <Field label="ALLOWED FILE TYPES (BLANK = ANY)">
            <Input
              value={f.props.accept || ''}
              placeholder=".pdf,.xlsx,image/*"
              onChange={e => setProp('accept', e.target.value)}
            />
          </Field>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.muted }}>
            Files up to 25 MB each, stored privately with the shipment step.
          </div>
        </>
      )
    case 'OLE_OBJECT':
      return (
        <>
          <Field label="ALLOWED FILE TYPES">
            <Input
              value={f.props.accept || ''}
              placeholder="image/*,.pdf"
              onChange={e => setProp('accept', e.target.value)}
            />
          </Field>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.muted }}>
            One file embedded in the record. Images are shown inside the form.
          </div>
        </>
      )
    case 'CALCULATED': {
      const err = calcError(
        f,
        others.map(o => o.field_key),
      )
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
                border: `1px solid ${err && f.props.expr ? C.amber : C.border}`,
                borderRadius: 6,
                padding: '9px 12px',
                color: C.text,
                fontFamily: mono,
                fontSize: 13,
              }}
            />
          </Field>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {others.map(o => (
              <button
                type="button"
                key={o.uid}
                title={`Insert ${o.label}`}
                onClick={() => setProp('expr', `${f.props.expr || ''}${f.props.expr ? ' ' : ''}[${o.field_key}]`)}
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
          <Field label="DECIMAL PLACES FOR NUMBERS">
            <Input
              type="number"
              min={0}
              max={6}
              value={f.props.decimals ?? ''}
              onChange={e => num('decimals', e.target.value)}
            />
          </Field>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, lineHeight: 1.6 }}>
            Use <b>+ − * / ^</b>, <b>&amp;</b> to join text, and <b>IF(cond, a, b)</b>, <b>ROUND(x, 2)</b>, <b>MIN</b>,{' '}
            <b>MAX</b>, <b>SUM</b>, <b>ABS</b>, <b>DAYS([eta], [etd])</b>, <b>TODAY()</b>. Comparisons: = &lt;&gt; &lt;
            &gt; &lt;= &gt;=.
          </div>
          {err && f.props.expr ? <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>{err}</div> : null}
        </>
      )
    }
    case 'TEXT':
      return (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.muted }}>
          Up to 255 characters. Use Long Text for more.
        </div>
      )
    case 'LARGE_NUMBER':
      return (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.muted }}>
          Whole numbers of any length, kept exactly (no rounding).
        </div>
      )
    default:
      return null
  }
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
