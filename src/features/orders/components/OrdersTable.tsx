'use client'
import { Empty } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { HeadRow, OrderRow } from './OrderRow'
import { TheirOrderRow } from './TheirOrderRow'
import type { OrdersM } from './useOrders'

/** Why the list is empty, or '' when it is not. */
function emptyText({ loading, shown, shownShared, orders, editable, L }: OrdersM) {
  if (loading) return 'LOADING…'
  if (shown.length + shownShared.length) return ''
  if (orders.length) return 'NO ORDERS MATCH THESE FILTERS'
  return editable
    ? `NO ${L.many.toUpperCase()} YET. ADD ONE, OR DOWNLOAD THE FORM, FILL IT IN AND UPLOAD IT.`
    : `NO ${L.many.toUpperCase()} YET`
}

export default function OrdersTable({ m }: { m: OrdersM }) {
  const { L, company, shown, shownShared } = m
  const empty = emptyText(m)
  return (
    <div
      style={{
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 10,
        overflow: 'hidden',
      }}
    >
      <NoAnswer why={m.why} again={m.load} />
      {empty ? (
        !m.why && <Empty>{empty}</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <HeadRow
                names={[
                  L.no.toUpperCase(),
                  'DATE',
                  'EXTERNAL ORGANIZATION',
                  'TAX ID',
                  ...(company ? [] : ['PORTAL ORGANIZATION']),
                  'INCOTERM',
                  'GOODS & SERVICES',
                  'TOTAL',
                  'STATUS',
                  '',
                ]}
              />
            </thead>
            <tbody>
              {shown.map(o => (
                <OrderRow key={o.id} m={m} o={o} />
              ))}
              {shownShared.map(o => (
                <TheirOrderRow key={o.id} m={m} o={o} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
