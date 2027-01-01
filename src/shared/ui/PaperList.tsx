import { useState } from 'react'
import { PAPER_FILES, sizeOf, type Paper } from '@/shared/lib/papers'
import { C, Select, Td } from './kit'
import { ReasonButton } from './ReasonButton'
import { Hint, nowrap, Table, Typed, Value, Word } from './register'

type Opt = { value: string; label: string }
export type PaperWork = {
  busy: boolean
  add: (kind: string, file: File) => Promise<boolean | void> | undefined
  open: (paper: Paper) => Promise<void>
  remove: (id: number, note: string) => Promise<boolean>
}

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
        <label style={{ color: C.blue, fontSize: 12, cursor: 'pointer' }}>
          {m.busy ? 'UPLOADING…' : 'CHOOSE FILE'}
          <input
            type="file"
            aria-label={label}
            accept={PAPER_FILES}
            disabled={m.busy}
            style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
            onChange={async e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file && (await m.add(kind, file))) setKind('')
            }}
          />
        </label>
      )}
    </div>
  )
}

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
            <tr key={f.id} style={{ opacity: f.removed_why ? 0.6 : 1 }}>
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
