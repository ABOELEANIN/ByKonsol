import { useState } from 'react'
import { PAPER_FILES, sizeOf, type Paper } from '@/shared/lib/papers'
import { C, Select, Td } from './kit'
import { ReasonButton } from './ReasonButton'
import { Hint, nowrap, Table, Typed, Value, Word } from './register'

type Opt = { value: string; label: string }
export type PaperWork = {
  busy: boolean
  /** Of a newer version: the id of the paper it replaces */
  add: (kind: string, file: File, replaces?: number) => Promise<boolean | void> | undefined
  open: (paper: Paper) => Promise<void>
  remove: (id: number, note: string) => Promise<boolean>
}

type FileProps = { words: string; label: string; busy: boolean; send: (file: File) => Promise<void> }
const FileButton = ({ words, label, busy, send }: FileProps) => (
  <label style={{ color: C.blue, fontSize: 12, cursor: 'pointer' }}>
    {busy ? 'UPLOADING…' : words}
    <input
      type="file"
      aria-label={label}
      accept={PAPER_FILES}
      disabled={busy}
      style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
      onChange={async e => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) await send(file)
      }}
    />
  </label>
)

function AddPaper({ kinds, work: m, label }: { kinds: Opt[]; work: PaperWork; label: string }) {
  const [kind, setKind] = useState('')
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '10px 0' }}>
      <Select
        aria-label="Kind of paper"
        value={kind}
        onChange={setKind}
        placeholder="Choose the kind of paper"
        options={kinds}
      />
      {kind && (
        <FileButton
          {...{ words: 'CHOOSE FILE', label, busy: m.busy }}
          send={async file => {
            if (await m.add(kind, file)) setKind('')
          }}
        />
      )}
    </div>
  )
}

const newest = (f: Paper) => f.version !== undefined && !f.removed_why && !f.replaced
const Version = ({ of: f }: { of: Paper }) =>
  (f.version ?? 1) > 1 || f.replaced ? (
    <div style={{ color: C.faint, fontSize: 12 }}>
      <Word>{`Version ${f.version ?? 1}`}</Word> {f.replaced && <Word>A newer version took its place</Word>}
    </div>
  ) : null

/** The papers that a record stands on. One that is taken out stays in the list with its reason. */
export function PaperList({
  papers,
  kinds,
  work: m,
  label,
  empty,
  closed = false,
}: {
  papers: Paper[]
  kinds: Opt[]
  work: PaperWork
  label: string
  empty: string
  closed?: boolean
}) {
  return (
    <>
      {papers.length > 0 && (
        <Table heads={['PAPER', 'FILE', 'DAY', 'BY', '']}>
          {papers.map(f => (
            <tr key={f.id} style={{ opacity: f.removed_why || f.replaced ? 0.6 : 1 }}>
              <Td>
                <Word>{kinds.find(k => k.value === f.kind)?.label ?? f.kind}</Word>
              </Td>
              <Td>
                <button
                  type="button"
                  onClick={() => void m.open(f)}
                  style={{
                    background: 'none',
                    border: 0,
                    padding: 0,
                    color: C.blue,
                    cursor: 'pointer',
                    textAlign: 'start',
                  }}
                >
                  <Value>{f.file_name}</Value>
                </button>{' '}
                <Value>{sizeOf(f.size_bytes)}</Value>
                <Version of={f} />
                {f.removed_why && (
                  <div style={{ color: C.faint, fontSize: 12 }}>
                    <Word>Taken out:</Word> <Typed>{f.removed_why}</Typed>
                  </div>
                )}
              </Td>
              <Td style={nowrap}>
                <Value>{f.added_on}</Value>
              </Td>
              <Td>
                <Value>{f.by || ''}</Value>
              </Td>
              <Td>
                {!f.removed_why && <ReasonButton busy={m.busy} label="TAKE OUT" run={note => m.remove(f.id, note)} />}
                {!closed && newest(f) && (
                  <FileButton
                    {...{ words: 'NEW VERSION', label: `New version of ${f.file_name}`, busy: m.busy }}
                    send={async file => void (await m.add(f.kind, file, f.id))}
                  />
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {!closed && <AddPaper kinds={kinds} work={m} label={label} />}
      {papers.length === 0 && <Hint>{empty}</Hint>}
    </>
  )
}
