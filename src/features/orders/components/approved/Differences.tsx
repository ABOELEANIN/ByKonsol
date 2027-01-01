import Link from '@/shared/lib/nav'
import { qty, whyOf, type Hold } from '@/features/shipments/goods'
import { Badge, C, Empty, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, nowrap, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useDifferences } from '../../hooks/useApproved'

const link = { color: C.blue }

const Why = ({ h }: { h: Hold }) => (
  <div>
    <Value>{[h.order_no, h.line_no].filter(Boolean).join(' / ')}</Value> <Word>{whyOf(h.code)}</Word>{' '}
    <Value>{h.detail && `+${qty(Number(h.detail))}`}</Value>
  </div>
)

/** Where shipments and declarations do not fit the approved orders */
export function Differences() {
  const { answer: d, why, load } = useDifferences()
  if (!d) return <Waiting why={why} again={load} />
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Card title="SHIPMENTS THAT DO NOT FIT THEIR ORDERS">
        {d.held.length ? (
          <Table list="order-holds" heads={['SHIPMENT', 'WHY', 'STATUS']}>
            {d.held.map(s => (
              <tr key={s.id}>
                <Td>
                  <Link href={`/shipments/${s.id}`} style={link}>
                    <Value>{s.reference}</Value>
                  </Link>
                </Td>
                <Td>
                  {s.holds.map(h => (
                    <Why key={[h.code, h.order_no, h.line_no].join()} h={h} />
                  ))}
                </Td>
                <Td>
                  <Badge color={s.left ? C.amber : C.red}>{s.left ? 'Left already' : 'On hold'}</Badge>
                </Td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>Every shipment fits its orders.</Empty>
        )}
      </Card>
      <Card title="GOODS THAT LEFT DURING A HOLD">
        {d.left_under_hold.length ? (
          <Table list="left-under-hold" heads={['SHIPMENT', 'QUANTITY', 'DAY', 'WHY IT WAS ON HOLD', 'NOTE', 'BY']}>
            {d.left_under_hold.map((e, i) => (
              <tr key={i}>
                <Td>
                  <Link href={`/shipments/${e.shipment}`} style={link}>
                    <Value>{e.reference}</Value>
                  </Link>
                </Td>
                <Td style={num}>
                  <Value>{qty(e.qty)}</Value>
                </Td>
                <Td style={nowrap}>
                  <Value>{e.on}</Value>
                </Td>
                <Td>
                  <Word>{e.why}</Word>
                </Td>
                <Td>
                  <Typed>{e.note ?? '—'}</Typed>
                </Td>
                <Td>
                  <Value>{e.by ?? '—'}</Value>
                </Td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>Nothing left during a hold.</Empty>
        )}
      </Card>
      <Card title="DECLARATIONS WITHOUT A SHIPMENT">
        <div style={{ padding: '10px 16px' }}>
          <Hint>
            Goods are declared to customs under an approved order. These declarations have no shipment, and so no order.
          </Hint>
          <Word>Counted since</Word> <Value>{d.from_day}</Value>
        </div>
        {d.declared.length ? (
          <Table list="declared-without-order" heads={['DECLARATION', 'DAY']}>
            {d.declared.map(x => (
              <tr key={x.id}>
                <Td style={{ color: C.text }}>
                  <Value>{x.declaration_no}</Value>
                </Td>
                <Td style={nowrap}>
                  <Value>{x.on ?? '—'}</Value>
                </Td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>Every declaration belongs to a shipment.</Empty>
        )}
      </Card>
    </div>
  )
}
