import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRegister'
import { doneForm, type Finding, findingForm, FOUND_ABOUT, FOUND_BY, FOUND_KINDS, withActions } from '../lib/disputes'
import { Due, moneyOf } from './parts'

const COLORS: Record<string, string> = { FINDING: C.orange, VIOLATION: C.red, ACTION: C.blue }
function Actions({ f, m }: { f: Finding; m: Loaded }) {
  if (!m.home.may) return null
  const small = (label: string, press: () => void) => (
    <Btn small variant="ghost" disabled={m.busy} onClick={press}>
      {label}
    </Btn>
  )
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {f.done_on ? (
        small('OPEN AGAIN', () => void m.openFinding(f.id))
      ) : (
        <>
          {small('DONE', () => m.done.open(doneForm(f)))}
          {small('EDIT', () => m.finding.open(findingForm(f)))}
          {f.kind !== 'ACTION' && small('+ ACTION', () => m.finding.open(findingForm(undefined, f)))}
        </>
      )}
      <ReasonButton busy={m.busy} label="REMOVE" run={note => m.removeFinding(f.id, note)} />
    </div>
  )
}
function Row({ f, m }: { f: Finding; m: Loaded }) {
  return (
    <tr style={f.done_on ? { opacity: 0.65 } : undefined}>
      <Td style={f.parent ? { paddingInlineStart: 30 } : undefined}>
        <Badge color={COLORS[f.kind]}>{FOUND_KINDS[f.kind]}</Badge>
      </Td>
      <Td style={{ color: C.text }}>
        <Typed>{f.title}</Typed>
        <div style={{ fontSize: 12, color: C.muted }}>
          <Value>{[f.reference, f.declaration_no, f.legal_basis].filter(Boolean).join(' · ')}</Value>
        </div>
      </Td>
      <Td>
        <Word>{FOUND_ABOUT[f.about]}</Word>
      </Td>
      <Td>
        <Word>{FOUND_BY[f.found_by]}</Word> <Value>{f.found_on}</Value>
      </Td>
      <Td style={num}>
        <Value>{moneyOf(f.amount, f.currency)}</Value>
      </Td>
      <Td>
        <Value>{f.person}</Value>
      </Td>
      <Due day={f.due_on} today={f.done_on ? '' : m.home.today} />
      <Td>
        {f.done_on && (
          <>
            <Badge color={C.green}>Done</Badge> <Value>{f.done_on}</Value>
            <div style={{ fontSize: 12 }}>
              <Typed>{f.done_how}</Typed>
            </div>
          </>
        )}
      </Td>
      <Td>
        <Actions f={f} m={m} />
      </Td>
    </tr>
  )
}

/** Findings and violations with the actions that correct them */
export function Findings({ m }: { m: Loaded }) {
  const rows = withActions(m.home.findings)
  const add = m.home.may && (
    <Btn small onClick={() => m.finding.open(findingForm())}>
      + NEW LINE
    </Btn>
  )
  return (
    <Card title="FINDINGS, VIOLATIONS AND CORRECTIVE ACTIONS" right={add}>
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Each line has a responsible person and a last day. A finding closes only after its actions are done.
        </Hint>
      </div>
      {rows.length === 0 ? (
        <Empty>Nothing was entered yet.</Empty>
      ) : (
        <Table
          list="customs-findings"
          heads={['KIND', 'WHAT', 'ABOUT', 'FOUND BY', 'AMOUNT', 'RESPONSIBLE', 'LAST DAY', 'DONE', '']}
        >
          {rows.map(f => (
            <Row key={f.id} f={f} m={m} />
          ))}
        </Table>
      )}
    </Card>
  )
}
