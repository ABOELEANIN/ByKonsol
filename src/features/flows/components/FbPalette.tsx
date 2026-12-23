'use client'

import { FIELD_TYPES } from '@/features/work/forms'
import type { FieldType } from '@/features/work/forms'
import { C, exo, mono } from '@/shared/ui/kit'

/** What is being dragged: a new field from the list, or one already on the form. */
export type Drag = { kind: 'palette'; type: FieldType } | { kind: 'field'; uid: string } | null

/** The kinds of fields, to drag onto the form or to click. */
export function FbPalette({
  accent,
  addField,
  startDrag,
  endDrag,
}: {
  accent: string
  addField: (type: FieldType) => void
  startDrag: (drag: Drag) => void
  endDrag: () => void
}) {
  return (
    <div style={{ borderRight: `1px solid ${C.border}`, padding: 12, overflowY: 'auto', background: C.bg }}>
      <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em', marginBottom: 10 }}>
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
            startDrag({ kind: 'palette', type: p.type })
          }}
          onDragEnd={endDrag}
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
  )
}
