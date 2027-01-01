import Link from '@/shared/lib/nav'
import { C, Td } from '@/shared/ui/kit'
import { Hint, num, Table, Value, Word } from '@/shared/ui/register'
import { PLACES, type SoldLine } from '../lib/quantities'
import { qtyFmt } from '../lib/ordersShared'

function Line({ l }: { l: SoldLine }) {
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{[l.line_no, l.item_code, l.uom].filter(Boolean).join(' · ')}</Value>
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Value>{l.description}</Value>
          </div>
        </Td>
        {PLACES.map(([place]) => (
          <Td key={place} style={num}>
            <Value>{l[place] === null ? '—' : qtyFmt(Number(l[place]))}</Value>
          </Td>
        ))}
      </tr>
      {l.shipments.length > 0 && (
        <tr>
          <td
            colSpan={PLACES.length + 1}
            style={{ paddingBlock: '0 10px', paddingInline: '24px 12px', fontSize: 12, color: C.sec }}
          >
            {l.shipments.map(s => (
              <div key={s.id}>
                <Word>Shipment</Word>{' '}
                <Link href={`/shipments/${s.id}`} style={{ color: C.blue }}>
                  <Value>{`${s.reference} · ${qtyFmt(Number(s.qty))}`}</Value>
                </Link>
              </div>
            ))}
          </td>
        </tr>
      )}
    </>
  )
}

/** Goods sold: each unit is in one place, from the open order to the delivery */
export function SalesQuantities({ lines }: { lines: SoldLine[] }) {
  return (
    <>
      <Table heads={['LINE', ...PLACES.map(([, label]) => label)]}>
        {lines.map(l => (
          <Line key={l.id} l={l} />
        ))}
      </Table>
      <Hint>Steps are written down on the page of the shipment.</Hint>
    </>
  )
}
