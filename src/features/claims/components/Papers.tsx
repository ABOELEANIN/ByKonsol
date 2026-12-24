import { useState } from 'react'
import { C, Select, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import type { Claims } from '../hooks/useClaims'
import { labelIn, type Claim } from '../lib/claims'
import { PAPER_FILES, PAPER_KINDS, sizeOf } from '../lib/papers'

function AddPaper({ c, m }: { c: Claim; m: Claims }) {
  const [kind, setKind] = useState('')
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '10px 0' }}>
      <Select
        aria-label="Kind of paper"
        value={kind}
        onChange={setKind}
        placeholder="Choose the kind of paper"
        options={PAPER_KINDS}
      />
      {kind && (
        <label style={{ color: C.blue, fontSize: 12, cursor: 'pointer' }}>
          {m.busy ? 'UPLOADING…' : 'CHOOSE FILE'}
          <input
            type="file"
            aria-label="Paper of the claim"
            accept={PAPER_FILES}
            disabled={m.busy}
            style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
            onChange={async e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file && (await m.addPaper(c, kind, file))) setKind('')
            }}
          />
        </label>
      )}
    </div>
  )
}

/** The papers that the claim stands on. One that is taken out stays in the list with its reason. */
export function Papers({ c, m }: { c: Claim; m: Claims }) {
  return (
    <>
      {c.files.length > 0 && (
        <Table heads={['PAPER', 'FILE', 'DAY', 'BY', '']}>
          {c.files.map(f => (
            <tr key={f.id} style={{ opacity: f.removed_why ? 0.6 : 1 }}>
              <Td>
                <Word>{labelIn(PAPER_KINDS, f.kind)}</Word>
              </Td>
              <Td>
                <button
                  type="button"
                  onClick={() => void m.openPaper(f)}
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
                    <Word>Taken out:</Word> <Value>{f.removed_why}</Value>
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
                {!f.removed_why && (
                  <ReasonButton busy={m.busy} label="TAKE OUT" run={note => m.removePaper(f.id, note)} />
                )}
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {c.status !== 'CANCELLED' && <AddPaper c={c} m={m} />}
      {c.files.length === 0 && (
        <Hint>No papers yet. Keep the declarations, receipts and letters of the claim here.</Hint>
      )}
    </>
  )
}
