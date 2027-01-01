import { useState } from 'react'
import { Badge, Btn, C, Empty, Input, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Opened } from '../hooks/useFiles'
import { canConfirm, checkToSave, KINDS, STATES, yes, type Check } from '../lib/checks'
import { Plain } from './parts'

const TONE = { open: C.amber, good: C.green, bad: C.red }

function State({ c }: { c: Check }) {
  const state = STATES[c.state]
  return (
    <>
      <Badge color={TONE[state.tone]}>{state.word}</Badge>
      {c.why && (
        <div style={{ marginTop: 4, color: C.red }}>
          <Typed>{c.why}</Typed>
        </div>
      )}
    </>
  )
}

function Detail({ c, hs, set, off }: { c: Check; hs: string; set: (hs: string) => void; off: boolean }) {
  if (c.kind !== 'HS') return <Value>{c.detail ?? '—'}</Value>
  return (
    <Input
      aria-label={KINDS.HS}
      inputMode="numeric"
      value={hs}
      maxLength={16}
      disabled={off}
      onChange={e => set(e.target.value)}
      style={{ width: 130 }}
    />
  )
}

function CheckRow({ m, c }: { m: Opened; c: Check }) {
  const [hs, setHs] = useState(c.detail ?? '')
  const off = m.busy || !m.home.may_prepare
  const file = m.file.file.id
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Word>{KINDS[c.kind]}</Word>
      </Td>
      <Plain>{c.title}</Plain>
      <Td>
        <Detail c={c} hs={hs} set={setHs} off={off} />
      </Td>
      <Td>
        <State c={c} />
      </Td>
      <Plain>{c.by ? `${c.by} · ${c.on}` : null}</Plain>
      <Td>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn
            small
            disabled={off || !canConfirm(c, hs)}
            onClick={() => void m.saveCheck(checkToSave(file, c, yes(c, hs)))}
          >
            CONFIRM
          </Btn>
          {c.state !== 'BACK' && (
            <ReasonButton
              label="SEND BACK"
              busy={off}
              run={why => m.saveCheck(checkToSave(file, c, { ok: false, why }))}
            />
          )}
        </div>
      </Td>
    </tr>
  )
}

/** Logistics owns the papers and proposes the numbers and codes; Customs confirms them here or sends them back (docs/adr/0087) */
export function CheckedPart({ m }: { m: Opened }) {
  const { checks } = m.file
  return (
    <Card title="CHECKED BY CUSTOMS">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Logistics enters these data. Customs confirms them or sends them back with a reason, and the declaration waits
          until they are corrected. A confirmed number or HS code is changed only by the customs team.
        </Hint>
      </div>
      {checks.length ? (
        <Table heads={['WHAT', 'NUMBER OR NAME', 'DETAILS', 'STATUS', 'BY', '']}>
          {checks.map(c => (
            <CheckRow key={`${c.kind} ${c.subject} ${c.print}`} m={m} c={c} />
          ))}
        </Table>
      ) : (
        <Empty>This shipment has no data to check yet.</Empty>
      )}
    </Card>
  )
}
