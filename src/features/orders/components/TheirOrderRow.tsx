'use client'
// One order that another organization on the portal made with this one: read-only, and linked to an own order.
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { STATUS, money, qtyFmt, type Order } from '../lib/ordersShared'
import { GoodsCell } from './GoodsCell'
import { LinkCompare, tagStyle, type SharedOrder } from './OrderLinks'
import { HeadRow, OrderNo } from './OrderRow'
import { num, tag, td } from './orderStyles'
import type { OrdersM } from './useOrders'
import { pressRow } from '@/shared/ui/press'

type RowProps = { m: OrdersM; o: SharedOrder }

function TheirStatus({ m: { kind }, o }: RowProps) {
  return (
    <td style={td}>
      {tag(
        (STATUS[o.status as Order['status']]?.label || o.status).toUpperCase(),
        STATUS[o.status as Order['status']]?.color || C.sec,
      )}
      {o.links.map(k => (
        <div key={k.id} style={{ marginTop: 4 }}>
          {k.status === 'rejected'
            ? tag(`${o.company.toUpperCase()} REJECTED YOUR ${kind} ${k.my_order_no}`, C.red)
            : tag(
                `LINKED · YOUR ${kind} ${k.my_order_no}${k.diffs ? ` · ${k.diffs} DIFF` : ''}`,
                k.diffs ? C.amber : C.green,
              )}
        </div>
      ))}
    </td>
  )
}

function TheirLines({ lines }: { lines: SharedOrder['lines'] }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <HeadRow names={['LINE NO', 'THEIR GOODS/SERVICE CODE', 'DESCRIPTION', 'UOM', 'QTY', 'UNIT PRICE', 'TOTAL']} />
      </thead>
      <tbody>
        {lines.map(l => (
          <tr key={l.line_no}>
            <td style={{ ...td, ...num }}>{l.line_no}</td>
            <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{l.item_code}</td>
            <td style={td}>{l.description_en}</td>
            <td style={{ ...td, fontFamily: mono }}>{l.uom}</td>
            <td style={{ ...td, ...num }}>{qtyFmt(Number(l.qty))}</td>
            <td style={{ ...td, ...num }}>{money(Number(l.unit_price))}</td>
            <td style={{ ...td, ...num, color: C.text }}>{money(Number(l.total_price))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function LinkBox({ m, o, k }: RowProps & { k: SharedOrder['links'][number] }) {
  const { supabase, kind, flash, loadLinks, editable, busy, setLinking, unlink } = m
  return (
    <div style={{ marginTop: 14, borderTop: '1px dashed var(--byk-border)', paddingTop: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
          LINKED TO YOUR {kind} {k.my_order_no}
        </span>
        {k.status === 'rejected' &&
          tag(`${o.company.toUpperCase()} SAYS NOT THIS ORDER${k.note ? ` · ${k.note.toUpperCase()}` : ''}`, C.red)}
        <span style={{ flex: 1 }} />
        {editable && k.status === 'rejected' && (
          <Btn small variant="ghost" color={C.blue} onClick={() => setLinking(o)}>
            LINK ANOTHER
          </Btn>
        )}
        {editable && (
          <Btn small variant="ghost" color={C.red} disabled={busy} onClick={() => unlink(k.id)}>
            UNLINK
          </Btn>
        )}
      </div>
      <LinkCompare
        supabase={supabase}
        linkId={k.id}
        side="linker"
        canEdit={editable}
        myKind={kind}
        flash={flash}
        onChanged={loadLinks}
      />
    </div>
  )
}

function TheirDetail({ m, o }: RowProps) {
  const { T } = m
  return (
    <tr>
      <td
        colSpan={9}
        style={{
          paddingBlock: '4px 14px',
          paddingInline: '30px 12px',
          borderBottom: '1px solid var(--byk-border)',
          background: 'rgba(45,212,191,0.03)',
        }}
      >
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, margin: '4px 0 8px' }}>
          {o.company}&apos;s {T.docLong} made with your organization. It is theirs, so it is read-only here; only the
          organizations in it can see it.
        </div>
        <TheirLines lines={o.lines} />
        {o.links.map(k => (
          <LinkBox key={k.id} m={m} o={o} k={k} />
        ))}
      </td>
    </tr>
  )
}

export function TheirOrderRow({ m, o }: RowProps) {
  const { kind, openRow, setOpenRow, setLinking, editable, T } = m
  const open = openRow === o.id
  const lk = o.links.find(k => k.status === 'linked')
  const total = o.lines.reduce((s, l) => s + Number(l.total_price || 0), 0)
  return (
    <>
      <tr
        {...pressRow(() => setOpenRow(open ? null : o.id))}
        style={{
          cursor: 'pointer',
          background: open ? 'rgba(45,212,191,0.06)' : 'rgba(45,212,191,0.025)',
        }}
      >
        <OrderNo no={o.order_no} open={open} />
        <td style={{ ...td, whiteSpace: 'nowrap' }}>{o.order_date}</td>
        <td style={td}>
          {o.company}{' '}
          <span style={{ ...tagStyle('#2DD4BF'), marginInlineStart: 6 }}>
            {T.who} · THEIR {T.doc}
          </span>
        </td>
        <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{o.company_tax}</td>
        <td style={{ ...td, fontFamily: mono }}>{o.incoterm}</td>
        <GoodsCell lines={o.lines} />
        <td style={{ ...td, ...num, color: C.text }}>
          {money(total)}
          {o.currency ? ` ${o.currency}` : ''}
        </td>
        <TheirStatus m={m} o={o} />
        <td style={{ ...td, textAlign: 'end', whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
          {editable && !lk && (
            <Btn small variant="ghost" color={C.blue} onClick={() => setLinking(o)}>
              LINK TO MY {kind}
            </Btn>
          )}
        </td>
      </tr>
      {open && <TheirDetail m={m} o={o} />}
    </>
  )
}
