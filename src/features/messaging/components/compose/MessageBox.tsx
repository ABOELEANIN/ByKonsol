'use client'
import { useState } from 'react'
import { EditorContent } from '@tiptap/react'
import { C, exo } from '@/shared/ui/kit'
import { hasFiles, type ComposerModel } from '../../hooks/useComposer'

/** The text of the e-mail, where files can be dropped too. */
export function MessageBox({ m }: { m: ComposerModel }) {
  const [dragOver, setDragOver] = useState(false)
  return (
    <div
      onDragEnter={e => {
        if (hasFiles(e)) setDragOver(true)
      }}
      onDragOver={e => {
        if (hasFiles(e)) {
          e.preventDefault()
          setDragOver(true)
        }
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false)
      }}
      onDrop={e => {
        setDragOver(false)
        if (e.defaultPrevented || e.nativeEvent.defaultPrevented) return
        if (e.dataTransfer.files?.length) {
          e.preventDefault()
          m.addFiles(Array.from(e.dataTransfer.files))
        }
      }}
      style={{
        position: 'relative',
        border: `1px ${dragOver ? 'dashed' : 'solid'} ${dragOver ? C.blue : C.border}`,
        borderRadius: 6,
        background: C.bg,
        minHeight: 260,
        padding: '10px 14px',
        overflowY: 'auto',
        maxHeight: '45vh',
      }}
    >
      <EditorContent editor={m.editor} />
      {dragOver && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            background: 'rgba(56,189,248,0.10)',
            color: C.blue,
            fontFamily: exo,
            fontSize: 15,
            borderRadius: 6,
          }}
        >
          Drop files to attach them
        </div>
      )}
    </div>
  )
}
