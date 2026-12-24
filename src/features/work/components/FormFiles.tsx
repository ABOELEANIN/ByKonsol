'use client'
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { formFileUrl, uploadFormFile } from '../data/files'
import { C, exo, mono } from '@/shared/ui/kit'
import { unread } from '@/shared/lib/answers'
import { fieldOpts, type FormFieldDef } from '../lib/fieldTypes'

export interface FileRef {
  path: string
  name: string
  size: number
  type: string
}

export function FileList({ files, onRemove }: { files: FileRef[]; onRemove?: (i: number) => void }) {
  const [failed, setFailed] = useState('')
  async function openFile(path: string) {
    const { data, error } = await formFileUrl(createClient(), path)
    setFailed(unread({ error }))
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener')
  }
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 3 }}>
      {failed && (
        <span role="alert" style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
          {failed}
        </span>
      )}
      {files.map((x, i) => (
        <span key={x.path} style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => openFile(x.path)}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              color: C.blue,
              cursor: 'pointer',
              fontFamily: exo,
              fontSize: 13,
              textAlign: 'left',
            }}
          >
            ⎘ {x.name}
          </button>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>{(x.size / 1024).toFixed(0)} KB</span>
          {onRemove && (
            <button
              type="button"
              aria-label={`Remove ${x.name}`}
              onClick={() => onRemove(i)}
              style={{ background: 'none', border: 'none', color: C.red, cursor: 'pointer' }}
            >
              ×
            </button>
          )}
        </span>
      ))}
    </span>
  )
}
function filesIn(value: string): FileRef[] {
  try {
    return value ? JSON.parse(value) : []
  } catch {
    return []
  }
}

/** Keeps one file with the step; gives the reason when that did not work. */
async function keep(step: string, file: File): Promise<FileRef | string> {
  if (file.size > 25 * 1024 * 1024) return `${file.name} is over 25 MB`
  const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)
  const path = `${step}/${crypto.randomUUID()}-${safe}`
  const refused = unread(await uploadFormFile(createClient(), path, file))
  return refused || { path, name: file.name, size: file.size, type: file.type || '' }
}

export function FilePicker({
  f,
  value,
  set,
  ssId,
  disabled,
  single,
}: {
  f: FormFieldDef
  value: string
  set: (v: string) => void
  ssId?: string
  disabled?: boolean
  single?: boolean
}) {
  const pr = fieldOpts(f)
  const files = filesIn(value)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [preview, setPreview] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const max = single ? 1 : Number(pr.maxFiles || 10)

  const firstPath = files[0]?.path
  useEffect(() => {
    const first = files[0]
    if (!single || !first || !first.type.startsWith('image/')) {
      setPreview('')
      return
    }
    let live = true // the picture of the file before must not come in after it was replaced
    formFileUrl(createClient(), first.path, 600).then(({ data }) => live && setPreview(data?.signedUrl || ''))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-sign only when the first file changes
  }, [single, firstPath])

  async function upload(list: FileList | null) {
    if (!list || !ssId) return
    setErr('')
    setBusy(true)
    const added: FileRef[] = []
    const chosen = Array.from(list)
    const room = Math.max(0, max - (single ? 0 : files.length))
    const refused = chosen.length > room ? [`Up to ${max} files`] : []
    for (const file of chosen.slice(0, room)) {
      const kept = await keep(ssId, file)
      if (typeof kept === 'string') refused.push(kept)
      else added.push(kept)
    }
    setBusy(false)
    setErr(refused.join(' · '))
    if (added.length) set(JSON.stringify(single ? added.slice(0, 1) : [...files, ...added]))
    if (input.current) input.current.value = ''
  }

  if (!ssId)
    return (
      <div
        style={{
          fontFamily: exo,
          fontSize: 13,
          color: C.muted,
          border: `1px dashed ${C.line}`,
          borderRadius: 6,
          padding: '10px 12px',
        }}
      >
        {single ? 'One file, shown inline' : `Up to ${max} files`}
        {pr.accept ? ` · ${pr.accept}` : ''} — uploaded when the form is filled in
      </div>
    )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {single && preview && (
        <img
          src={preview}
          alt={files[0]?.name || ''}
          style={{
            maxWidth: '100%',
            maxHeight: 260,
            objectFit: 'contain',
            borderRadius: 6,
            border: `1px solid ${C.border}`,
            background: C.bg,
          }}
        />
      )}
      {files.length > 0 && (
        <FileList
          files={files}
          onRemove={disabled || busy ? undefined : i => set(JSON.stringify(files.filter((_, j) => j !== i)))}
        />
      )}
      {!disabled && (single || files.length < max) && (
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            alignSelf: 'flex-start',
            cursor: busy ? 'wait' : 'pointer',
            border: `1px dashed ${C.line}`,
            borderRadius: 6,
            padding: '8px 12px',
            fontFamily: mono,
            fontSize: 12,
            letterSpacing: '0.03em',
            color: C.sec,
          }}
        >
          {busy ? 'UPLOADING…' : single && files.length ? 'REPLACE FILE' : single ? 'CHOOSE FILE' : 'ADD FILES'}
          <input
            ref={input}
            type="file"
            multiple={!single}
            accept={pr.accept || (single ? 'image/*,.pdf' : undefined)}
            disabled={busy}
            onChange={e => upload(e.target.files)}
            style={{ display: 'none' }}
          />
        </label>
      )}
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
    </div>
  )
}
