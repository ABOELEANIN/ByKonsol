'use client'
import { useState } from 'react'
import { incotermLabel } from '@/shared/lib/incoterms'
import { itemDisplayName } from '@/shared/lib/itemName'
import { PlusBox } from '@/shared/ui/Collapse'
import { ListCard } from '@/shared/ui/PageParts'
import { Waiting } from '@/shared/ui/NoAnswer'
import { useLineOrders } from '../../hooks/useLineOrders'
import type { BoardRow, LineOrder } from '../../lib/board'
import { goodsName, qty } from '../../lib/goods'
import { dim, LATE, text } from './look'

const cell: React.CSSProperties = { ...text, padding: '9px 14px', borderTop: '1px solid var(--byk-border)' }
type Line = LineOrder['lines'][number]
const nameOf = (l: Line) => goodsName({ item_code: l.item_code, description: itemDisplayName(l) || null })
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
              {nameOf(l)}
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

/** `words`: the value is a text of the app, in the language of the reader */
const Said = ({ label, value, words = false }: { label: string; value: string; words?: boolean }) => (
  <span style={text}>
    <span style={dim}>{label}</span> <span translate={words ? undefined : 'no'}>{value}</span>
  </span>
)

function Order({ o, request }: { o: LineOrder; request: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <section aria-label={o.no} style={{ border: '1px solid var(--byk-border)', borderRadius: 8, marginBottom: 8 }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{
          ...{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 18px', width: '100%' },
          ...{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'start', padding: '10px 14px' },
        }}
      >
        <PlusBox open={open} color="#129AF1" />
        <span translate="no" style={{ ...text, fontWeight: 700 }}>
          {o.no}
        </span>
        <Said label="Order date" value={new Date(o.date).toLocaleDateString()} />
        {o.incoterm && <Said words label="Incoterm" value={incotermLabel(o.incoterm)} />}
        {o.cancelled && <span style={{ ...dim, color: LATE, fontWeight: 700 }}>Cancelled</span>}
      </button>
      {open && (
        <div style={{ padding: '0 14px 14px' }}>
          {o.notes && (
            <p style={{ ...text, margin: '0 0 10px', whiteSpace: 'pre-wrap' }}>
              <Said label="Notes" value={o.notes} />
            </p>
          )}
          <Goods lines={o.lines} request={request} />
        </div>
      )}
    </section>
  )
}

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
