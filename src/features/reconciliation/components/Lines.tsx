import Link from '@/shared/lib/nav'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, nowrap, num, Table, Tick, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useReconciliation'
import { isClosed, many, money, NAMES, pageOf, PARTS, type Row, statementForm, STATUSES } from '../lib/reconciliation'

const COLORS: Record<string, string> = {
  ...{ OPEN: C.orange, REJECTED: C.red, DOCUMENTS: C.orange, INFO_REQUESTED: C.orange },
  ...{ DISCHARGED: C.green, APPROVED: C.green, CLOSED: C.faint },
}
function Line({ r, m }: { r: Row; m: Loaded }) {
  const { may, today } = m.home
  return (
    <tr style={isClosed(r.status) ? { opacity: 0.65 } : undefined}>
      <Td>
        <Word>{PARTS[r.part]}</Word>
      </Td>
      <Td style={{ color: C.text }}>
        <Value>{r.ref}</Value>
      </Td>
      <Td>
        <Value>{r.item}</Value>
      </Td>
      <Td>
        <Badge color={COLORS[r.status] ?? C.blue}>{STATUSES[r.status]}</Badge>
        {!!r.n && (
          <div style={{ fontSize: 12 }}>
            <Word>{`${r.n} lines differ or are not counted`}</Word>
          </div>
        )}
      </Td>
      <Td style={num}>
        <Value>{many(r.quantity, r.uom)}</Value>
      </Td>
      <Td style={num}>
        <Value>{money(r.amount, r.currency)}</Value>
      </Td>
      <Td style={{ ...nowrap, color: r.due && r.due < today ? C.red : undefined }}>
        <Value>{r.due}</Value>
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {may && r.part === 'GUARANTEE' && r.status !== 'CLOSED' && (
            <Btn small variant="ghost" onClick={() => m.statement.open(statementForm(r))}>
              + STATEMENT
            </Btn>
          )}
          <Link href={pageOf(r)} style={{ color: C.blue, ...nowrap }}>
            OPEN PAGE
          </Link>
        </div>
      </Td>
    </tr>
  )
}

/** The lines of one reconciliation */
export function Lines({ m }: { m: Loaded }) {
  const rows = m.home.rows.filter(r => r.code === m.code && (m.closed || !isClosed(r.status)))
  return (
    <Card
      title={NAMES[m.code].name}
      right={
        <Tick on={m.closed} set={m.setClosed}>
          Show closed lines too
        </Tick>
      }
    >
      {rows.length === 0 ? (
        <Empty>Nothing is open.</Empty>
      ) : (
        <Table
          list="customs-reconciliation-lines"
          heads={['KIND', 'NUMBER', 'GOODS', 'STATUS', 'OPEN QUANTITY', 'OPEN AMOUNT', 'LAST DAY', '']}
        >
          {rows.map(r => (
            <Line key={`${r.part}${r.ref}${r.item}${r.of}`} r={r} m={m} />
          ))}
        </Table>
      )}
    </Card>
  )
}
