import { useState } from 'react'
import { downloadCsv } from '@/shared/lib/download'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Origin } from '../hooks/useOrigin'
import {
  DIRECTIONS,
  endingSoon,
  KINDS,
  labelIn,
  proofForm,
  qty,
  registerFile,
  shortName,
  stateName,
  stepsFor,
  type Home,
  type Proof,
  type Step,
} from '../lib/origin'
import { openCheck, TOPICS } from '../lib/questions'
import { State } from './parts'

const Small = ({ children }: { children: React.ReactNode }) => (
  <div style={{ color: C.faint, fontSize: 12 }}>{children}</div>
)

function Actions({ m, p }: { m: Origin; p: Proof }) {
  const ends = p.status === 'CONFIRMED' || p.status === 'SUSPENDED'
  const replacement = () => ({ ...proofForm(p, todayIso()), id: '', proof_no: '', valid_until: '', replaces_id: p.id })
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {p.status === 'DRAFT' && (
        <Btn small variant="ghost" onClick={() => m.proof.open(proofForm(p, todayIso()))}>
          EDIT
        </Btn>
      )}
      {ends && (
        <Btn small variant="ghost" onClick={() => m.proof.open(replacement())}>
          REPLACE
        </Btn>
      )}
      <Btn small variant="ghost" onClick={() => m.setAbout(p.id)}>
        {`QUESTIONS ${p.answers.length}/${TOPICS.length}`}
      </Btn>
      {stepsFor(p).map(step => (
        <Btn key={step.action} small variant="ghost" onClick={() => m.step.open({ proof: p, step })}>
          {step.label}
        </Btn>
      ))}
    </div>
  )
}

function Row({ m, p, home }: { m: Origin; p: Proof; home: Home }) {
  const waits = openCheck(p.checks)
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>{p.proof_no}</Value>
        <Small>
          <Word>{labelIn(KINDS, p.kind)}</Word>
        </Small>
      </Td>
      <Td>
        <Word>{labelIn(DIRECTIONS, p.direction)}</Word>
      </Td>
      <Td>
        {p.scheme_code ? <Value>{shortName(home.schemes, p.scheme_code)}</Value> : <Word>Without preference</Word>}
        <Small>
          <Value>{p.origin_country}</Value>
        </Small>
      </Td>
      <Td>
        {p.lines.map(l => (
          <div key={`${l.item_code}|${l.lot_no}|${l.consumption_id}`}>
            <Value>
              {l.item_code} · {qty(l.quantity)} {l.uom} {l.lot_no || ''}
            </Value>
          </div>
        ))}
      </Td>
      <Td style={nowrap}>
        <Value>{p.issued_on}</Value>
        <Small>
          <Value>{p.valid_until || '—'}</Value>
        </Small>
      </Td>
      <Td>
        <State code={p.state} name={stateName(p)} />
        {p.verified_ref && (
          <Small>
            <Value>{p.verified_ref}</Value>
          </Small>
        )}
        {waits && (
          <Small>
            <Word>The authority waits for an answer</Word> <Value>{waits.last_day || waits.reference}</Value>
          </Small>
        )}
        {p.replaces_no && (
          <Small>
            <Word>Replaces</Word> <Value>{p.replaces_no}</Value>
          </Small>
        )}
      </Td>
      <Td>
        <Actions m={m} p={p} />
      </Td>
    </tr>
  )
}

function Ending({ proofs }: { proofs: Proof[] }) {
  const soon = endingSoon(proofs)
  if (!soon.length) return null
  return (
    <div style={{ padding: '10px 16px', color: C.orange, fontSize: 13 }}>
      <Word>These proofs end within 30 days:</Word>{' '}
      <Value>{soon.map(p => `${p.proof_no} (${p.valid_until})`).join(', ')}</Value>
    </div>
  )
}

/** The register. The state is worked out from the paper, the check behind it and today, so it is never typed. */
export function Proofs({ m, home }: { m: Origin; home: Home }) {
  const file = () => downloadCsv('proofs-of-origin', registerFile(home.proofs))
  return (
    <Card
      title="PROOFS OF ORIGIN"
      right={
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn small variant="ghost" disabled={!home.proofs.length} onClick={file}>
            DOWNLOAD CSV
          </Btn>
          <Btn small disabled={!home.on} onClick={() => m.proof.open(proofForm({}, todayIso()))}>
            + NEW PROOF
          </Btn>
        </div>
      }
    >
      {!home.on && (
        <div style={{ padding: '10px 16px' }}>
          <Hint>
            This module is switched off for this organization. The Logistics Manager can switch it on in Settings.
          </Hint>
        </div>
      )}
      <Ending proofs={home.proofs} />
      {home.proofs.length === 0 ? (
        <Empty>No proofs of origin yet.</Empty>
      ) : (
        <Table
          list="proofs-of-origin"
          ownFile
          heads={['NUMBER', 'DIRECTION', 'AGREEMENT', 'GOODS', 'ISSUED AND LAST DAY', 'STATE', '']}
        >
          {home.proofs.map(p => (
            <Row key={p.id} m={m} p={p} home={home} />
          ))}
        </Table>
      )}
    </Card>
  )
}

function StepForm({ m, p, step }: { m: Origin; p: Proof; step: Step }) {
  const [text, setText] = useState('')
  const { action, asks } = step
  const save = () => m.saveStep({ id: p.id, action, ...(asks === 'reference' ? { reference: text } : { note: text }) })
  return (
    <RecordWindow
      kicker="PROOF OF ORIGIN"
      title={`${p.proof_no} · ${step.label}`}
      busy={m.busy}
      close={m.step.close}
      save={save}
    >
      {asks === 'nothing' ? (
        <Hint>You confirm that you compared the paper with this record. The authority can still ask for evidence.</Hint>
      ) : (
        <Field label={asks === 'reference' ? 'REFERENCE OF THE ANSWER' : 'REASON'} required>
          <Input value={text} maxLength={asks === 'reference' ? 200 : 2000} onChange={e => setText(e.target.value)} />
        </Field>
      )}
    </RecordWindow>
  )
}

export function StepWindow({ m }: { m: Origin }) {
  const at = m.step.row
  return at ? <StepForm key={at.proof.id + at.step.action} m={m} p={at.proof} step={at.step} /> : null
}
