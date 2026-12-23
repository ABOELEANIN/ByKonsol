'use client'
import { useEffect, useRef, useState } from 'react'
import { useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import { errorText } from '@/shared/lib/format'
import {
  addressesIn,
  firstFields,
  quoted,
  type ComposeMailbox,
  type ComposeMode,
  type ComposeSource,
} from '../lib/compose'
import { useAttachments } from './useAttachments'

export type ComposerProps = {
  mailbox: ComposeMailbox
  source?: ComposeSource | null
  mode?: ComposeMode
  companyId: string
  onClose: () => void
  onSent: (r: { thread_id: string }) => void
}
export const hasFiles = (e: { dataTransfer: DataTransfer | null }) =>
  Array.from(e.dataTransfer?.types || []).includes('Files')

/** The text of the e-mail. Files dropped or pasted into it become attachments instead of being inserted as text. */
function useMessage(content: string, onFiles: (files: File[]) => void) {
  const files = useRef(onFiles)
  files.current = onFiles
  const take = (e: Event, list: FileList | undefined) => {
    if (!list?.length) return false
    e.preventDefault()
    files.current(Array.from(list))
    return true
  }
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Link.configure({ openOnClick: false, autolink: true }),
      Placeholder.configure({ placeholder: 'Write your message…' }),
    ],
    content,
    editorProps: {
      attributes: { class: 'byk-compose-body' },
      handleDrop: (_v, e) => take(e, (e as DragEvent).dataTransfer?.files),
      handlePaste: (_v, e) => take(e, e.clipboardData?.files),
    },
  })
  useEffect(() => {
    editor?.commands.focus('start')
  }, [editor])
  return editor
}

/** Stops the browser from opening a file that misses the drop area while an e-mail is written. */
function useNoStrayDrops() {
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
}

/** One e-mail while it is written: the addresses, the text, the files, and sending it. */
export function useComposer({ mailbox, source, mode = 'new', companyId, onClose, onSent }: ComposerProps) {
  const [first] = useState(() => firstFields(source, mode, mailbox.email))
  const [to, setTo] = useState(first.to)
  const [cc, setCc] = useState(first.cc)
  const [bcc, setBcc] = useState('')
  const [subject, setSubject] = useState(first.subject)
  const originals = (mode === 'forward' && source?.last.attachments) || []
  const [fwd, setFwd] = useState<number[]>(originals.map((_, i) => i))
  const [sending, setSending] = useState(false)
  const [err, setErr] = useState('')
  const files = useAttachments(
    companyId,
    fwd.reduce((sum, i) => sum + (originals[i]?.size || 0), 0),
  )
  const busy = sending || files.uploading
  const addFiles = (list: File[]) => {
    if (!busy) files.add(list)
  }
  const editor = useMessage(source && mode !== 'new' ? quoted(source, mode === 'forward') : '', addFiles)
  useNoStrayDrops()

  const written = () =>
    !!editor?.can().undo() ||
    files.uploads.length > 0 ||
    [to, cc, bcc, subject].join('\n') !== [first.to, first.cc, '', first.subject].join('\n')
  // the files belong to the e-mail that is on its way: they stay until there is an answer
  const discard = async () => {
    if (sending) return
    // a click beside the window closes it too: what was written is not thrown away without a question
    if (written() && !window.confirm('Throw away this e-mail?')) return
    await files.remove(files.uploads)
    onClose()
  }
  const send = async () => {
    if (busy) return
    setErr('')
    setSending(true)
    try {
      const r = await fetch('/api/email/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kind: mailbox.kind,
          mailbox_id: mailbox.id,
          thread_id: mode === 'new' ? null : source?.thread_id,
          mode,
          to: addressesIn(to),
          cc: addressesIn(cc),
          bcc: addressesIn(bcc),
          subject,
          html: editor?.getHTML() || '',
          attachments: files.uploads.map(u => ({ path: u.path, name: u.name, mime: u.mime })),
          forward_files: source ? fwd.map(i => ({ message_id: source.last.message_id, index: i })) : [],
        }),
      })
      const j = await r.json()
      setSending(false)
      if (j.ok) onSent({ thread_id: j.thread_id })
      else setErr(j.error || 'Could not send')
    } catch (e) {
      setErr(String(errorText(e) || e))
      setSending(false)
    }
  }
  return {
    ...{ mailbox, mode, to, setTo, cc, setCc, bcc, setBcc, subject, setSubject, originals, fwd, setFwd, editor },
    ...{ files, addFiles, busy, sending, send, discard },
    problems: [err, ...files.problems].filter(Boolean),
    canSend: !busy && addressesIn(to).length > 0,
  }
}
export type ComposerModel = ReturnType<typeof useComposer>
