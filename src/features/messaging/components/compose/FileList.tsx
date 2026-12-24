'use client'
import { useRef } from 'react'
import { formatSize } from '@/shared/lib/format'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import type { ComposerModel } from '../../hooks/useComposer'
import { Sign } from '@/shared/ui/PageIcon'

/** The files of the e-mail: those of a forwarded one, and the ones added here. */
export function FileList({ m }: { m: ComposerModel }) {
  const { files } = m
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Btn small variant="ghost" onClick={() => fileRef.current?.click()} disabled={m.busy}>
          {files.uploading ? 'UPLOADING…' : 'ATTACH FILES'}
        </Btn>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
          OR DRAG FILES INTO THE MESSAGE · UP TO 20 MB IN TOTAL
        </span>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          onChange={e => {
            m.addFiles(Array.from(e.target.files || []))
            e.target.value = ''
          }}
        />
      </div>
      {m.originals.map((a, i) => (
        <label
          key={i}
          style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: exo, fontSize: 13, color: C.sec }}
        >
          <input
            type="checkbox"
            checked={m.fwd.includes(i)}
            onChange={e => m.setFwd(v => (e.target.checked ? [...v, i] : v.filter(x => x !== i)))}
          />
          <Sign name="attachment" /> {a.name}{' '}
          <span style={{ color: C.faint }}>({formatSize(a.size)}, from the original)</span>
        </label>
      ))}
      {files.uploads.map(u => (
        <div
          key={u.path}
          style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: exo, fontSize: 13, color: C.sec }}
        >
          <Sign name="attachment" /> {u.name} <span style={{ color: C.faint }}>({formatSize(u.size)})</span>
          <button
            type="button"
            disabled={m.sending}
            onClick={() => files.remove([u])}
            style={{ background: 'none', border: 'none', color: C.red, cursor: 'pointer', fontSize: 13 }}
          >
            remove
          </button>
        </div>
      ))}
    </div>
  )
}
