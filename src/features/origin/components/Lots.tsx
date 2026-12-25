import { Badge, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, Table, Value } from '@/shared/ui/register'
import { qty, type Home } from '../lib/origin'

/** Received goods and whether a paper says where they come from */
export function Lots({ home }: { home: Home }) {
  return (
    <Card title="RECEIVED GOODS">
      <div style={{ padding: '10px 16px' }}>
        <Hint>Goods without a proof can count as foreign when an agreement is checked.</Hint>
      </div>
      {home.lots.length === 0 ? (
        <Empty>No received goods yet.</Empty>
      ) : (
        <Table list="lots-of-origin" heads={['CODE', 'LOT', 'QUANTITY', 'ORIGIN', 'PROOF']}>
          {home.lots.map(l => (
            <tr key={`${l.item_code}|${l.lot_no}`}>
              <Td style={{ color: C.text }}>
                <Value>{l.item_code}</Value>
              </Td>
              <Td>
                <Value>{l.lot_no}</Value>
              </Td>
              <Td>
                <Value>{qty(l.quantity)}</Value>
              </Td>
              <Td>{l.origin_country ? <Value>{l.origin_country}</Value> : <Badge color={C.orange}>Unknown</Badge>}</Td>
              <Td>
                <Badge color={l.proven ? C.green : C.faint}>{l.proven ? 'Proof on file' : 'No proof'}</Badge>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
