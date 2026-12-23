'use client'
import type { OrdersM } from './useOrders'
import { Fragment } from 'react'
import { Btn, C, Empty, exo, mono } from '@/shared/ui/kit'
import { CompanyValues } from '@/features/master-data/companyColumns'
import { PlusBox } from '@/shared/ui/Collapse'
import { LinkCompare, tagStyle } from './OrderLinks'
import { Order, STATUS, money, qtyFmt } from '../lib/ordersShared'

export default function OrdersTable({ m }: { m: OrdersM }) {
  const {
    kind,
    supabase,
    flash,
    L,
    company,
    headCols,
    orders,
    loading,
    openRow,
    setOpenRow,
    busy,
    setLinking,
    T,
    loadLinks,
    companyLabel,
    totalOf,
    shown,
    shownShared,
    linksOf,
    editable,
    lock,
    entryMode,
    startEdit,
    unlink,
    rejectLink,
    cancelOrder,
    th,
    td,
    num,
    tag,
  } = m
  return (
    <>
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <Empty>LOADING…</Empty>
        ) : shown.length + shownShared.length === 0 ? (
          <Empty>
            {orders.length
              ? 'NO ORDERS MATCH THESE FILTERS'
              : editable
                ? `NO ${L.many.toUpperCase()} YET. ADD ONE, OR DOWNLOAD THE FORM, FILL IT IN AND UPLOAD IT.`
                : `NO ${L.many.toUpperCase()} YET`}
          </Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {[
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
                  ].map(h => (
                    <th key={h} style={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map(o => {
                  const open = openRow === o.id
                  return (
                    <Fragment key={o.id}>
                      <tr
                        onClick={() => setOpenRow(open ? null : o.id)}
                        style={{ cursor: 'pointer', background: open ? 'rgba(56,189,248,0.05)' : undefined }}
                      >
                        <td style={{ ...td, color: C.text, fontWeight: 600, whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'inline-flex', verticalAlign: 'middle', marginRight: 8 }}>
                            <PlusBox open={open} color={C.faint} size={13} />
                          </span>
                          {o.order_no}
                        </td>
                        <td style={{ ...td, whiteSpace: 'nowrap' }}>{o.order_date}</td>
                        <td style={td}>{o.stakeholders?.name}</td>
                        <td
                          style={{
                            ...td,
                            fontFamily: mono,
                            fontSize: 13,
                            color: o.stakeholders?.tax_id?.startsWith('TMP-') ? C.purple : undefined,
                          }}
                        >
                          {o.stakeholders?.tax_id}
                          {o.stakeholders?.tax_id?.startsWith('TMP-') && (
                            <span style={{ fontSize: 11, marginLeft: 6 }}>TEMP</span>
                          )}
                        </td>
                        {!company && <td style={td}>{companyLabel(o.tenant_id)}</td>}
                        <td style={{ ...td, fontFamily: mono }}>{o.incoterm}</td>
                        <td style={{ ...td, ...num }}>{o.lines.length}</td>
                        <td style={{ ...td, ...num, color: C.text }}>
                          {money(totalOf(o))}
                          {o.currency ? ` ${o.currency}` : ''}
                        </td>
                        <td style={td}>
                          {tag(STATUS[o.status].label, STATUS[o.status].color)}
                          {o.entry_source && (
                            <span style={{ marginLeft: 6 }}>
                              {tag(o.entry_source === 'SOURCE' ? 'SOURCE' : 'MANUAL', C.faint)}
                            </span>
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
                        <td
                          style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}
                          onClick={e => e.stopPropagation()}
                        >
                          {editable && entryMode.manual && o.status !== 'cancelled' && (
                            <Btn
                              small
                              variant="ghost"
                              color={C.blue}
                              disabled={busy || lock.others.has(o.id)}
                              onClick={() => startEdit(o)}
                            >
                              EDIT
                            </Btn>
                          )}
                          {editable && (
                            <span style={{ marginLeft: 6 }}>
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
                      </tr>
                      {open && (
                        <tr>
                          <td
                            colSpan={company ? 9 : 10}
                            style={{
                              padding: '4px 12px 14px 30px',
                              borderBottom: '1px solid var(--byk-border)',
                              background: 'rgba(56,189,248,0.03)',
                            }}
                          >
                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                              <thead>
                                <tr>
                                  {[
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
                                  ].map(h => (
                                    <th key={h} style={th}>
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {o.lines.map(l => (
                                  <tr key={l.line_no}>
                                    <td style={{ ...td, ...num }}>{l.line_no}</td>
                                    <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{l.item_code}</td>
                                    <td style={{ ...td, direction: 'rtl', textAlign: 'right' }} lang="ar">
                                      {l.description_ar}
                                    </td>
                                    <td style={td}>{l.description_en}</td>
                                    <td style={{ ...td, fontFamily: mono }}>{l.uom}</td>
                                    <td style={{ ...td, ...num }}>{qtyFmt(Number(l.qty))}</td>
                                    <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{l.hs_code}</td>
                                    <td style={{ ...td, ...num }}>{money(Number(l.unit_price))}</td>
                                    <td style={{ ...td, ...num, color: C.text }}>{money(Number(l.total_price))}</td>
                                    <td style={{ ...td, fontFamily: mono, fontSize: 12, color: C.faint }}>
                                      {l.line_key}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {o.notes && (
                              <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 8 }}>{o.notes}</div>
                            )}
                            <CompanyValues cols={headCols} values={o.extra} />
                            {linksOf(o.id).map(k => (
                              <div
                                key={k.id}
                                style={{ marginTop: 14, borderTop: '1px dashed var(--byk-border)', paddingTop: 10 }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                  <span
                                    style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}
                                  >
                                    {k.side === 'owner'
                                      ? `${k.company.toUpperCase()} LINKED THIS TO THEIR ${k.their_kind} ${k.their_order_no}`
                                      : `LINKED TO ${k.company.toUpperCase()}'S ${k.their_kind} ${k.their_order_no}`}
                                  </span>
                                  {tag((k.their_status || '').toUpperCase(), C.sec)}
                                  {k.status === 'rejected' &&
                                    tag(`REJECTED${k.note ? ` · ${k.note.toUpperCase()}` : ''}`, C.red)}
                                  <span style={{ flex: 1 }} />
                                  {k.side === 'owner' && k.status === 'linked' && editable && (
                                    <Btn
                                      small
                                      variant="ghost"
                                      color={C.red}
                                      disabled={busy}
                                      onClick={() => rejectLink(k)}
                                    >
                                      NOT THIS ORDER
                                    </Btn>
                                  )}
                                  {k.side === 'linker' && editable && (
                                    <Btn
                                      small
                                      variant="ghost"
                                      color={C.red}
                                      disabled={busy}
                                      onClick={() => unlink(k.id)}
                                    >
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
                            ))}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
                {shownShared.map(o => {
                  const open = openRow === o.id
                  const lk = o.links.find(k => k.status === 'linked')
                  const total = o.lines.reduce((s, l) => s + Number(l.total_price || 0), 0)
                  return (
                    <Fragment key={o.id}>
                      <tr
                        onClick={() => setOpenRow(open ? null : o.id)}
                        style={{
                          cursor: 'pointer',
                          background: open ? 'rgba(45,212,191,0.06)' : 'rgba(45,212,191,0.025)',
                        }}
                      >
                        <td style={{ ...td, color: C.text, fontWeight: 600, whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'inline-flex', verticalAlign: 'middle', marginRight: 8 }}>
                            <PlusBox open={open} color={C.faint} size={13} />
                          </span>
                          {o.order_no}
                        </td>
                        <td style={{ ...td, whiteSpace: 'nowrap' }}>{o.order_date}</td>
                        <td style={td}>
                          {o.company}{' '}
                          <span style={{ ...tagStyle('#2DD4BF'), marginLeft: 6 }}>
                            {T.who} · THEIR {T.doc}
                          </span>
                        </td>
                        <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{o.company_tax}</td>
                        <td style={{ ...td, fontFamily: mono }}>{o.incoterm}</td>
                        <td style={{ ...td, ...num }}>{o.lines.length}</td>
                        <td style={{ ...td, ...num, color: C.text }}>
                          {money(total)}
                          {o.currency ? ` ${o.currency}` : ''}
                        </td>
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
                        <td
                          style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}
                          onClick={e => e.stopPropagation()}
                        >
                          {editable && !lk && (
                            <Btn small variant="ghost" color={C.blue} onClick={() => setLinking(o)}>
                              LINK TO MY {kind}
                            </Btn>
                          )}
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td
                            colSpan={9}
                            style={{
                              padding: '4px 12px 14px 30px',
                              borderBottom: '1px solid var(--byk-border)',
                              background: 'rgba(45,212,191,0.03)',
                            }}
                          >
                            <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, margin: '4px 0 8px' }}>
                              {o.company}&apos;s {T.docLong} made with your organization. It is theirs, so it is
                              read-only here; only the organizations in it can see it.
                            </div>
                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                              <thead>
                                <tr>
                                  {[
                                    'LINE NO',
                                    'THEIR GOODS/SERVICE CODE',
                                    'DESCRIPTION',
                                    'UOM',
                                    'QTY',
                                    'UNIT PRICE',
                                    'TOTAL',
                                  ].map(h => (
                                    <th key={h} style={th}>
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {o.lines.map(l => (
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
                            {o.links.map(k => (
                              <div
                                key={k.id}
                                style={{ marginTop: 14, borderTop: '1px dashed var(--byk-border)', paddingTop: 10 }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                  <span
                                    style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}
                                  >
                                    LINKED TO YOUR {kind} {k.my_order_no}
                                  </span>
                                  {k.status === 'rejected' &&
                                    tag(
                                      `${o.company.toUpperCase()} SAYS NOT THIS ORDER${k.note ? ` · ${k.note.toUpperCase()}` : ''}`,
                                      C.red,
                                    )}
                                  <span style={{ flex: 1 }} />
                                  {editable && k.status === 'rejected' && (
                                    <Btn small variant="ghost" color={C.blue} onClick={() => setLinking(o)}>
                                      LINK ANOTHER
                                    </Btn>
                                  )}
                                  {editable && (
                                    <Btn
                                      small
                                      variant="ghost"
                                      color={C.red}
                                      disabled={busy}
                                      onClick={() => unlink(k.id)}
                                    >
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
                            ))}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
