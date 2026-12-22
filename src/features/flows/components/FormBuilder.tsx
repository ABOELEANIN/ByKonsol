'use client'

import { createClient } from '@/infra/supabase/client'
import { useState, useEffect, useMemo } from 'react'
import {
  FieldType,
  listOptions,
  lookupCfg,
  TYPE_LABEL,
  initialValues,
  withLayouts,
  FormGrid,
  FieldInput,
  FIELD_TYPES,
} from '@/features/work/forms'
import { stepFormFields, saveStepForm } from '../data/forms'
import { errMsg, C, mono, orb, Btn, exo, Empty, Field, Badge, Input, Select } from '@/shared/ui/kit'
import { suggestLookup } from '../lib/lookup-suggest'
import {
  uid,
  EMPTY_LOOKUP,
  startProps,
  toDef,
  uniqueKey,
  slug,
  calcError,
  inCycle,
  NO_DEFAULT,
} from './formBuilderShared'
import type { BuilderField, FieldProps } from './formBuilderShared'
import { useSaveTargets, savedTo, arrowBtn, TypeSettings, SaveToSetting } from './FormBuilderSettings'

export default function FormBuilder({
  stepId,
  stepName,
  accent,
  onClose,
  onSaved,
}: {
  stepId: string
  stepName: string
  accent: string
  onClose: () => void
  onSaved: (count: number) => void
}) {
  const supabase = createClient()
  const [fields, setFields] = useState<BuilderField[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'build' | 'preview'>('build')
  const [dirty, setDirty] = useState(false)
  const [dragFrom, setDragFrom] = useState<
    { kind: 'palette'; type: FieldType } | { kind: 'field'; uid: string } | null
  >(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const [pv, setPv] = useState<Record<string, string>>({})
  const targets = useSaveTargets()

  useEffect(() => {
    ;(async () => {
      const { data, error } = await stepFormFields(supabase, stepId)
      if (error) setError(errMsg(error))
      setFields(
        (data || []).map(f => {
          const t = f.field_type as FieldType
          const objectOpts =
            f.options && typeof f.options === 'object' && !Array.isArray(f.options) ? (f.options as FieldProps) : null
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
            props: t !== 'MASTER_DATA' && objectOpts ? objectOpts : startProps(t),
            layout: (f.layout as BuilderField['layout']) || null,
            save_to: f.save_to || '',
          }
        }),
      )
      setLoading(false)
    })()
  }, [stepId, supabase])

  const sel = fields.find(f => f.uid === selected) || null
  const defs = useMemo(() => fields.map(toDef), [fields])

  function change(next: BuilderField[]) {
    setFields(next)
    setDirty(true)
  }

  function addField(type: FieldType, at?: number) {
    const label = TYPE_LABEL[type] || 'Field'
    const f: BuilderField = {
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
      options: type === 'DROPDOWN' ? ['Option 1', 'Option 2'] : [],
      lookup: type === 'MASTER_DATA' ? { ...EMPTY_LOOKUP } : null,
      props: startProps(type),
      save_to: '',
    }
    const next = [...fields]
    next.splice(at ?? next.length, 0, f)
    change(next)
    setSelected(f.uid)
  }

  function update(u: string, patch: Partial<BuilderField>) {
    change(
      fields.map(f => {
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
      }),
    )
  }
  const setProp = <K extends keyof FieldProps>(u: string, k: K, val: FieldProps[K]) => {
    const f = fields.find(x => x.uid === u)
    if (f) update(u, { props: { ...f.props, [k]: val } })
  }

  function changeType(f: BuilderField, t: FieldType) {
    update(f.uid, {
      field_type: t,
      default_value: '',
      options: t === 'DROPDOWN' && f.options.length < 2 ? ['Option 1', 'Option 2'] : f.options,
      lookup: t === 'MASTER_DATA' ? f.lookup || { ...EMPTY_LOOKUP } : f.lookup,
      props: t === f.field_type ? f.props : startProps(t),
    })
  }

  function remove(u: string) {
    change(fields.filter(f => f.uid !== u))
    if (selected === u) setSelected(null)
  }

  function move(u: string, to: number) {
    const from = fields.findIndex(f => f.uid === u)
    if (from < 0) return
    const next = [...fields]
    const [item] = next.splice(from, 1)
    next.splice(to > from ? to - 1 : to, 0, item)
    change(next)
  }

  function onDrop(index: number) {
    if (!dragFrom) return
    if (dragFrom.kind === 'palette') addField(dragFrom.type, index)
    else move(dragFrom.uid, index)
    setDragFrom(null)
    setDropAt(null)
  }

  const problems = useMemo(() => {
    const p: string[] = []
    const keys = fields.map(f => f.field_key.toLowerCase())
    if (keys.length !== new Set(keys).size) p.push('Two fields share the same key')
    fields.forEach(f => {
      const others = fields.filter(x => x.uid !== f.uid).map(x => x.field_key)
      if (!f.label.trim()) p.push('A field has no label')
      if (f.field_type === 'DROPDOWN' && f.options.filter(o => o.trim()).length < 2)
        p.push(`"${f.label}" needs at least two options`)
      if (f.field_type === 'MASTER_DATA') {
        if (!f.lookup?.table) p.push(`"${f.label}" needs a source table`)
        else {
          if (f.lookup.filter?.col && !others.includes(f.lookup.filter.field))
            p.push(`"${f.label}": choose which field the filter follows`)
          if ((f.lookup.fill || []).some(m => !m.col || !others.includes(m.field)))
            p.push(`"${f.label}": complete or remove the auto-fill rows`)
        }
      }
      if (f.field_type === 'CALCULATED') {
        const e = calcError(f, others)
        if (e) p.push(`"${f.label}": ${e}`)
      }
      if (f.field_type === 'CALCULATED' && inCycle(f.field_key, fields))
        p.push(`"${f.label}": formulas refer to each other in a circle`)
      if (f.field_type === 'AUTO_NUMBER' && !(Number(f.props.digits) >= 1 && Number(f.props.digits) <= 12))
        p.push(`"${f.label}": digits must be 1 to 12`)
    })
    return p
  }, [fields])

  async function save() {
    if (problems.length) {
      setError(problems[0])
      return
    }
    setSaving(true)
    setError('')
    const payload = fields.map(f => ({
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
    const { data, error } = await saveStepForm(supabase, { p_step: stepId, p_fields: payload })
    setSaving(false)
    if (error) {
      setError(errMsg(error))
      return
    }
    setDirty(false)
    onSaved(Number(data ?? fields.length))
  }

  function close() {
    if (dirty && !window.confirm('Discard unsaved changes to this form?')) return
    onClose()
  }

  const sections = Array.from(new Set(fields.map(f => f.section_name)))

  const dropZone = (i: number) => (
    <div
      key={`dz${i}`}
      onDragOver={e => {
        e.preventDefault()
        setDropAt(i)
      }}
      onDragLeave={() => setDropAt(d => (d === i ? null : d))}
      onDrop={e => {
        e.preventDefault()
        onDrop(i)
      }}
      style={{
        height: dragFrom ? 14 : 6,
        margin: '2px 0',
        borderRadius: 4,
        transition: 'all .1s',
        background: dropAt === i ? `${accent}55` : dragFrom ? `${accent}12` : 'transparent',
        border: dropAt === i ? `1px dashed ${accent}` : '1px dashed transparent',
      }}
    />
  )

  const summary = (f: BuilderField) => {
    switch (f.field_type) {
      case 'DROPDOWN':
        return f.options.filter(Boolean).join(' / ')
      case 'MASTER_DATA':
        return `${f.lookup?.table || 'no table'}${f.lookup?.filter?.field ? ` · by ${f.lookup.filter.field}` : ''}${
          f.lookup?.fill?.length
            ? ` · fills ${f.lookup.fill
                .map(m => m.field)
                .filter(Boolean)
                .join(', ')}`
            : ''
        }`
      case 'CURRENCY':
        return `${f.props.currency || 'EGP'}${f.props.lockCurrency ? ' only' : ''}`
      case 'AUTO_NUMBER':
        return `${f.props.prefix || ''}${String(f.props.start || 1).padStart(Number(f.props.digits || 1), '0')}…`
      case 'CALCULATED':
        return f.props.expr ? `= ${f.props.expr}` : 'no formula'
      case 'ATTACHMENT':
        return `up to ${f.props.maxFiles || 10} files`
      default:
        return ''
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'stretch',
        justifyContent: 'flex-end',
      }}
    >
      <div onClick={close} style={{ flex: 1 }} />
      <div
        className="byk-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Form builder: ${stepName}`}
        style={{
          width: '80vw',
          background: C.surface,
          borderLeft: `1px solid ${C.border}`,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          className="byk-fb-head"
          style={{
            padding: '14px 22px',
            borderBottom: `1px solid ${C.border}`,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em' }}>FORM BUILDER</div>
            <div style={{ fontFamily: orb, fontWeight: 700, fontSize: 14, color: C.text }}>
              {stepName.toUpperCase()}
            </div>
          </div>
          <div style={{ display: 'flex', border: `1px solid ${C.line}`, borderRadius: 6, overflow: 'hidden' }}>
            {(['build', 'preview'] as const).map(t => (
              <button
                key={t}
                onClick={() => {
                  setTab(t)
                  if (t === 'preview') setPv(initialValues(defs))
                }}
                style={{
                  background: tab === t ? accent : 'transparent',
                  color: tab === t ? 'var(--byk-bg)' : C.sec,
                  border: 'none',
                  padding: '6px 14px',
                  fontFamily: mono,
                  fontSize: 12,
                  letterSpacing: '0.03em',
                  cursor: 'pointer',
                }}
              >
                {t.toUpperCase()}
              </button>
            ))}
          </div>
          <Btn variant="ghost" color={C.muted} onClick={close}>
            CLOSE
          </Btn>
          <Btn color={accent} disabled={saving || !dirty} onClick={save}>
            {saving ? 'SAVING…' : dirty ? 'SAVE FORM' : 'SAVED'}
          </Btn>
        </div>
        {error && (
          <div
            style={{
              padding: '8px 22px',
              background: 'rgba(239,68,68,0.1)',
              color: C.red,
              fontFamily: exo,
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <Empty>LOADING…</Empty>
        ) : tab === 'preview' ? (
          <div style={{ flex: 1, overflowY: 'auto', padding: 28, display: 'flex', justifyContent: 'center' }}>
            <div style={{ width: 'min(960px, 100%)', display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    flex: 1,
                    fontFamily: mono,
                    fontSize: 12,
                    color: C.muted,
                    letterSpacing: '0.03em',
                    lineHeight: 1.6,
                  }}
                >
                  DRAG A FIELD'S BAR TO MOVE IT · DRAG ITS CORNER ◢ TO RESIZE · ARROW KEYS ON THE BAR MOVE IT,
                  SHIFT+ARROWS RESIZE · LOOKUPS AND FORMULAS ARE LIVE
                </div>
                <Btn
                  small
                  variant="ghost"
                  color={C.muted}
                  onClick={() => change(fields.map(f => ({ ...f, layout: null })))}
                >
                  RESET LAYOUT
                </Btn>
              </div>
              {fields.length === 0 ? (
                <Empty>NO FIELDS YET</Empty>
              ) : (
                sections.map(sec => {
                  const secFields = fields.filter(f => f.section_name === sec)
                  const lays = withLayouts(secFields.map(f => ({ id: f.uid, type: f.field_type, layout: f.layout })))
                  return (
                    <div key={sec || '_'} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                      {sec && (
                        <div
                          style={{
                            fontFamily: mono,
                            fontSize: 12,
                            color: accent,
                            letterSpacing: '0.03em',
                            marginTop: 6,
                          }}
                        >
                          {sec.toUpperCase()}
                        </div>
                      )}
                      <FormGrid
                        editable
                        accent={accent}
                        lays={lays}
                        onChange={next => change(fields.map(f => (next[f.uid] ? { ...f, layout: next[f.uid] } : f)))}
                        items={secFields.map(f => ({
                          id: f.uid,
                          title: f.label,
                          node: (
                            <Field label={f.label.toUpperCase()} required={f.is_required}>
                              <FieldInput f={toDef(f)} fields={defs} vals={pv} setVals={setPv} accent={accent} />
                            </Field>
                          ),
                        }))}
                      />
                    </div>
                  )
                })
              )}
            </div>
          </div>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'grid',
              gridTemplateColumns: '210px 1fr 340px',
              minHeight: 0,
              overflowY: 'auto',
            }}
          >
            {/* Palette */}
            <div style={{ borderRight: `1px solid ${C.border}`, padding: 12, overflowY: 'auto', background: C.bg }}>
              <div
                style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em', marginBottom: 10 }}
              >
                FIELD TYPES · DRAG OR CLICK
              </div>
              {FIELD_TYPES.map(p => (
                <button
                  key={p.type}
                  draggable
                  title={p.hint}
                  onDragStart={e => {
                    e.dataTransfer.effectAllowed = 'copy'
                    e.dataTransfer.setData('text/plain', p.type)
                    setDragFrom({ kind: 'palette', type: p.type })
                  }}
                  onDragEnd={() => {
                    setDragFrom(null)
                    setDropAt(null)
                  }}
                  onClick={() => addField(p.type)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                    width: '100%',
                    textAlign: 'left',
                    padding: '7px 9px',
                    marginBottom: 5,
                    cursor: 'grab',
                    background: C.surface,
                    border: `1px solid ${C.border}`,
                    borderRadius: 7,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 24,
                      height: 24,
                      flexShrink: 0,
                      borderRadius: 5,
                      background: `${accent}18`,
                      color: accent,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: mono,
                      fontSize: 13,
                    }}
                  >
                    {p.icon}
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <div style={{ fontFamily: exo, fontSize: 13, fontWeight: 600, color: C.text }}>{p.label}</div>
                    <div style={{ fontFamily: exo, fontSize: 12, color: C.muted, lineHeight: 1.3 }}>{p.hint}</div>
                  </span>
                </button>
              ))}
            </div>

            {/* Canvas */}
            <div
              style={{ overflowY: 'auto', padding: '18px 22px' }}
              onDragOver={e => {
                if (dragFrom && fields.length === 0) {
                  e.preventDefault()
                  setDropAt(0)
                }
              }}
              onDrop={e => {
                if (fields.length === 0) {
                  e.preventDefault()
                  onDrop(0)
                }
              }}
            >
              <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em', marginBottom: 8 }}>
                {fields.length} FIELD{fields.length !== 1 ? 'S' : ''} · DRAG ⠿ TO REORDER
              </div>
              {fields.length === 0 ? (
                <div
                  style={{
                    border: `1px dashed ${dropAt === 0 ? accent : C.line}`,
                    borderRadius: 10,
                    padding: '60px 20px',
                    textAlign: 'center',
                    fontFamily: mono,
                    fontSize: 12,
                    color: C.muted,
                    letterSpacing: '0.03em',
                  }}
                >
                  DROP A FIELD HERE — OR CLICK ONE ON THE LEFT
                </div>
              ) : (
                <>
                  {fields.map((f, i) => {
                    const showSection = f.section_name && (i === 0 || fields[i - 1].section_name !== f.section_name)
                    const sum = summary(f)
                    return (
                      <div key={f.uid}>
                        {dropZone(i)}
                        {showSection && (
                          <div
                            style={{
                              fontFamily: mono,
                              fontSize: 12,
                              color: accent,
                              letterSpacing: '0.03em',
                              margin: '8px 0 4px',
                            }}
                          >
                            {f.section_name.toUpperCase()}
                          </div>
                        )}
                        <div
                          draggable
                          onDragStart={e => {
                            e.dataTransfer.effectAllowed = 'move'
                            e.dataTransfer.setData('text/plain', f.uid)
                            setDragFrom({ kind: 'field', uid: f.uid })
                          }}
                          onDragEnd={() => {
                            setDragFrom(null)
                            setDropAt(null)
                          }}
                          onClick={() => setSelected(f.uid)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: '10px 12px',
                            borderRadius: 8,
                            cursor: 'pointer',
                            background: selected === f.uid ? `${accent}12` : C.bg,
                            opacity: dragFrom?.kind === 'field' && dragFrom.uid === f.uid ? 0.4 : 1,
                            border: `1px solid ${selected === f.uid ? accent : C.border}`,
                          }}
                        >
                          <span title="Drag to reorder" style={{ cursor: 'grab', color: C.faint, fontSize: 14 }}>
                            ⠿
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.text }}>
                              {f.label || <span style={{ color: C.red }}>Untitled</span>}
                              {f.is_required && <span style={{ color: C.red, marginLeft: 4 }}>*</span>}
                            </div>
                            <div
                              style={{
                                fontFamily: mono,
                                fontSize: 12,
                                color: C.muted,
                                marginTop: 2,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {f.field_key}
                              {sum ? ` · ${sum}` : ''}
                              {(() => {
                                const t = savedTo(f, targets)
                                return t ? ` → ${t.description}` : ''
                              })()}
                            </div>
                          </div>
                          <Badge color={accent}>{(TYPE_LABEL[f.field_type] || f.field_type).toUpperCase()}</Badge>
                          <button
                            title="Move up"
                            aria-label="Move up"
                            disabled={i === 0}
                            onClick={e => {
                              e.stopPropagation()
                              move(f.uid, i - 1)
                            }}
                            style={arrowBtn(i === 0)}
                          >
                            ↑
                          </button>
                          <button
                            title="Move down"
                            aria-label="Move down"
                            disabled={i === fields.length - 1}
                            onClick={e => {
                              e.stopPropagation()
                              move(f.uid, i + 2)
                            }}
                            style={arrowBtn(i === fields.length - 1)}
                          >
                            ↓
                          </button>
                          <button
                            title="Remove field"
                            aria-label="Remove field"
                            onClick={e => {
                              e.stopPropagation()
                              remove(f.uid)
                            }}
                            style={{ ...arrowBtn(false), color: C.red }}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    )
                  })}
                  {dropZone(fields.length)}
                </>
              )}
            </div>

            {/* Properties */}
            <div
              style={{
                borderLeft: `1px solid ${C.border}`,
                padding: 18,
                overflowY: 'auto',
                background: C.bg,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em' }}>
                FIELD SETTINGS
              </div>
              {!sel ? (
                <div style={{ fontFamily: exo, fontSize: 13, color: C.muted }}>
                  Select a field to edit its label, type and settings.
                </div>
              ) : (
                <>
                  <Field label="LABEL" required>
                    <Input value={sel.label} onChange={e => update(sel.uid, { label: e.target.value })} />
                  </Field>
                  <Field label="TYPE">
                    <Select
                      value={sel.field_type}
                      onChange={v => changeType(sel, v as FieldType)}
                      options={[
                        ...FIELD_TYPES.map(t => ({ value: t.type, label: t.label })),
                        ...(FIELD_TYPES.some(t => t.type === sel.field_type)
                          ? []
                          : [{ value: sel.field_type, label: TYPE_LABEL[sel.field_type] || sel.field_type }]),
                      ]}
                    />
                  </Field>

                  {(() => {
                    if (!['TEXT', 'DROPDOWN', 'LONG_TEXT'].includes(sel.field_type)) return null
                    const sug = suggestLookup(sel.label, sel.field_key)
                    if (!sug) return null
                    return (
                      <div
                        style={{
                          border: `1px dashed ${accent}`,
                          background: `${accent}10`,
                          borderRadius: 8,
                          padding: 10,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.4 }}>
                          This field holds data that the app already keeps in a table. Pick it from the table instead of
                          typing it.
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Badge color={accent}>{sug.table}</Badge>
                          <Btn
                            small
                            color={accent}
                            onClick={() =>
                              update(sel.uid, { field_type: 'MASTER_DATA', default_value: '', lookup: sug, props: {} })
                            }
                          >
                            USE TABLE DATA
                          </Btn>
                        </div>
                      </div>
                    )
                  })()}

                  <TypeSettings
                    f={sel}
                    fields={fields}
                    accent={accent}
                    setProp={(k, v) => setProp(sel.uid, k, v)}
                    update={p => update(sel.uid, p)}
                  />

                  <SaveToSetting f={sel} targets={targets} onChange={v => update(sel.uid, { save_to: v })} />

                  {!['AUTO_NUMBER', 'CALCULATED'].includes(sel.field_type) && (
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontFamily: exo,
                        fontSize: 13,
                        color: C.sec,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={sel.is_required}
                        onChange={e => update(sel.uid, { is_required: e.target.checked })}
                      />{' '}
                      Required
                    </label>
                  )}
                  <Field label="SECTION (OPTIONAL)">
                    <Input
                      value={sel.section_name}
                      list="fb-sections"
                      onChange={e => update(sel.uid, { section_name: e.target.value })}
                      placeholder="e.g. Booking details"
                    />
                    <datalist id="fb-sections">
                      {sections.filter(Boolean).map(s => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </Field>
                  {!NO_DEFAULT.includes(sel.field_type) &&
                    !(sel.field_type === 'MASTER_DATA' && !sel.lookup?.table) && (
                      <Field label="DEFAULT VALUE">
                        <FieldInput
                          f={{ ...toDef(sel), options: toDef(sel).options }}
                          fields={[toDef(sel)]}
                          accent={accent}
                          vals={{
                            [sel.field_key]: sel.default_value,
                            [`${sel.field_key}__cur`]: sel.props.currency || 'EGP',
                          }}
                          setVals={upd => {
                            const cur = { [sel.field_key]: sel.default_value }
                            const next = typeof upd === 'function' ? upd(cur) : upd
                            update(sel.uid, { default_value: next[sel.field_key] ?? '' })
                          }}
                        />
                      </Field>
                    )}
                  <Field label="KEY (USED IN SUBMITTED DATA AND FORMULAS)">
                    <Input
                      value={sel.field_key}
                      onChange={e => update(sel.uid, { field_key: slug(e.target.value) })}
                      style={{ fontFamily: mono, fontSize: 13 }}
                    />
                  </Field>
                  <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
                    Renaming a key after records have been submitted makes older submissions show the old key.
                  </div>
                </>
              )}
              {problems.length > 0 && (
                <div style={{ marginTop: 'auto', fontFamily: exo, fontSize: 13, color: C.amber, lineHeight: 1.6 }}>
                  {problems.map(p => (
                    <div key={p}>• {p}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
