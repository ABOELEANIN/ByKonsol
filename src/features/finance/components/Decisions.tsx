import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useFinance'
import { type Decision, decisionForm, GENERAL_RULES, MADE_BY, STATES } from '../lib/finance'
import { Goods, Small } from './parts'

const COLORS = { DRAFT: C.orange, APPROVED: C.green, EXPIRED: C.red, ENDED: C.faint }
function Actions({ d, m }: { d: Decision; m: Loaded }) {
  const { may, may_approve } = m.home
  if (!may || d.state === 'ENDED') return null
  const draft = d.state === 'DRAFT'
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {draft && <Small press={() => m.decision.open(decisionForm(d))}>EDIT</Small>}
      {draft && may_approve && (
        <Btn small disabled={m.busy} onClick={() => void m.approve(d.id)}>
          APPROVE
        </Btn>
      )}
      {(draft || may_approve) && <ReasonButton busy={m.busy} label="END" run={note => m.endDecision(d.id, note)} />}
    </div>
  )
}
function DecisionRow({ d, m }: { d: Decision; m: Loaded }) {
  return (
    <tr style={d.state === 'ENDED' ? { opacity: 0.6 } : undefined}>
      <Td style={{ color: C.text }}>
        <Goods item={d.item} name={d.name} />
      </Td>
      <Td>
        <Value>{d.hs}</Value>
        {!!d.other?.length && (
          <div style={{ color: C.red, fontSize: 12 }}>
            <Word>The item profile or a draft declaration has another code:</Word> <Value>{d.other.join(', ')}</Value>
          </div>
        )}
      </Td>
      <Td>
        <Word>{GENERAL_RULES[d.rule]}</Word>
      </Td>
      <Td>
        <Word>{MADE_BY[d.made_by]}</Word>
      </Td>
      <Td>
        <Typed>{d.reason}</Typed>
        <div style={{ fontSize: 12 }}>
          <Value>{d.evidence}</Value>
        </div>
      </Td>
      <Td style={nowrap}>
        <Value>{[d.on, d.until].filter(Boolean).join(' – ')}</Value>
      </Td>
      <Td>
        <Badge color={COLORS[d.state]}>{STATES[d.state]}</Badge>
        {(d.ended_why || d.by) && (
          <div style={{ fontSize: 12 }}>{d.ended_why ? <Typed>{d.ended_why}</Typed> : <Value>{d.by}</Value>}</div>
        )}
      </Td>
      <Td>
        <Actions d={d} m={m} />
      </Td>
    </tr>
  )
}

/** Why an item has its HS code: the rule, who decided, and the evidence */
export function Decisions({ m }: { m: Loaded }) {
  const { decisions, may } = m.home
  return (
    <Card
      title="DECISIONS ABOUT HS CODES"
      right={
        may && (
          <Btn small onClick={() => m.decision.open(decisionForm())}>
            + NEW DECISION
          </Btn>
        )
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          One approved decision counts for an item at a time. The Customs Manager, the Logistics Director or the
          Logistics Manager approves it.
        </Hint>
      </div>
      {decisions.length === 0 ? (
        <Empty>No decision yet.</Empty>
      ) : (
        <Table
          list="hs-decisions"
          heads={['GOODS', 'HS CODE', 'GENERAL RULE', 'DECIDED BY', 'REASON AND EVIDENCE', 'VALID', 'STATUS', '']}
        >
          {decisions.map(d => (
            <DecisionRow key={d.id} d={d} m={m} />
          ))}
        </Table>
      )}
    </Card>
  )
}
