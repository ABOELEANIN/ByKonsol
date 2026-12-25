'use client'
import { useEffect, useState } from 'react'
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
              textAlign: 'start',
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

/** Keeps as many of the chosen files as there is room for, and says what was not kept */
async function keepAll(step: string, chosen: File[], room: number, max: number) {
  const added: FileRef[] = []
  const refused = chosen.length > room ? [`Up to ${max} files`] : []
  for (const file of chosen.slice(0, room)) {
    const kept = await keep(step, file)
    if (typeof kept === 'string') refused.push(kept)
    else added.push(kept)
  }
  return { added, refused }
}

/** The picture of the first file, when it is one */
function usePicture(first: FileRef | undefined) {
  const [picture, setPicture] = useState('')
  const path = first?.type.startsWith('image/') ? first.path : ''
  useEffect(() => {
    if (!path) {
      setPicture('')
      return
    }
    let live = true // the picture of the file before must not come in after it was replaced
    formFileUrl(createClient(), path, 600).then(({ data }) => live && setPicture(data?.signedUrl || ''))
    return () => {
      live = false
    }
  }, [path])
  return picture
}

const NotYet = ({ max, single, accept }: { max: number; single?: boolean; accept?: string }) => (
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
    {accept ? ` · ${accept}` : ''} — uploaded when the form is filled in
  </div>
)
const Picture = ({ src, name }: { src: string; name: string }) => (
  <img
    src={src}
    alt={name}
    style={{
      maxWidth: '100%',
      maxHeight: 260,
      objectFit: 'contain',
      borderRadius: 6,
      border: `1px solid ${C.border}`,
      background: C.bg,
    }}
  />
)

type ChooseProps = { busy: boolean; single?: boolean; some: boolean; accept?: string; upload: Upload }
type Upload = (list: FileList | null) => Promise<void>
/** The button that opens the files of this device */
function Choose({ busy, single, some, accept, upload }: ChooseProps) {
  const one = some ? 'REPLACE FILE' : 'CHOOSE FILE'
  const what = single ? one : 'ADD FILES'
  return (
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
      {busy ? 'UPLOADING…' : what}
      <input
        type="file"
        multiple={!single}
        accept={accept || (single ? 'image/*,.pdf' : undefined)}
        disabled={busy}
        onChange={async e => {
          const box = e.currentTarget
          await upload(box.files)
          box.value = '' // the same file can be chosen again
        }}
        style={{ display: 'none' }}
      />
    </label>
  )
}

type PickerProps = {
  f: FormFieldDef
  value: string
  set: (v: string) => void
  ssId?: string
  disabled?: boolean
  single?: boolean
}
/** Puts files with the step; `max` is 1 for a field of one file, whose file is replaced */
function useUpload({ set, ssId, single }: PickerProps, files: FileRef[], max: number) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const kept = single ? [] : files
  const upload = async (list: FileList | null) => {
    if (!list || !ssId) return
    setErr('')
    setBusy(true)
    const { added, refused } = await keepAll(ssId, Array.from(list), Math.max(0, max - kept.length), max)
    setBusy(false)
    setErr(refused.join(' · '))
    if (added.length) set(JSON.stringify([...kept, ...added]))
  }
  return { busy, err, upload, full: kept.length >= max }
}

function Preview({ files, single }: { files: FileRef[]; single?: boolean }) {
  const file = single ? files[0] : undefined
  const src = usePicture(file)
  return src && file ? <Picture src={src} name={file.name} /> : null
}

export function FilePicker(p: PickerProps) {
  const { value, set, ssId, disabled, single } = p
  const { accept, maxFiles } = fieldOpts(p.f)
  const files = filesIn(value)
  const max = single ? 1 : Number(maxFiles || 10)
  const { busy, err, upload, full } = useUpload(p, files, max)
  if (!ssId) return <NotYet max={max} single={single} accept={accept} />
  const off = disabled || busy
  const remove = (i: number) => set(JSON.stringify(files.filter((_, j) => j !== i)))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Preview files={files} single={single} />
      {files.length > 0 && <FileList files={files} onRemove={off ? undefined : remove} />}
      {!disabled && !full && (
        <Choose busy={busy} single={single} some={files.length > 0} accept={accept} upload={upload} />
      )}
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
    </div>
  )
}
