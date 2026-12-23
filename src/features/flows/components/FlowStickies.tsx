'use client'
import { PointerEvent as RPE } from 'react'
import { C, exo } from '@/shared/ui/kit'
import { Ann, NOTE_COLORS } from './flowShared'
import { press } from '@/shared/ui/press'

// Sticky notes on the workflow canvas (workflow_annotations of kind NOTE).
export function FlowStickies({
  stickies,
  ro,
  noteEdit,
  setNoteEdit,
  noteText,
  setNoteText,
  saveNote,
  onNoteDown,
  onRemove,
}: {
  stickies: Ann[]
  ro: boolean
  noteEdit: string | null
  setNoteEdit: (id: string | null) => void
  noteText: string
  setNoteText: (t: string) => void
  saveNote: (a: Ann, patch: Partial<Ann>) => Promise<void>
  onNoteDown: (e: RPE, id: string) => void
  onRemove: (id: string) => void
}) {
  return (
    <>
      {stickies.map(a => {
        const col = NOTE_COLORS[a.color] || C.amber
        const editingThis = noteEdit === a.id
        return (
          <div
            key={a.id}
            style={{
              position: 'absolute',
              left: a.pos_x,
              top: a.pos_y,
              width: a.width,
              minHeight: 70,
              boxSizing: 'border-box',
              borderRadius: 6,
              background: `color-mix(in srgb, ${col} 16%, ${'var(--byk-surface)'})`,
              border: `1px solid ${col}88`,
              boxShadow: '0 6px 16px rgba(0,0,0,0.2)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              onPointerDown={e => onNoteDown(e, a.id)}
              style={{
                display: 'flex',
                gap: 4,
                alignItems: 'center',
                padding: '4px 6px',
                cursor: ro ? 'default' : 'move',
                borderBottom: `1px solid ${col}44`,
              }}
            >
              {!ro &&
                Object.entries(NOTE_COLORS).map(([k, v]) => (
                  <button
                    key={k}
                    type="button"
                    aria-label={`${k} note`}
                    onPointerDown={e => e.stopPropagation()}
                    onClick={() => saveNote(a, { color: k })}
                    style={{
                      width: 10,
                      height: 10,
                      padding: 0,
                      borderRadius: '50%',
                      cursor: 'pointer',
                      background: v,
                      border: a.color === k ? `2px solid ${C.text}` : '1px solid transparent',
                    }}
                  />
                ))}
              <span style={{ flex: 1 }} />
              {!ro && (
                <button
                  type="button"
                  aria-label="Delete note"
                  onPointerDown={e => e.stopPropagation()}
                  onClick={() => onRemove(a.id)}
                  style={{
                    cursor: 'pointer',
                    border: 'none',
                    background: 'none',
                    color: C.muted,
                    fontSize: 13,
                    padding: 0,
                  }}
                >
                  ✕
                </button>
              )}
            </div>
            {editingThis ? (
              <textarea
                autoFocus
                value={noteText}
                onChange={e => setNoteText(e.target.value)}
                onBlur={() => saveNote(a, { text: noteText })}
                onPointerDown={e => e.stopPropagation()}
                onKeyDown={e => {
                  if (e.key === 'Escape') setNoteEdit(null)
                }}
                rows={4}
                placeholder="Why does this path exist?"
                style={{
                  flex: 1,
                  resize: 'none',
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: C.text,
                  fontFamily: exo,
                  fontSize: 13,
                  padding: 8,
                }}
              />
            ) : (
              <div
                onPointerDown={e => e.stopPropagation()}
                {...(!ro &&
                  press(() => {
                    setNoteEdit(a.id)
                    setNoteText(a.text)
                  }))}
                style={{
                  padding: 8,
                  fontSize: 13,
                  color: a.text ? C.text : C.faint,
                  whiteSpace: 'pre-wrap',
                  cursor: ro ? 'default' : 'text',
                  lineHeight: 1.45,
                }}
              >
                {a.text || 'Click to write a note'}
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}
