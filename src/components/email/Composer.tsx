'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, Drawer, exo, mono } from '@/shared/ui/kit'
import { escapeHtml, formatSize, errorText } from '@/shared/lib/format'

export type ComposeMailbox = { kind: 'shared' | 'personal'; id: string; email: string; label: string }
export type ComposeSource = {
  thread_id: string
  subject: string
  last: {
    from: string
    from_name?: string | null
    to: string[]
    cc: string[]
    sent_at: string | null
    html: string | null
    text: string | null
    message_id: string
    attachments: { name: string; size: number }[]
  }
}
type Mode = 'new' | 'reply' | 'reply_all' | 'forward'
type Upload = { path: string; name: string; mime: string; size: number }

const split = (s: string) =>
  s
    .split(/[,;\s]+/)
    .map(x => x.trim())
    .filter(Boolean)

function quoted(src: ComposeSource, forward: boolean) {
  const l = src.last
  const when = l.sent_at ? new Date(l.sent_at).toLocaleString() : ''
  const body = l.html || `<p>${escapeHtml(l.text || '').replace(/\n/g, '<br>')}</p>`
  const head = forward
    ? `<p>---------- Forwarded message ----------<br>From: ${escapeHtml(l.from_name ? `${l.from_name} <${l.from}>` : l.from)}<br>Date: ${escapeHtml(when)}<br>Subject: ${escapeHtml(src.subject)}<br>To: ${escapeHtml(l.to.join(', '))}</p>`
    : `<p>On ${escapeHtml(when)}, ${escapeHtml(l.from_name || l.from)} wrote:</p>`
  return `<p></p><p></p>${head}<blockquote>${body}</blockquote>`
}

