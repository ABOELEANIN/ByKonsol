'use client'
// One window for every upload of a filled form: the form to download, the check of the file, and what became of each row.
import { useRef, useState, type ReactNode } from 'react'
import { rowsOf } from '@/shared/lib/answers'
import { saveBlob } from '@/shared/lib/download'
import { fileRows } from '@/shared/lib/sheet'
import { buildForm, readForm, type SheetCol, type SheetRecord, type SheetRow } from '@/shared/lib/sheetForm'
import { Btn, C, Drawer, errMsg, exo, mono } from './kit'

/** What the database says of one record */
type Said = { code: string; done?: 'ADDED' | 'UPDATED' | 'DRAFT' | 'APPROVED'; error?: string }
type Answer = PromiseLike<{ data: unknown; error: { message: string } | null }>

type Props = {
  title: string
  kicker: string
  /** The name of the form, also of its file */
  form: string
  cols: SheetCol[]
  records: (rows: SheetRow[]) => SheetRecord[]
  /** Saves some of the records; the answer has one line for each */
  send: (data: Record<string, unknown>[]) => Answer
  /** How many are sent at a time */
  batch: number
  /** What a second upload does with what is there already */
  note: string
  /** More to choose before the upload */
  options?: ReactNode
  /** What has to be chosen first; nothing when it can start */
  wait?: string
  onClose: () => void
  onDone: () => void
}

const NOTHING = { file: '', missing: [] as string[], records: null as SheetRecord[] | null, failed: '' }

/** Reading the file, and sending its records in parts. What was sent already is not sent again after a failure. */
function useUpload({ cols, records, send, batch, onDone }: Props) {
  const [at, setAt] = useState(NOTHING)
  const [said, setSaid] = useState<Said[]>([])
  const [busy, setBusy] = useState(false)
  const wrong = at.records?.filter(r => r.wrong.length) ?? []
  const good = at.records?.filter(r => !r.wrong.length) ?? []

  const read = async (f: File) => {
    setSaid([])
    setBusy(true)
    try {
      const got = readForm(await fileRows(f), cols)
      setAt({ file: f.name, missing: got.missing, failed: '', records: got.missing.length ? null : records(got.rows) })
    } catch {
      setAt({ ...NOTHING, file: f.name, failed: 'This file cannot be read. Use the form, saved as .xlsx or .csv.' })
    }
    setBusy(false)
  }
  const upload = async () => {
    setBusy(true)
    let failed = ''
    let all = said
    while (all.length < good.length && !failed) {
      const part = good.slice(all.length, all.length + batch)
      const { data, error } = await send(part.map(r => r.data))
      failed = error ? errMsg(error) : ''
      if (!error) all = [...all, ...part.map((r, i) => rowsOf<Said>(data)[i] ?? { code: r.code, error: 'No answer' })]
      setSaid(all)
    }
    setAt(a => ({ ...a, failed }))
    setBusy(false)
    if (all.length > said.length) onDone()
  }
  return { ...at, wrong, good, said, busy, read, upload }
}
type Upload = ReturnType<typeof useUpload>

const text = { fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 } as const

const Count = ({ n, label, color }: { n: number; label: string; color: string }) =>
  n > 0 ? (
    <span>
      <b style={{ color }}>{n.toLocaleString()}</b> <span>{label}</span>
    </span>
  ) : null

function Counts({ u: { good, wrong, said } }: { u: Upload }) {
  const done = (d: string) => said.filter(s => s.done === d).length
  return (
    <div role="status" style={{ ...text, display: 'flex', gap: 18, flexWrap: 'wrap' }}>
      <Count n={good.length - said.length} label="ready" color={C.text} />
      <Count n={done('ADDED')} label="added" color={C.green} />
      <Count n={done('UPDATED')} label="updated" color={C.green} />
      <Count n={done('DRAFT')} label="saved as draft" color={C.green} />
      <Count n={done('APPROVED')} label="approved" color={C.green} />
      <Count n={wrong.length + said.filter(s => s.error).length} label="not uploaded" color={C.red} />
    </div>
  )
}

const Place = ({ row, code }: { row: number; code: string }) => (
  <span style={{ fontFamily: mono, color: C.text }}>
    <span>Row</span> {row} · {code || '—'}:{' '}
  </span>
)
/** The records that do not go in, with the reason */
function Refused({ u: { good, wrong, said } }: { u: Upload }) {
  const refused = said.flatMap((s, i) => (s.error ? [{ ...good[i], error: s.error }] : []))
  if (!wrong.length && !refused.length) return null
  return (
    <div style={{ ...text, border: `1px solid ${C.red}55`, borderRadius: 8, padding: '8px 12px', color: C.red }}>
      {refused.slice(0, 100).map(r => (
        <div key={r.row}>
          <Place {...r} />
          <span>{r.error}</span>
        </div>
      ))}
      {wrong.slice(0, 100).map(r => (
        <div key={r.row}>
          <Place {...r} />
          {r.wrong.map((w, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <span>{w.label}</span> {w.value && `"${w.value}" `}
              <span>{w.value ? 'does not fit' : 'is missing'}</span>
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

function FileState({ u }: { u: Upload }) {
  return (
    <>
      {u.file && <div style={{ ...text, fontFamily: mono }}>{u.file}</div>}
      {u.missing.length > 0 && (
        <div role="alert" style={{ ...text, color: C.red }}>
          <span>These columns are not in the file:</span> {u.missing.join(', ')}
        </div>
      )}
      {u.failed && (
        <div role="alert" style={{ ...text, color: C.red }}>
          {u.failed}
        </div>
      )}
      {u.records?.length === 0 && <div style={text}>The file has no filled rows</div>}
      {u.records && <Counts u={u} />}
      <Refused u={u} />
    </>
  )
}

export function SheetUpload(p: Props) {
  const u = useUpload(p)
  const pick = useRef<HTMLInputElement>(null)
  const left = u.good.length - u.said.length
  const download = async () => saveBlob(await buildForm(p.form, p.cols), `${p.form.replace(/\W+/g, '_')}_Form.xlsx`)
  return (
    <Drawer
      open
      onClose={p.onClose}
      width={680}
      kicker={p.kicker}
      title={p.title}
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={p.onClose} disabled={u.busy}>
            CLOSE
          </Btn>
          {left > 0 && (
            <Btn onClick={u.upload} disabled={u.busy || !!p.wait}>
              {u.busy ? 'UPLOADING…' : 'UPLOAD'}
            </Btn>
          )}
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={text}>Download the form, fill it in with Excel, and choose the filled file (.xlsx or .csv).</div>
        <div style={text}>{p.note}</div>
        {p.options}
        {p.wait && <div style={{ ...text, color: C.amber }}>{p.wait}</div>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn variant="ghost" color={C.sec} onClick={download}>
            DOWNLOAD FORM
          </Btn>
          <Btn variant="ghost" color={C.blue} disabled={u.busy} onClick={() => pick.current?.click()}>
            CHOOSE FILE
          </Btn>
          <input
            ref={pick}
            type="file"
            hidden
            aria-label="Filled form"
            accept=".xlsx,.xlsm,.csv,.tsv,.txt"
            onChange={e => {
              const f = e.target.files?.[0]
              e.target.value = '' // the same file can be chosen again after it was corrected
              if (f) void u.read(f)
            }}
          />
        </div>
        <FileState u={u} />
      </div>
    </Drawer>
  )
}
