'use client'

import { TYPE_LABEL } from '@/features/work/forms'
import { Badge, C, exo, mono } from '@/shared/ui/kit'
import { fieldSummary } from '../lib/formFields'
import type { BuilderField } from '../lib/formFields'
import type { Drag } from './FbPalette'
import { arrowBtn, savedTo } from './FormBuilderSettings'
import type { SaveTarget } from './FormBuilderSettings'
import { press } from '@/shared/ui/press'

/** The fields of the form in their order. */
export function FbCanvas({
  fields,
  targets,
  selected,
  accent,
  dragFrom,
  startDrag,
  endDrag,
  dropAt,
  setDropAt,
  onDrop,
  setSelected,
  move,
  remove,
}: {
  fields: BuilderField[]
  targets: SaveTarget[]
  selected: string | null
  accent: string
  dragFrom: Drag
  startDrag: (drag: Drag) => void
  endDrag: () => void
  dropAt: number | null
  setDropAt: React.Dispatch<React.SetStateAction<number | null>>
  onDrop: (index: number) => void
  setSelected: (uid: string) => void
  move: (uid: string, to: number) => void
  remove: (uid: string) => void
}) {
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

  return (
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
            const sum = fieldSummary(f)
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
                    startDrag({ kind: 'field', uid: f.uid })
                  }}
                  onDragEnd={endDrag}
                  {...press(() => setSelected(f.uid))}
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
  )
}
