'use client'

import { useMemo, useState } from 'react'
import { FieldInput, FormGrid, initialValues, withLayouts } from '@/features/work/forms'
import { Btn, C, Empty, Field, mono } from '@/shared/ui/kit'
import { sectionsOf, toDef } from '../lib/formFields'
import type { BuilderField } from '../lib/formFields'

/** The form as people will see it; fields can be moved and resized here. */
export function FbPreview({
  fields,
  accent,
  change,
}: {
  fields: BuilderField[]
  accent: string
  change: (next: BuilderField[]) => void
}) {
  const defs = useMemo(() => fields.map(toDef), [fields])
  const [pv, setPv] = useState<Record<string, string>>(() => initialValues(defs))
  return (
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
            DRAG A FIELD'S BAR TO MOVE IT · DRAG ITS CORNER ◢ TO RESIZE · ARROW KEYS ON THE BAR MOVE IT, SHIFT+ARROWS
            RESIZE · LOOKUPS AND FORMULAS ARE LIVE
          </div>
          <Btn small variant="ghost" color={C.muted} onClick={() => change(fields.map(f => ({ ...f, layout: null })))}>
            RESET LAYOUT
          </Btn>
        </div>
        {fields.length === 0 ? (
          <Empty>NO FIELDS YET</Empty>
        ) : (
          sectionsOf(fields).map(sec => {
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
  )
}
