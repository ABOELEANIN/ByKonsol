import Link from '@/shared/lib/nav'
import { Badge, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import { regimeWords } from '@/shared/lib/regimes'
import type { Loaded } from '../hooks/useFinance'
import type { Row } from '../lib/finance'
import { Money, Small, Variance } from './parts'

function DeclarationRow({ r, m }: { r: Row; m: Loaded }) {
  return (
    <tr style={m.at === r.id ? { background: 'rgba(18,154,241,0.08)' } : undefined}>
      <Td style={{ ...nowrap, color: C.text }}>
        {r.no ? <Value>{r.no}</Value> : <Word>DECLARATION WITHOUT A NUMBER</Word>}
        <div style={{ fontSize: 12, color: C.faint }}>
          <Word>{regimeWords(r.regime)}</Word>
        </div>
      </Td>
      <Td>
        {r.shipment && (
          <Link href={`/shipments/${r.shipment_id}`} style={{ color: C.blue }}>
            <Value>{r.shipment}</Value>
          </Link>
        )}
      </Td>
      <Td style={nowrap}>
        <Value>{r.on ?? '—'}</Value>
      </Td>
      <Td>
        <Value>{r.currency}</Value>
      </Td>
      <Money n={r.estimate} />
      <Money n={r.broker} />
      <Money n={r.customs} />
      <Money n={r.paid} bold />
      <Money n={r.suspended} />
      <Money n={r.recoverable} />
      <Variance n={r.variance} />
      <Td style={nowrap}>
        {!r.assessed && r.customs !== null && <Badge color={C.orange}>Assessed in part</Badge>}{' '}
        <Small press={() => m.show(m.at === r.id ? '' : r.id)}>{m.at === r.id ? 'CLOSE' : 'OPEN'}</Small>
      </Td>
    </tr>
  )
}

/** The seven figures of every import declaration */
export function Declarations({ m }: { m: Loaded }) {
  const { rows } = m.home
  return (
    <Card title="FIGURES OF THE DECLARATIONS">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The variance is what was paid, or assessed while nothing is paid, less the estimate. Suspended amounts are not
          paid, and a guarantee never counts as money.
        </Hint>
      </div>
      {rows.length === 0 ? (
        <Empty>No import declaration yet.</Empty>
      ) : (
        <Table
          list="customs-finance"
          heads={[
            ...['DECLARATION NO', 'SHIPMENT', 'DAY', 'CURRENCY', 'ESTIMATE', 'BROKER', 'CUSTOMS', 'PAID'],
            ...['SUSPENDED', 'TO GET BACK', 'VARIANCE', ''],
          ]}
        >
          {rows.map(r => (
            <DeclarationRow key={r.id} r={r} m={m} />
          ))}
        </Table>
      )}
    </Card>
  )
}
