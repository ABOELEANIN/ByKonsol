'use client'
// Shipments and orders of the organization the user works for that the external organization takes part in.
// Only demo organizations have them; for every other organization this shows nothing.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { C, exo, mono } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { dayText } from '@/shared/lib/when'
import { actAsRecords } from '../../data/access'
import { ACT_EVENT, lab } from '../actAsShared'

type Shipment = {
  id: string
  reference: string | null
  module: string | null
  status: string
  port_of_loading: string | null
  port_of_discharge: string | null
  due_at: string | null
  created_at: string
}
type Order = {
  kind: 'PO' | 'SO'
  id: string
  order_no: string
  order_date: string
  status: string
  currency: string | null
  total: number | null
}
type Records = { shipments: Shipment[]; orders: Order[] }

const NONE: Records = { shipments: [], orders: [] }
const th: CSSProperties = { ...lab, textAlign: 'start', padding: '8px 10px', borderBottom: `1px solid ${C.border}` }
const td: CSSProperties = {
  fontFamily: exo,
  fontSize: 13,
  color: C.text,
  padding: '8px 10px',
  borderBottom: `1px solid ${C.border}`,
}
const code: CSSProperties = { ...td, fontFamily: mono, fontSize: 12 }
const words = (status: string) => status.replace(/_/g, ' ').toUpperCase()
const day = (at: string | null) => (at ? dayText(at) : '—')

function useRecords() {
  const [supabase] = useState(() => createClient())
  const [records, setRecords] = useState<Records>(NONE)
  const [why, setWhy] = useState('')
  const [turn, setTurn] = useState(0)
  const ask = useLatest()
  useEffect(() => {
    const newest = ask()
    actAsRecords(supabase).then(answer => {
      if (!newest()) return
      setWhy(unread(answer))
      setRecords((answer.data as Records | null) ?? NONE)
    })
  }, [supabase, ask, turn])
  const again = () => setTurn(n => n + 1)
  useEffect(() => {
    // the lists of the organization acted for before must not stand under the name of the new one
    const other = () => {
      setRecords(NONE)
      setTurn(n => n + 1)
    }
    window.addEventListener(ACT_EVENT, other)
    return () => window.removeEventListener(ACT_EVENT, other)
  }, [])
  return { records, why, again }
}

function Block({ title, heads, rows }: { title: string; heads: string[]; rows: ReactNode[] }) {
  if (!rows.length) return null
  return (
    <section aria-label={title} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontFamily: exo, fontSize: 16, fontWeight: 700, color: C.text }}>
        <span>{title}</span> <span style={lab}>{rows.length}</span>
      </div>
      <div style={{ overflowX: 'auto', border: `1px solid ${C.border}`, borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {heads.map(h => (
                <th key={h} style={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
    </section>
  )
}

const shipmentRow = (s: Shipment) => (
  <tr key={s.id}>
    <td style={code}>{s.reference}</td>
    <td style={code}>{s.module}</td>
    <td style={code}>{words(s.status)}</td>
    <td style={code}>{s.port_of_loading || '—'}</td>
    <td style={code}>{s.port_of_discharge || '—'}</td>
    <td style={td}>{day(s.due_at)}</td>
    <td style={td}>{day(s.created_at)}</td>
  </tr>
)

const amount = (n: number | null) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const orderRow = (o: Order) => (
  <tr key={o.id}>
    <td style={code}>{o.order_no}</td>
    <td style={td}>{day(o.order_date)}</td>
    <td style={code}>{words(o.status)}</td>
    <td style={code} translate="no">
      {amount(o.total)} {o.currency}
    </td>
  </tr>
)

export function PartnerRecords() {
  const { records, why, again } = useRecords()
  const orders = (kind: Order['kind']) => records.orders.filter(o => o.kind === kind).map(orderRow)
  const heads = ['ORDER NO', 'DATE', 'STATUS', 'TOTAL']
  return (
    <div style={{ padding: '0 24px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <NoAnswer why={why} again={again} />
      <Block
        title="SHIPMENTS"
        heads={['SHIPMENT', 'MODULE', 'STATUS', 'FROM', 'TO', 'DUE', 'DATE']}
        rows={records.shipments.map(shipmentRow)}
      />
      <Block title="PURCHASE ORDERS" heads={heads} rows={orders('PO')} />
      <Block title="SALES ORDERS" heads={heads} rows={orders('SO')} />
    </div>
  )
}
