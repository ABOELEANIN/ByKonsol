import Link from 'next/link'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRegister'
import { countsOf, detailOf, KINDS, pageOf, type Point } from '../lib/disputes'
import { Due, moneyOf } from './parts'

function Open({ p, m }: { p: Point; m: Loaded }) {
  const href = pageOf(p)
  if (href)
    return (
      <Link href={href} style={{ color: C.blue, whiteSpace: 'nowrap' }}>
        OPEN
      </Link>
    )
  return (
    <Btn small variant="ghost" onClick={() => m.setTab(p.kind === 'DISPUTE' ? 'DISPUTES' : 'FINDINGS')}>
      OPEN
    </Btn>
  )
}
function Kinds({ m }: { m: Loaded }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8, padding: 14 }}>
      {countsOf(m.home.rows, m.home.today).map(k => (
        <button
          key={k.kind}
          type="button"
          aria-pressed={m.kind === k.kind}
          disabled={!k.all}
          onClick={() => m.setKind(m.kind === k.kind ? '' : k.kind)}
          style={{
            ...{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 12px', borderRadius: 8 },
            ...{ border: `1px solid ${m.kind === k.kind ? C.blue : C.border}`, background: 'transparent' },
            ...{ color: k.all ? C.text : C.muted, font: 'inherit', fontSize: 13, textAlign: 'start' },
            cursor: k.all ? 'pointer' : 'default',
          }}
        >
          <Word>{k.name}</Word>
          <span style={{ color: k.late ? C.red : undefined, fontWeight: 600 }}>
            <Value>{k.all}</Value>
          </span>
        </button>
      ))}
    </div>
  )
}

/** Everything that is open, read from the pages where it is kept */
export function Points({ m }: { m: Loaded }) {
  const rows = m.home.rows.filter(r => !m.kind || r.kind === m.kind)
  return (
    <Card title="COMPLIANCE REGISTER">
      <Kinds m={m} />
      {rows.length === 0 ? (
        <Empty>Nothing is open.</Empty>
      ) : (
        <Table list="compliance-register" heads={['KIND', 'WHAT', 'WHY', 'SHIPMENT', 'LAST DAY', 'AMOUNT', '']}>
          {rows.map((r, i) => (
            <tr key={`${r.kind}${r.detail}${r.of}${i}`}>
              <Td>
                <Word>{KINDS[r.kind]}</Word>
              </Td>
              <Td style={{ color: C.text }}>
                <Value>{r.what}</Value>
              </Td>
              <Td>
                <Word>{detailOf(r)}</Word>
              </Td>
              <Td style={nowrap}>
                <Value>{r.shipment}</Value>
              </Td>
              <Due day={r.due} today={m.home.today} />
              <Td style={num}>
                <Value>{moneyOf(r.amount, r.currency)}</Value>
              </Td>
              <Td>
                <Open p={r} m={m} />
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}