export default function Composer({
  mailbox,
  source,
  mode = 'new',
  companyId,
  onClose,
  onSent,
}: {
  mailbox: ComposeMailbox
  source?: ComposeSource | null
  mode?: Mode
  companyId: string
  onClose: () => void
  onSent: (r: { thread_id: string }) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const own = mailbox.email.toLowerCase()
  const init = useMemo(() => {
    if (!source || mode === 'new') return { to: '', cc: '', subject: '' }
    const l = source.last
    const strip = (s: string) => s.replace(/^((re|fw|fwd)\s*:\s*)+/i, '')
    if (mode === 'forward') return { to: '', cc: '', subject: `Fwd: ${strip(source.subject || '')}` }
    const replyTo = l.from.toLowerCase() === own ? l.to : [l.from]
    const all =
      mode === 'reply_all' ? [...l.to, ...l.cc].filter(a => a.toLowerCase() !== own && !replyTo.includes(a)) : []
    return { to: replyTo.join(', '), cc: all.join(', '), subject: `Re: ${strip(source.subject || '')}` }
  }, [source, mode, own])

  const [to, setTo] = useState(init.to)
  const [cc, setCc] = useState(init.cc)
  const [bcc, setBcc] = useState('')
  const [showCc, setShowCc] = useState(!!init.cc)
  const [subject, setSubject] = useState(init.subject)
  const [uploads, setUploads] = useState<Upload[]>([])
  const [fwd, setFwd] = useState<number[]>(mode === 'forward' && source ? source.last.attachments.map((_, i) => i) : [])
  const [busy, setBusy] = useState<'' | 'upload' | 'send'>('')
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const addRef = useRef<(l: FileList | null) => void>(() => {})
  const [dragOver, setDragOver] = useState(false)
  const hasFiles = (e: React.DragEvent | DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files')

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Link.configure({ openOnClick: false, autolink: true }),
      Placeholder.configure({ placeholder: 'Write your message…' }),
    ],
    content: source && mode !== 'new' ? quoted(source, mode === 'forward') : '',
    editorProps: {
      attributes: { class: 'byk-compose-body' },
      // Files dropped or pasted into the message become attachments instead of being inserted as text.
      handleDrop: (_v, e) => {
        const f = (e as DragEvent).dataTransfer?.files
        if (f?.length) {
          e.preventDefault()
          setDragOver(false)
          addRef.current(f)
          return true
        }
        return false
      },
      handlePaste: (_v, e) => {
        const f = e.clipboardData?.files
        if (f?.length) {
          e.preventDefault()
          addRef.current(f)
          return true
        }
        return false
      },
    },
  })
  useEffect(() => {
    editor?.commands.focus('start')
  }, [editor])

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return
    setBusy('upload')
    setErr('')
    const {
      data: { user },
    } = await supabase.auth.getUser()
    for (const f of Array.from(list)) {
      if (f.size > 20 * 1024 * 1024) {
        setErr(`${f.name} is over 20 MB`)
        continue
      }
      const path = `${companyId}/outbox/${user?.id}/${Date.now()}-${f.name.replace(/[^\w.\-() ]+/g, '_')}`
      const { error } = await supabase.storage
        .from('email-attachments')
        .upload(path, f, { contentType: f.type || undefined })
      if (error) setErr(`Could not upload ${f.name}: ${error.message}`)
      else setUploads(u => [...u, { path, name: f.name, mime: f.type || 'application/octet-stream', size: f.size }])
    }
    setBusy('')
    if (fileRef.current) fileRef.current.value = ''
  }
  addRef.current = addFiles
  // Stop the browser from opening a file that misses the drop area while the composer is open.
  useEffect(() => {
    const stop = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    window.addEventListener('dragover', stop)
    window.addEventListener('drop', stop)
    return () => {
      window.removeEventListener('dragover', stop)
      window.removeEventListener('drop', stop)
    }
  }, [])
  const removeUpload = async (u: Upload) => {
    setUploads(list => list.filter(x => x.path !== u.path))
    await supabase.storage.from('email-attachments').remove([u.path])
  }
  const discard = async () => {
    if (uploads.length) await supabase.storage.from('email-attachments').remove(uploads.map(u => u.path))
    onClose()
  }

  const send = async () => {
    setErr('')
    setBusy('send')
    try {
      const r = await fetch('/api/email/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kind: mailbox.kind,
          mailbox_id: mailbox.id,
          thread_id: mode === 'new' ? null : source?.thread_id,
          mode,
          to: split(to),
          cc: split(cc),
          bcc: split(bcc),
          subject,
          html: editor?.getHTML() || '',
          attachments: uploads.map(u => ({ path: u.path, name: u.name, mime: u.mime })),
          forward_files: source ? fwd.map(i => ({ message_id: source.last.message_id, index: i })) : [],
        }),
      })
      const j = await r.json()
      if (!j.ok) {
        setErr(j.error || 'Could not send')
        setBusy('')
        return
      }
      setBusy('')
      onSent({ thread_id: j.thread_id })
    } catch (e) {
      setErr(String(errorText(e) || e))
      setBusy('')
    }
  }

  const tb = (label: string, active: boolean, run: () => void) => (
    <button
      type="button"
      onMouseDown={e => {
        e.preventDefault()
        run()
      }}
      title={label}
      style={{
        background: active ? 'rgba(56,189,248,0.15)' : 'transparent',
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
  const row = (label: string, value: string, set: (v: string) => void, extra?: React.ReactNode) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        borderBottom: `1px solid ${C.border}`,
        padding: '6px 0',
      }}
    >
      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, width: 40, letterSpacing: '0.03em' }}>
        {label}
      </span>
      <input
        value={value}
        onChange={e => set(e.target.value)}
        placeholder="name@company.com, …"
        style={{
          flex: 1,
          background: 'transparent',
          border: 'none',
          outline: 'none',
          color: C.text,
          fontFamily: exo,
          fontSize: 14,
        }}
      />
      {extra}
    </div>
  )
  const title =
    mode === 'new' ? 'New email' : mode === 'forward' ? 'Forward' : mode === 'reply_all' ? 'Reply all' : 'Reply'

  return (
    <Drawer
      open
      onClose={discard}
      kicker={`SENDING FROM ${mailbox.label.toUpperCase()}`}
      title={title}
      width={720}
      footer={
        <>
          <Btn variant="ghost" onClick={discard}>
            DISCARD
          </Btn>
          <Btn onClick={send} disabled={!!busy || !split(to).length}>
            {busy === 'send' ? 'SENDING…' : 'SEND'}
          </Btn>
        </>
      }
    >
      <div
        style={{
          fontFamily: exo,
          fontSize: 13,
          color: C.sec,
          background: C.bg,
          border: `1px solid ${C.border}`,
          borderRadius: 6,
          padding: '6px 10px',
        }}
      >
        From: <b style={{ color: C.text }}>{mailbox.email}</b>
      </div>
      <div>
        {row(
          'TO',
          to,
          setTo,
          !showCc && (
            <button
              type="button"
              onClick={() => setShowCc(true)}
              style={{
                background: 'none',
                border: 'none',
                color: C.blue,
                fontFamily: mono,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              CC / BCC
            </button>
          ),
        )}
        {showCc && row('CC', cc, setCc)}
        {showCc && row('BCC', bcc, setBcc)}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            borderBottom: `1px solid ${C.border}`,
            padding: '6px 0',
          }}
        >
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, width: 40, letterSpacing: '0.03em' }}>
            SUBJECT
          </span>
          <input
            value={subject}
            onChange={e => setSubject(e.target.value)}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: C.text,
              fontFamily: exo,
              fontSize: 14,
            }}
          />
        </div>
      </div>
      {editor && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {tb('B', editor.isActive('bold'), () => editor.chain().focus().toggleBold().run())}
          {tb('I', editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run())}
          {tb('• LIST', editor.isActive('bulletList'), () => editor.chain().focus().toggleBulletList().run())}
          {tb('1. LIST', editor.isActive('orderedList'), () => editor.chain().focus().toggleOrderedList().run())}
          {tb('QUOTE', editor.isActive('blockquote'), () => editor.chain().focus().toggleBlockquote().run())}
          {tb('LINK', editor.isActive('link'), () => {
            const url = window.prompt('Link address', editor.getAttributes('link').href || 'https://')
            if (url === null) return
            if (!url) editor.chain().focus().unsetLink().run()
            else editor.chain().focus().setLink({ href: url }).run()
          })}
        </div>
      )}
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
            addFiles(e.dataTransfer.files)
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
        <EditorContent editor={editor} />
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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Btn small variant="ghost" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            {busy === 'upload' ? 'UPLOADING…' : 'ATTACH FILES'}
          </Btn>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
            OR DRAG FILES INTO THE MESSAGE · UP TO 20 MB IN TOTAL
          </span>
          <input ref={fileRef} type="file" multiple hidden onChange={e => addFiles(e.target.files)} />
        </div>
        {source &&
          mode === 'forward' &&
          source.last.attachments.map((a, i) => (
            <label
              key={i}
              style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: exo, fontSize: 13, color: C.sec }}
            >
              <input
                type="checkbox"
                checked={fwd.includes(i)}
                onChange={e => setFwd(v => (e.target.checked ? [...v, i] : v.filter(x => x !== i)))}
              />
              📎 {a.name} <span style={{ color: C.faint }}>({formatSize(a.size)}, from the original)</span>
            </label>
          ))}
        {uploads.map(u => (
          <div
            key={u.path}
            style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: exo, fontSize: 13, color: C.sec }}
          >
            📎 {u.name} <span style={{ color: C.faint }}>({formatSize(u.size)})</span>
            <button
              type="button"
              onClick={() => removeUpload(u)}
              style={{ background: 'none', border: 'none', color: C.red, cursor: 'pointer', fontSize: 13 }}
            >
              remove
            </button>
          </div>
        ))}
      </div>
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
      <style>{`
        .byk-compose-body { outline: none; color: var(--byk-text); font-family: 'Poppins', sans-serif; font-size: 14px; line-height: 1.55; min-height: 230px; }
        .byk-compose-body p { margin: 0 0 8px; }
        .byk-compose-body blockquote { border-left: 3px solid var(--byk-border); margin: 8px 0; padding-left: 12px; color: var(--byk-sub); }
        .byk-compose-body a { color: #38BDF8; }
        .byk-compose-body ul, .byk-compose-body ol { padding-left: 22px; }
        .byk-compose-body p.is-editor-empty:first-child::before { content: attr(data-placeholder); color: var(--byk-dim); float: left; height: 0; pointer-events: none; }
      `}</style>
    </Drawer>
  )
}
