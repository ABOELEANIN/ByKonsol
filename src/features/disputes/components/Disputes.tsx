import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, grid, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRegister'
import { ABOUT, type Dispute, disputeForm, STAGES, stepForm } from '../lib/disputes'
import { Due, moneyOf, Said } from './parts'

const COLORS: Record<string, string> = { OPEN: C.orange, WON: C.green, LOST: C.red, SETTLED: C.faint }
const stageOf = (d: Dispute) => (d.status === 'OPEN' ? d.stage : d.status)

function Steps({ d }: { d: Dispute }) {
  if (!d.steps.length) return <Empty>No step yet.</Empty>
  return (
    <Table heads={['DAY', 'STEP', 'REFERENCE', 'NOTE', 'BY']}>
      {d.steps.map(s => (
        <tr key={s.id}>
          <Td>
            <Value>{s.on}</Value>
          </Td>
          <Td>
            <Word>{STAGES[s.stage]}</Word>
          </Td>
          <Td>
            <Value>{s.reference}</Value>
          </Td>
          <Td>
            <Typed>{s.note}</Typed>
          </Td>
          <Td>
            <Value>{s.by}</Value>
          </Td>
        </tr>
      ))}
    </Table>
  )
}
function CaseFile({ d, m }: { d: Dispute; m: Loaded }) {
  const buttons = m.home.may && (
    <div style={{ display: 'flex', gap: 8 }}>
      {d.status === 'OPEN' && (
        <Btn small variant="ghost" onClick={() => m.dispute.open(disputeForm(d))}>
          EDIT
        </Btn>
      )}
      <Btn small onClick={() => m.step.open(stepForm(d))}>
        + NEXT STEP
      </Btn>
    </div>
  )
  return (
    <Card title={`CASE FILE ${d.no}`} right={buttons}>
      <div style={{ ...grid, padding: 14 }}>
        <Said label="SUBJECT">
          <Typed>{d.subject}</Typed>
        </Said>
        <Said label="OUR POSITION">{d.our_position}</Said>
        <Said label="POSITION OF CUSTOMS">{d.customs_position}</Said>
        <Said label="LEGAL BASIS">{d.legal_basis}</Said>
        <Said label="DISPUTED AMOUNT">{moneyOf(d.amount, d.currency)}</Said>
        <Said label="FINAL AMOUNT">{moneyOf(d.final_amount, d.currency)}</Said>
        <Said label="REFERENCE">{d.reference}</Said>
        <Said label="OPENED ON">{d.opened_on}</Said>
        <Said label="CLOSED ON">{d.closed_on}</Said>
        <Said label="HOW IT ENDED">{d.outcome}</Said>
      </div>
      <Steps d={d} />
    </Card>
  )
}
function Row({ d, m }: { d: Dispute; m: Loaded }) {
  return (
    <tr>
      <Td style={{ color: C.text, whiteSpace: 'nowrap' }}>
        <Value>{d.no}</Value>
      </Td>
      <Td>
        <Value>{[d.declaration_no, d.line_no].filter(Boolean).join(' / ') || d.shipment}</Value>
      </Td>
      <Td>
        <Word>{ABOUT[d.about]}</Word>
      </Td>
      <Td>
        <Typed>{d.subject}</Typed>
      </Td>
      <Td style={num}>
        <Value>{moneyOf(d.amount, d.currency)}</Value>
      </Td>
      <Due day={d.status === 'OPEN' ? d.appeal_until : null} today={m.home.today} />
      <Td>
        <Value>{d.person}</Value>
      </Td>
      <Td>
        <Badge color={COLORS[d.status]}>{STAGES[stageOf(d)]}</Badge>
      </Td>
      <Td>
        <Btn small variant="ghost" onClick={() => m.setAt(m.at === d.id ? '' : d.id)}>
          {m.at === d.id ? 'CLOSE' : 'CASE FILE'}
        </Btn>
      </Td>
    </tr>
  )
}

/** Each dispute with customs and its case file */
export function Disputes({ m }: { m: Loaded }) {
  const { disputes, may } = m.home
  const open = disputes.find(d => d.id === m.at)
  const add = may && (
    <Btn small onClick={() => m.dispute.open(disputeForm())}>
      + OPEN A DISPUTE
    </Btn>
  )
  return (
    <>
      <Card title="DISPUTES WITH CUSTOMS" right={add}>
        {disputes.length === 0 ? (
          <Empty>No dispute yet.</Empty>
        ) : (
          <Table
            list="customs-disputes"
            heads={[
              ...['CASE', 'DECLARATION NO', 'ABOUT', 'SUBJECT', 'DISPUTED AMOUNT', 'LAST DAY TO APPEAL'],
              ...['RESPONSIBLE', 'STATUS', ''],
            ]}
          >
            {disputes.map(d => (
              <Row key={d.id} d={d} m={m} />
            ))}
          </Table>
        )}
      </Card>
      {open && <CaseFile d={open} m={m} />}
    </>
  )
}
