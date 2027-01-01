import Link from '@/shared/lib/nav'
import { Badge, Btn, C, Td } from '@/shared/ui/kit'
import { Card, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useReconciliation'
import { NAMES, STATUSES, summaryOf } from '../lib/reconciliation'

const Each = ({ of }: { of: string[] }) => (
  <Td style={num}>
    {of.length
      ? of.map(x => (
          <div key={x}>
            <Value>{x}</Value>
          </div>
        ))
      : '—'}
  </Td>
)
function Line({ code, m }: { code: string; m: Loaded }) {
  const s = summaryOf(code, m.home.rows, m.home.today)
  const { name, page, code: shown } = NAMES[code]
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{shown}</Value> · <Word>{name}</Word>
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {s.statuses.map(x => (
            <span key={x.status} style={nowrap}>
              <Badge>{STATUSES[x.status]}</Badge> <Value>{x.n}</Value>
            </span>
          ))}
          {!s.open && <Word>Nothing is open.</Word>}
        </div>
      </Td>
      <Td style={num}>
        <Value>{s.open}</Value>
      </Td>
      <Each of={s.quantities} />
      <Each of={s.amounts} />
      <Td style={{ ...nowrap, color: s.late ? C.red : undefined }}>
        <Value>{s.due}</Value>
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Btn small variant="ghost" onClick={() => m.setCode(m.code === code ? '' : code)}>
            {m.code === code ? 'CLOSE' : 'LINES'}
          </Btn>
          <Link href={page} style={{ color: C.blue, ...nowrap }}>
            OPEN PAGE
          </Link>
        </div>
      </Td>
    </tr>
  )
}

/** One line for each reconciliation whose module is switched on */
export function Overview({ m }: { m: Loaded }) {
  return (
    <Card title="ALL RECONCILIATIONS">
      <Table
        list="customs-reconciliation"
        heads={['RECONCILIATION', 'STATUS', 'OPEN LINES', 'OPEN QUANTITY', 'OPEN AMOUNT', 'NEXT LAST DAY', '']}
      >
        {Object.keys(NAMES)
          .filter(code => m.home.on.includes(code))
          .map(code => (
            <Line key={code} code={code} m={m} />
          ))}
      </Table>
    </Card>
  )
}
