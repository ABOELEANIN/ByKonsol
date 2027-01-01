import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useBooks'
import { DAYS, nameIn, newRule, RULE_STATES, type Rule } from '../lib/books'

function Steps({ m, r }: { m: Loaded; r: Rule }) {
  if (r.status === 'APPROVED')
    return <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.ruleStep(r.id, 'TAKE_BACK', note)} />
  if (r.status !== 'PROPOSED') return null
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <Btn small disabled={m.busy} onClick={() => void m.ruleStep(r.id, 'APPROVE')}>
        APPROVE
      </Btn>
      <ReasonButton busy={m.busy} label="REFUSE" run={note => m.ruleStep(r.id, 'REFUSE', note)} />
    </div>
  )
}

function Row({ m, r }: { m: Loaded; r: Rule }) {
  const tone = r.status === 'APPROVED' ? C.green : r.status === 'PROPOSED' ? C.amber : C.red
  return (
    <tr>
      <Td style={nowrap}>
        <Value>{r.valid_from}</Value>
      </Td>
      <Td>
        <Value>{r.loss_account}</Value>
      </Td>
      <Td>
        <Value>{r.gain_account}</Value>
      </Td>
      <Td>
        <Value>{r.other_account}</Value>
      </Td>
      <Td>
        <Word>{nameIn(DAYS, r.booked_when)}</Word>
      </Td>
      <Td>
        <Value>{r.smallest}</Value>
      </Td>
      <Td>
        <Typed>{r.basis}</Typed>
      </Td>
      <Td>
        <Badge color={tone}>{nameIn(RULE_STATES, r.status)}</Badge>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Typed>{[r.by, r.decider, r.decided_why].filter(Boolean).join(' · ')}</Typed>
        </div>
      </Td>
      <Td>
        <Steps m={m} r={r} />
      </Td>
    </tr>
  )
}

/** How Finance books an exchange difference. The app proposes nothing: the accountant decides. */
export function RulesTab({ m }: { m: Loaded }) {
  return (
    <Card
      title="RULES FOR EXCHANGE DIFFERENCES"
      right={
        <Btn small onClick={() => m.rule.open(newRule())}>
          + NEW RULE
        </Btn>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Your accountant decides the accounts, the day and what is too small to book. A rule counts after another
          person approved it. Until then every exchange difference stays pending.
        </Hint>
      </div>
      {!m.home.rules.length ? (
        <Empty>No rules yet.</Empty>
      ) : (
        <Table
          list="fx-rules"
          heads={[
            ...['VALID FROM', 'LOSS', 'GAIN', 'OTHER SIDE', 'DAY IN THE BOOKS', 'SMALLEST AMOUNT', 'POLICY OR LETTER'],
            ...['STATUS', ''],
          ]}
        >
          {m.home.rules.map(r => (
            <Row key={r.id} m={m} r={r} />
          ))}
        </Table>
      )}
    </Card>
  )
}
