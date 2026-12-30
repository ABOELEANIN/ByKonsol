'use client'
import { incotermLabel } from '@/shared/lib/incoterms'
import { ListCard } from '@/shared/ui/PageParts'
import { Waiting } from '@/shared/ui/NoAnswer'
import { dayText } from '@/shared/lib/when'
import { useLineOrders } from '../../hooks/useLineOrders'
import type { BoardRow, LineOrder } from '../../lib/board'
import { itemNameOf, qty } from '../../lib/goods'
import { cell, dim, LATE, text } from './look'
import { Said, OrderBox } from './OrderBox'

type Line = LineOrder['lines'][number]
const sizeOf = (l: Line) => [l.kg && `${qty(l.kg)} kg`, l.m3 && `${qty(l.m3)} m³`].filter(Boolean).join(' · ') || '—'

/** The goods of an order: what was ordered, and how much of it is on this request or shipment */
function Goods({ lines, request }: { lines: Line[]; request: boolean }) {
  const sized = lines.some(l => l.kg || l.m3)
  const here = request ? 'ON THIS REQUEST' : 'ON THIS SHIPMENT'
  const head = ['GOODS', 'HS CODE', 'ORDERED', here, ...(sized ? ['WEIGHT AND VOLUME'] : [])]
  return (
    <div style={{ maxHeight: 340, overflow: 'auto' }}>
      <ListCard head={head} none="No goods yet." empty={!lines.length}>
        {lines.map(l => (
          <tr key={l.id}>
            <td translate="no" style={cell}>
              {itemNameOf(l)}
            </td>
            <td translate="no" style={cell}>
              {l.hs ?? '—'}
            </td>
            <td translate="no" style={cell}>{`${qty(l.ordered)} ${l.uom}`}</td>
            <td translate="no" style={{ ...cell, fontWeight: 600 }}>{`${qty(l.qty)} ${l.uom}`}</td>
            {sized && (
              <td translate="no" style={cell}>
                {sizeOf(l)}
              </td>
            )}
          </tr>
        ))}
      </ListCard>
    </div>
  )
}

const Order = ({ o, request }: { o: LineOrder; request: boolean }) => (
  <OrderBox
    no={o.no}
    notes={o.notes}
    facts={
      <>
        <Said label="Order date" value={dayText(o.date)} />
        {o.incoterm && <Said words label="Incoterm" value={incotermLabel(o.incoterm)} />}
        {o.cancelled && <span style={{ ...dim, color: LATE, fontWeight: 700 }}>Cancelled</span>}
      </>
    }
  >
    <Goods lines={o.lines} request={request} />
  </OrderBox>
)

/** The orders of an opened line, each with its goods under its number, above the card that has to be worked on */
export default function LineOrders({ r }: { r: BoardRow }) {
  const { orders, why, load } = useLineOrders(r.id)
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ ...dim, fontSize: 11, marginBottom: 6 }}>ORDERS</div>
      {!orders || why ? (
        <Waiting why={why} again={load} />
      ) : !orders.length ? (
        <span translate="no" style={text}>
          {r.orders.join(', ')}
        </span>
      ) : (
        orders.map(o => <Order key={o.id} o={o} request={r.request} />)
      )}
    </div>
  )
}
