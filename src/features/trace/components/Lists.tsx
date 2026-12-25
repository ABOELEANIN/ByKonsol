import { Named, qty } from '@/features/industrial/parts'
import { Btn, C, Empty, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Trace } from '../hooks/useTrace'
import { regimeName } from '../lib/trace'

export const Amount = ({ n, unit }: { n: number | null; unit?: string | null }) => (
  <Td style={num}>
    <Value>{n === null ? '—' : `${qty(n)} ${unit ?? ''}`}</Value>
  </Td>
)
const Plain = ({ children }: { children: string | null }) => (
  <Td style={nowrap}>
    <Value>{children ?? '—'}</Value>
  </Td>
)
const Show = ({ busy, show }: { busy: boolean; show: () => void }) => (
  <Td>
    <Btn small variant="ghost" disabled={busy} onClick={show}>
      SHOW
    </Btn>
  </Td>
)

export function LotsTab({ m }: { m: Trace }) {
  const { lots } = m.home
  if (!lots.length) return <Empty>No lots found.</Empty>
  return (
    <Card title="LOTS">
      <Table
        list="lots"
        heads={['MATERIAL', 'LOT', 'CUSTOMS REGIME', 'DECLARATION', 'RECEIVED ON', 'RECEIVED', 'IN CUSTODY', '']}
      >
        {lots.map(l => (
          <tr key={`${l.item_code}\n${l.lot_no}`}>
            <Named code={l.item_code} below={l.name} />
            <Plain>{l.lot_no}</Plain>
            <Td>
              <Word>{regimeName(l.regime)}</Word>
            </Td>
            <Plain>{l.declaration_no}</Plain>
            <Plain>{l.received_on}</Plain>
            <Amount n={l.qty} unit={l.uom} />
            <Amount n={l.left_qty} unit={l.uom} />
            <Show busy={m.busy} show={() => void m.showLot(l.item_code, l.lot_no)} />
          </tr>
        ))}
      </Table>
    </Card>
  )
}

export function ExportsTab({ m }: { m: Trace }) {
  const { exports } = m.home
  if (!exports.length) return <Empty>No exports found.</Empty>
  return (
    <Card title="EXPORTS">
      <Table list="exports" heads={['PRODUCT', 'LOT', 'EXPORT DECLARATION', 'DAY', 'QUANTITY', '']}>
        {exports.map(x => (
          <tr key={x.consumption_id}>
            <Named code={x.item_code} below={x.name} />
            <Plain>{x.lot_no}</Plain>
            <Plain>{x.declaration_no}</Plain>
            <Plain>{x.as_of}</Plain>
            <Amount n={x.qty} unit={x.uom} />
            <Show busy={m.busy} show={() => void m.showExport(x.consumption_id)} />
          </tr>
        ))}
      </Table>
    </Card>
  )
}

/** One material can lie under several regimes: each keeps its own balance */
export function BalancesTab({ m }: { m: Trace }) {
  const { balances } = m.home
  if (!balances.length) return <Empty>No imported material found.</Empty>
  return (
    <Card title="BALANCE BY CUSTOMS REGIME">
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The same material can come in under several customs regimes. Each regime keeps its own balance: they are never
          added, and an approval of the Industrial Control Authority changes none of them.
        </Hint>
      </div>
      <Table list="custody-balances" heads={['MATERIAL', 'CUSTOMS REGIME', 'LOTS', 'RECEIVED', 'IN CUSTODY']}>
        {balances.map(b => (
          <tr key={`${b.item_code}\n${b.regime}`}>
            <Named code={b.item_code} below={b.name} />
            <Td style={{ color: C.text }}>
              <Word>{regimeName(b.regime)}</Word>
            </Td>
            <Td style={num}>
              <Value>{b.lots}</Value>
            </Td>
            <Amount n={b.qty} unit={b.uom} />
            <Amount n={b.left_qty} unit={b.uom} />
          </tr>
        ))}
      </Table>
    </Card>
  )
}
