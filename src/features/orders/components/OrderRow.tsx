'use client'
// One order of the own list: its row, and below it the lines, the notes and the links when it is open.
import { CompanyValues } from '@/features/master-data/companyColumns'
import { PlusBox } from '@/shared/ui/Collapse'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { BILLING } from '../lib/billing'
import { totalOf } from '../lib/orderRules'
import { STATUS, money, qtyFmt, type Line, type Order } from '../lib/ordersShared'
import { GoodsCell } from './GoodsCell'
import { LinkCompare, type LinkInfo } from './OrderLinks'
import { num, tag, td, th } from './orderStyles'
import type { OrdersM } from './useOrders'
import { pressRow } from '@/shared/ui/press'

export function HeadRow({ names }: { names: string[] }) {
  return (
    <tr>
      {names.map(h => (
        <th key={h} style={th}>
          {h}
        </th>
      ))}
    </tr>
  )
}

export function OrderNo({ no, open }: { no: string; open: boolean }) {
  return (
    <td style={{ ...td, color: C.text, fontWeight: 600, whiteSpace: 'nowrap' }}>
      <span style={{ display: 'inline-flex', verticalAlign: 'middle', marginInlineEnd: 8 }}>
        <PlusBox open={open} color={C.faint} size={13} />
      </span>
      {no}
    </td>
  )
}

type RowProps = { m: OrdersM; o: Order }

function OrderStatus({ m: { lock, linksOf }, o }: RowProps) {
  return (
    <td style={td}>
      {tag(STATUS[o.status].label, STATUS[o.status].color)}
      {o.entry_source && (
        <span style={{ marginInlineStart: 6 }}>{tag(o.entry_source === 'SOURCE' ? 'SOURCE' : 'MANUAL', C.faint)}</span>
      )}
      {lock.others.has(o.id) && (
        <div style={{ marginTop: 4 }}>{tag(`EDITING NOW · ${lock.others.get(o.id)}`, C.amber)}</div>
      )}
      {linksOf(o.id).map(k => (
        <div key={k.id} style={{ marginTop: 4 }}>
          {k.status === 'rejected'
            ? tag(
                `${k.side === 'owner' ? 'YOU REJECTED' : 'REJECTED BY'} ${k.company.toUpperCase()} ${k.their_kind} ${k.their_order_no}`,
                C.red,
              )
            : tag(
                `LINKED · ${k.company.toUpperCase()} ${k.their_kind} ${k.their_order_no}${k.diffs ? ` · ${k.diffs} DIFF` : ''}`,
                k.diffs ? C.amber : C.green,
              )}
        </div>
      ))}
    </td>
  )
}

/** Opens what became of each line: a purchase order up to the bill, a sales order up to the delivery */
function QuantitiesButton({ m, o }: RowProps) {
  if (!m.editable) return null
  return (
    <span style={{ marginInlineEnd: 6 }}>
      <Btn small variant="ghost" onClick={() => m.setQuantitiesOf(o.id)}>
        QUANTITIES
      </Btn>
    </span>
  )
}

