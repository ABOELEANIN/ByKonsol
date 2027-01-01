'use client'
import Link from '@/shared/lib/nav'
import { whyOf } from '@/features/shipments/goods'
import { C, exo, Input, Td } from '@/shared/ui/kit'
import { Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import { qty } from '../../lib/customs'
import type { Dec, Line } from '../../lib/customs'
import type { Sources } from '../../hooks/useSources'
import { fitting, take, takenOf, WHY_NOT, type Choice } from '../../lib/sources'
import { textCell } from '../customsCells'

const HEADS = [
  ...['ORDER LINE OR CASE', 'SHIPMENT', 'GOODS', 'LEFT TO DECLARE', 'THIS LINE', 'LEFT AFTER', 'WHY'],
  ...['ON THE SHIPMENT', 'ON HOLD', 'DECLARED ELSEWHERE', 'ON OTHER DRAFTS'],
]
const Num = ({ n, color }: { n: number | null; color?: string }) => (
  <Td style={{ ...num, color }}>
    <Value>{n === null ? '—' : qty(n)}</Value>
  </Td>
)

/** What stays after this line; only where both count in the same unit, otherwise the database converts */
const after = (l: Line, r: Choice) => (!l.uom || l.uom === r.uom ? r.left - (Number(takenOf(l, r)) || 0) : null)

function Row({ l, r, set }: { l: Line; r: Choice; set: (qty: string) => void }) {
  const rest = after(l, r)
  const over = rest !== null && rest < 0
  return (
    <tr>
      <Td style={{ color: C.text, ...nowrap }}>
        <Word>{r.what}</Word> <Value>{r.name}</Value>
      </Td>
      <Td>
        {r.shipment ? (
          <Link href={`/shipments/${r.shipment.id}`} target="_blank" style={{ color: C.blue }}>
            <Value>{r.shipment.name}</Value>
          </Link>
        ) : (
          '—'
        )}
      </Td>
      <Td>
        <Value>{[r.code, r.description, r.uom].filter(Boolean).join(' · ')}</Value>
      </Td>
      <Num n={r.left} color={C.text} />
      <Td>{textCell(takenOf(l, r), set, 80, '0', exo, 'QTY')}</Td>
      <Num n={rest} color={over ? C.red : undefined} />
      <Td style={{ color: C.red }}>
        {r.why ? <Word>{WHY_NOT[r.why] ?? whyOf(r.why)}</Word> : over ? <Word>More than is left</Word> : null}
      </Td>
      <Num n={r.all} />
      <Num n={r.held} color={r.held ? C.red : undefined} />
      <Num n={r.filed} />
      <Num n={r.drafts} />
    </tr>
  )
}

/** Where the goods of one line come from: each block with what is on the shipment, held, declared already and left */
export function SourceGrid({ line, i, s, change }: Props) {
  const rows = fitting(line, s.rows)
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ color: C.faint, fontSize: 12, flex: 1 }}>WHERE THE GOODS COME FROM</span>
        <div style={{ width: 280 }}>
          <Input
            value={s.search}
            aria-label="Find other sources"
            placeholder="Order, shipment, goods or import…"
            onChange={e => s.setSearch(e.target.value)}
          />
        </div>
      </div>
      {s.why && (
        <div role="alert" style={{ color: C.red, fontSize: 13 }}>
          {s.why}
        </div>
      )}
      {rows.length ? (
        <Table heads={HEADS}>
          {rows.map(r => (
            <Row key={r.key + r.id} l={line} r={r} set={v => change(d => take(d, i, r, v))} />
          ))}
        </Table>
      ) : (
        <Hint>
          No line of an approved order fits yet. Choose the shipment of the declaration, or look for the order, the
          refused goods or the import.
        </Hint>
      )}
    </div>
  )
}
type Props = { line: Line; i: number; s: Sources; change: (to: (d: Dec) => Dec) => void }
