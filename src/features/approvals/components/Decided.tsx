import { Badge, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import { isoDay } from '@/shared/lib/when'
import type { Loaded } from '../hooks/useApprovals'
import { KIND } from '../lib/approvals'

/** The decisions that were made on this page: who, for whom, and why */
export function Decided({ m }: { m: Loaded }) {
  const { decisions } = m.home
  return (
    <Card title="DECIDED HERE">
      <div style={{ padding: '10px 16px' }}>
        <Hint>
          What was approved on the page of a record is in the history of that record. This list is never changed.
        </Hint>
      </div>
      {decisions.length === 0 ? (
        <Empty>Nothing was decided here yet.</Empty>
      ) : (
        <Table list="approval-decisions" heads={['DAY', 'KIND', 'WHAT', 'DECISION', 'BY', 'FOR', 'REASON']}>
          {decisions.map(d => (
            <tr key={d.id}>
              <Td style={nowrap}>
                <Value>{isoDay(d.day)}</Value>
              </Td>
              <Td>
                <Word>{KIND[d.kind]}</Word>
              </Td>
              <Td style={{ color: C.text }}>
                <Value>{d.label}</Value>
              </Td>
              <Td>
                <Badge color={d.decision === 'APPROVED' ? C.green : C.red}>
                  {d.decision === 'APPROVED' ? 'Approved' : 'Refused'}
                </Badge>
              </Td>
              <Td>
                <Value>{d.by ?? '—'}</Value>
              </Td>
              <Td>
                <Value>{d.for ?? '—'}</Value>
              </Td>
              <Td>
                <Typed>{d.note ?? '—'}</Typed>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
