'use client'
import type { Editor } from '@tiptap/react'
import { C, mono } from '@/shared/ui/kit'

function Tool({ label, active, run }: { label: string; active: boolean; run: () => void }) {
  return (
    <button
      type="button"
      onMouseDown={e => e.preventDefault()} // the text keeps its selection
      onClick={run}
      title={label}
      style={{
        background: active ? 'rgba(18,154,241,0.15)' : 'transparent',
        color: active ? C.blue : C.sec,
        border: `1px solid ${C.border}`,
        borderRadius: 4,
        padding: '3px 8px',
        fontFamily: mono,
        fontSize: 12,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  )
}

/** Bold, lists, quote and link for the text of an e-mail. */
export function EditorTools({ editor }: { editor: Editor }) {
  const at = () => editor.chain().focus()
  const link = () => {
    const url = window.prompt('Link address', editor.getAttributes('link').href || 'https://')
    if (url === null) return
    if (url) at().setLink({ href: url }).run()
    else at().unsetLink().run()
  }
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      <Tool label="B" active={editor.isActive('bold')} run={() => at().toggleBold().run()} />
      <Tool label="I" active={editor.isActive('italic')} run={() => at().toggleItalic().run()} />
      <Tool label="• LIST" active={editor.isActive('bulletList')} run={() => at().toggleBulletList().run()} />
      <Tool label="1. LIST" active={editor.isActive('orderedList')} run={() => at().toggleOrderedList().run()} />
      <Tool label="QUOTE" active={editor.isActive('blockquote')} run={() => at().toggleBlockquote().run()} />
      <Tool label="LINK" active={editor.isActive('link')} run={link} />
    </div>
  )
}
