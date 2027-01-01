'use client'
import Link from '@/shared/lib/nav'
import { useCallback, useEffect, useState } from 'react'
import { recordOf } from '@/shared/lib/answers'
import { Badge, Btn, C, Empty, errMsg, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Hint, nowrap, num, Table, Value } from '@/shared/ui/register'
import { declarationDifferences } from '../data/customs'
import type { Customs } from '../hooks/useCustoms'
import { qty } from '../lib/customs'
import { DIFFERENCE, type DifferenceRow, type Differences } from '../lib/sources'

const HEADS = [
  ...['WHAT DIFFERS', 'DECLARATION', 'SHIPMENT', 'ORDER LINE', 'GOODS', 'UNIT', 'DECLARED', 'ON THE SHIPMENT'],
  ...['DIFFERENCE', ''],
]
const slash = (a: string | null, b: number | null) => [a, b].filter(x => x !== null && x !== '').join(' / ') || '—'
const amount = (n: number | null) => (
  <Td style={num}>
    <Value>{n === null ? '—' : qty(n)}</Value>
  </Td>
)

function Row({ r, open }: { r: DifferenceRow; open: (id: string) => void }) {
  return (
    <tr>
      <Td>
        <Badge color={r.why.startsWith('BEFORE') ? C.amber : C.red}>{DIFFERENCE[r.why] ?? r.why}</Badge>
      </Td>
      <Td style={nowrap}>
        <Value>{slash(r.declaration_no, r.declaration_line)}</Value>
      </Td>
      <Td>
        {r.shipment_id ? (
          <Link href={`/shipments/${r.shipment_id}`} style={{ color: C.blue }}>
            <Value>{r.shipment ?? '—'}</Value>
          </Link>
        ) : (
          <Value>{r.shipment ?? '—'}</Value>
        )}
      </Td>
      <Td style={nowrap}>
        <Value>{slash(r.order_no, r.line_no)}</Value>
      </Td>
      <Td>
        <Value>{r.item_code ?? '—'}</Value>
      </Td>
      <Td>
        <Value>{r.uom ?? '—'}</Value>
      </Td>
      {amount(r.declared)}
      {amount(r.on_shipment)}
      {amount(r.difference)}
      <Td>
        {r.declaration_id && (
          <Btn small variant="ghost" onClick={() => open(r.declaration_id as string)}>
            OPEN
          </Btn>
        )}
      </Td>
    </tr>
  )
}

/** The tab DIFFERENCES: quantities that do not agree between order, shipment, declaration and return, with a file */
export function DifferencesTab({ m }: { m: Customs }) {
  const [d, setD] = useState<Differences | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await declarationDifferences(m.supabase)
    setWhy(error ? errMsg(error) : '')
    if (!error) setD(recordOf<Differences>(data))
  }, [m.supabase])
  useEffect(() => void load(), [load])
  if (!d) return <Waiting why={why} again={load} />
  if (!d.rows.length) return <Empty>Every declared quantity agrees with its order and its shipment.</Empty>
  return (
    <div>
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Declarations filed before this check began stay as they are. Open one and say where its goods come from, and
          it leaves this list.
        </Hint>
      </div>
      <Table list="declaration-differences" heads={HEADS}>
        {d.rows.map((r, i) => (
          <Row key={i} r={r} open={m.openDeclaration} />
        ))}
      </Table>
    </div>
  )
}
