import { Badge, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, nowrap, num, Table, Typed, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useReconciliation'
import { money, type Statement } from '../lib/reconciliation'

function Line({ s, m }: { s: Statement; m: Loaded }) {
  const g = m.home.rows.find(r => r.part === 'GUARANTEE' && r.of === s.guarantee)
  const currency = g?.currency ?? null
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{g?.ref}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{s.on}</Value>
      </Td>
      <Td>
        <Value>{s.reference}</Value>
        <div style={{ fontSize: 12 }}>
          <Typed>{s.note}</Typed>
        </div>
      </Td>
      <Td style={num}>
        <Value>{money(s.used, currency)}</Value>
      </Td>
      <Td style={num}>
        <Value>{money(s.ours, currency)}</Value>
      </Td>
      <Td>
        {s.used === s.ours ? <Badge color={C.green}>Agrees</Badge> : <Badge color={C.red}>Differs</Badge>}{' '}
        {s.used !== s.ours && <Value>{money(s.used - s.ours, currency)}</Value>}
      </Td>
      <Td>
        <Value>{s.by}</Value>
      </Td>
      <Td>{m.home.may && <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.undo(s.id, note)} />}</Td>
    </tr>
  )
}

/** What the bank said beside what the app had on the same day */
export function Statements({ m }: { m: Loaded }) {
  const { statements } = m.home
  return (
    <Card title="STATEMENTS OF THE BANK">
      {statements.length === 0 ? (
        <Empty>No statement yet.</Empty>
      ) : (
        <Table
          list="guarantee-statements"
          heads={['GUARANTEE', 'DAY', 'NUMBER OF THE PAPER', 'USED, AS THE BANK SAYS', 'USED HERE', 'RESULT', 'BY', '']}
        >
          {statements.map(s => (
            <Line key={s.id} s={s} m={m} />
          ))}
        </Table>
      )}
    </Card>
  )
}