function OrderButtons({ m, o }: RowProps) {
  const { editable, entryMode, busy, lock, startEdit, cancelOrder } = m
  return (
    <td style={{ ...td, textAlign: 'end', whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
      <QuantitiesButton m={m} o={o} />
      {editable && entryMode.manual && o.status !== 'cancelled' && (
        <Btn small variant="ghost" color={C.blue} disabled={busy || lock.others.has(o.id)} onClick={() => startEdit(o)}>
          EDIT
        </Btn>
      )}
      {editable && (
        <span style={{ marginInlineStart: 6 }}>
          <Btn
            small
            variant="ghost"
            color={o.status === 'cancelled' ? C.green : C.red}
            disabled={busy || lock.others.has(o.id)}
            onClick={() => cancelOrder(o, o.status !== 'cancelled')}
          >
            {o.status === 'cancelled' ? 'REOPEN' : 'CANCEL'}
          </Btn>
        </span>
      )}
    </td>
  )
}

function Lines({ lines }: { lines: Line[] }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <HeadRow
          names={[
            'LINE NO',
            'GOODS/SERVICE CODE',
            'DESCRIPTION (ARABIC)',
            'DESCRIPTION (ENGLISH)',
            'UOM',
            'QTY',
            'HS CODE',
            'UNIT PRICE',
            'TOTAL',
            'KEY',
          ]}
        />
      </thead>
      <tbody>
        {lines.map(l => (
          <tr key={l.line_no}>
            <td style={{ ...td, ...num }}>{l.line_no}</td>
            <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{l.item_code}</td>
            <td style={{ ...td, direction: 'rtl', textAlign: 'start' }} lang="ar">
              {l.description_ar}
            </td>
            <td style={td}>{l.description_en}</td>
            <td style={{ ...td, fontFamily: mono }}>{l.uom}</td>
            <td style={{ ...td, ...num }}>{qtyFmt(Number(l.qty))}</td>
            <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{l.hs_code}</td>
            <td style={{ ...td, ...num }}>{money(Number(l.unit_price))}</td>
            <td style={{ ...td, ...num, color: C.text }}>{money(Number(l.total_price))}</td>
            <td style={{ ...td, fontFamily: mono, fontSize: 12, color: C.faint }}>{l.line_key}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function LinkBox({ m, k }: RowProps & { k: LinkInfo }) {
  const { supabase, kind, flash, loadLinks, editable, busy, rejectLink, unlink } = m
  return (
    <div style={{ marginTop: 14, borderTop: '1px dashed var(--byk-border)', paddingTop: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
          {k.side === 'owner'
            ? `${k.company.toUpperCase()} LINKED THIS TO THEIR ${k.their_kind} ${k.their_order_no}`
            : `LINKED TO ${k.company.toUpperCase()}'S ${k.their_kind} ${k.their_order_no}`}
        </span>
        {tag((k.their_status || '').toUpperCase(), C.sec)}
        {k.status === 'rejected' && tag(`REJECTED${k.note ? ` · ${k.note.toUpperCase()}` : ''}`, C.red)}
        <span style={{ flex: 1 }} />
        {k.side === 'owner' && k.status === 'linked' && editable && (
          <Btn small variant="ghost" color={C.red} disabled={busy} onClick={() => rejectLink(k)}>
            NOT THIS ORDER
          </Btn>
        )}
        {k.side === 'linker' && editable && (
          <Btn small variant="ghost" color={C.red} disabled={busy} onClick={() => unlink(k.id)}>
            UNLINK
          </Btn>
        )}
      </div>
      <LinkCompare
        supabase={supabase}
        linkId={k.id}
        side={k.side}
        canEdit={editable}
        myKind={kind}
        flash={flash}
        onChanged={loadLinks}
      />
    </div>
  )
}

/** Who approved the order and when: as typed, or the person who entered it */
function Approval({ o }: { o: Order }) {
  if (!o.approved_on) return null
  return (
    <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 8 }}>
      <span>Approved</span>: {[o.approved_on, o.approved_by, o.approval_ref].filter(Boolean).join(' · ')}
    </div>
  )
}

const Said = ({ word, value }: { word: string; value: string }) => (
  <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 8 }}>
    <span>{word}</span>: <span translate="no">{value}</span>
  </div>
)

function OrderDetail({ m, o }: RowProps) {
  const { company, headCols, linksOf } = m
  return (
    <tr>
      <td
        colSpan={company ? 9 : 10}
        style={{
          paddingBlock: '4px 14px',
          paddingInline: '30px 12px',
          borderBottom: '1px solid var(--byk-border)',
          background: 'rgba(18,154,241,0.03)',
        }}
      >
        <Lines lines={o.lines} />
        <Approval o={o} />
        {o.billing_party_id && (
          <Said
            word={BILLING[m.kind].said}
            value={[o.billing?.name ?? '—', o.billing?.country_code].filter(Boolean).join(' · ')}
          />
        )}
        {o.ready_on && <Said word="Readiness day" value={o.ready_on} />}
        {o.notes && <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 8 }}>{o.notes}</div>}
        <CompanyValues cols={headCols} values={o.extra} />
        {linksOf(o.id).map(k => (
          <LinkBox key={k.id} m={m} o={o} k={k} />
        ))}
      </td>
    </tr>
  )
}

export function OrderRow({ m, o }: RowProps) {
  const { company, openRow, setOpenRow, companyLabel } = m
  const open = openRow === o.id
  const tax = o.stakeholders?.tax_id
  const temporary = tax?.startsWith('TMP-')
  return (
    <>
      <tr
        {...pressRow(() => setOpenRow(open ? null : o.id))}
        style={{ cursor: 'pointer', background: open ? 'rgba(18,154,241,0.05)' : undefined }}
      >
        <OrderNo no={o.order_no} open={open} />
        <td style={{ ...td, whiteSpace: 'nowrap' }}>{o.order_date}</td>
        <td style={td}>{o.stakeholders?.name}</td>
        <td
          style={{
            ...td,
            fontFamily: mono,
            fontSize: 13,
            color: temporary ? C.purple : undefined,
          }}
        >
          {tax}
          {temporary && <span style={{ fontSize: 11, marginInlineStart: 6 }}>TEMP</span>}
        </td>
        {!company && <td style={td}>{companyLabel(o.tenant_id)}</td>}
        <td style={{ ...td, fontFamily: mono }}>{o.incoterm}</td>
        <GoodsCell lines={o.lines} />
        <td style={{ ...td, ...num, color: C.text }}>
          {money(totalOf(o))}
          {o.currency ? ` ${o.currency}` : ''}
        </td>
        <OrderStatus m={m} o={o} />
        <OrderButtons m={m} o={o} />
      </tr>
      {open && <OrderDetail m={m} o={o} />}
    </>
  )
}
