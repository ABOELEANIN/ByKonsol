'use client'

import { FIELD_TYPES, FieldInput, TYPE_LABEL } from '@/features/work/forms'
import type { FieldType } from '@/features/work/forms'
import { Badge, Btn, C, exo, Field, Input, mono, Select } from '@/shared/ui/kit'
import { changedType, NO_DEFAULT, sectionsOf, slug, toDef } from '../lib/formFields'
import type { BuilderField } from '../lib/formFields'
import { suggestLookup } from '../lib/lookup-suggest'
import { SaveToSetting, TypeSettings } from './FormBuilderSettings'
import type { SaveTarget } from './FormBuilderSettings'

type Update = (uid: string, patch: Partial<BuilderField>) => void

/** The value a new form starts with; not every type can have one, and a table has to be chosen first. */
function DefaultValue({ sel, accent, update }: { sel: BuilderField; accent: string; update: Update }) {
  if (NO_DEFAULT.includes(sel.field_type) || (sel.field_type === 'MASTER_DATA' && !sel.lookup?.table)) return null
  return (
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
  )
}

/** Everything that can be set for the chosen field, and what still has to be corrected in the form. */
export function FbSettings({
  sel,
  fields,
  targets,
  accent,
  problems,
  update,
}: {
  sel: BuilderField | null
  fields: BuilderField[]
  targets: SaveTarget[]
  accent: string
  problems: string[]
  update: Update
}) {
  return (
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
      <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em' }}>FIELD SETTINGS</div>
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
              onChange={v => update(sel.uid, changedType(sel, v as FieldType))}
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
                  This field holds data that the app already keeps in a table. Pick it from the table instead of typing
                  it.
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
            setProp={(k, v) => update(sel.uid, { props: { ...sel.props, [k]: v } })}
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
              {sectionsOf(fields)
                .filter(Boolean)
                .map(s => (
                  <option key={s} value={s} />
                ))}
            </datalist>
          </Field>
          <DefaultValue sel={sel} accent={accent} update={update} />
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
  )
}
