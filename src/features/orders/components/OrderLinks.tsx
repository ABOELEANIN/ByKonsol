'use client'
/**
 * Orders shared between two connected companies, and the links between them.
 *
 * On the Sales Orders page a company also sees the purchase orders its customers on the portal made with it;
 * on the Purchase Orders page, the sales orders its suppliers made with it. Those rows are read-only and tagged
 * with the other company's name. A row can be linked to one of the company's own orders: lines are matched by
 * item code (remembered pairs "their code = my code" included) and differences are flagged. The company that
 * owns the other order sees the link on its own order and can reject it.
 */
import { useCallback, useEffect, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { compareLink, linkOrder, setItemXref, suggestLinks } from '../data/links'
import { Btn, C, Drawer, exo, mono } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { useLatest } from '@/shared/lib/useLatest'
import { errorText } from '@/shared/lib/format'

export type Kind = 'PO' | 'SO'
type SharedLink = {
  id: string
  status: 'linked' | 'rejected'
  note: string | null
  my_order: string
  my_order_no: string
  diffs: number
}
export type SharedOrder = {
  id: string
  tenant_id: string
  their_kind: Kind
  order_no: string
  order_date: string
  status: string
  currency: string | null
  incoterm: string | null
  company: string
  company_tax: string
  company_country: string
  lines: {
    line_no: number
    item_code: string
    description_en: string
    description_ar: string
    uom: string
    qty: number
    hs_code: string
    unit_price: number
    total_price: number
  }[]
  links: SharedLink[]
}
export type LinkInfo = {
  id: string
  order_id: string
  side: 'linker' | 'owner'
  status: 'linked' | 'rejected'
  note: string | null
  company: string
  their_kind: Kind
  their_order: string
  their_order_no: string
  their_status: string
  diffs: number
}
type CmpRow = {
  o_line: number | null
  o_item: string | null
  o_desc: string | null
  o_uom: string | null
  o_qty: number | null
  o_price: number | null
  via_xref: boolean
  m_line: number | null
  m_item: string | null
  m_desc: string | null
  m_uom: string | null
  m_qty: number | null
  m_price: number | null
  missing_mine: boolean
  missing_theirs: boolean
  qty_diff: boolean
  price_diff: boolean
  uom_diff: boolean
}
type Cmp = {
  lines: CmpRow[]
  diffs: number
  side: 'linker' | 'owner'
  header: {
    other_currency: string | null
    my_currency: string | null
    other_incoterm: string | null
    my_incoterm: string | null
    currency_diff: boolean
    incoterm_diff: boolean
  }
}
type Suggestion = {
  id: string
  order_no: string
  order_date: string
  status: string
  partner: string | null
  lines: number
  item_hits: number
  same_partner: boolean
  ref_hit: boolean
  already: boolean
  score: number
}

const errText = (e: unknown) => errorText(e).replace(/^.*?ERROR:\s*/, '')
const num = (n: number | null | undefined, d = 4) =>
  n == null ? '' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d })
const money = (n: number | null | undefined) =>
  n == null ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function tagStyle(color: string): React.CSSProperties {
  return {
    fontFamily: mono,
    fontSize: 11,
    color,
    border: `1px solid ${color}55`,
    borderRadius: 3,
    padding: '2px 6px',
    whiteSpace: 'nowrap',
    display: 'inline-block',
  }
}

/** The other company's role and document, seen from a page of this kind. */
export function theirLabel(kind: Kind) {
  return kind === 'SO'
    ? { who: 'CUSTOMER', doc: 'PO', docLong: 'purchase order' }
    : { who: 'SUPPLIER', doc: 'SO', docLong: 'sales order' }
}

/** Where the two orders differ as a whole: the currency and the incoterm. */
function HeaderDiff({ header, side }: { header: Cmp['header']; side: 'linker' | 'owner' }) {
  if (!header.currency_diff && !header.incoterm_diff) return null
  return (
    <div style={{ fontFamily: exo, fontSize: 13, color: C.amber, marginBottom: 6 }}>
      {header.currency_diff && (
        <>
          Currency differs: theirs {side === 'linker' ? header.other_currency : header.my_currency}, yours{' '}
          {side === 'linker' ? header.my_currency : header.other_currency}.{' '}
        </>
      )}
      {header.incoterm_diff && (
        <>
          Incoterm differs: theirs {side === 'linker' ? header.other_incoterm : header.my_incoterm}, yours{' '}
          {side === 'linker' ? header.my_incoterm : header.other_incoterm}.
        </>
      )}
    </div>
  )
}

/** Line-by-line comparison of one link, with actions for each side. */
export function LinkCompare({
  supabase,
  linkId,
  side,
  canEdit,
  myKind,
  flash,
  onChanged,
}: {
  supabase: Db
  linkId: string
  side: 'linker' | 'owner'
  canEdit: boolean
  myKind: Kind
  flash: (m: string, ok?: boolean) => void
  onChanged: () => void
}) {
  const [cmp, setCmp] = useState<Cmp | null>(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await compareLink(supabase, linkId)
    setFailed(error ? errText(error) : '')
    if (!error) setCmp(data as Cmp)
  }, [linkId, supabase])
  useEffect(() => {
    load()
  }, [load])

  // From the linker's side "o" is the other company's order and "m" its own; the owner sees it the other way round
  const mine = side === 'linker' ? 'm' : 'o'
  const theirs = side === 'linker' ? 'o' : 'm'
  const get = <F extends 'line' | 'item' | 'desc' | 'uom' | 'qty' | 'price'>(r: CmpRow, who: 'o' | 'm', f: F) =>
    r[`${who}_${f}` as `o_${F}` | `m_${F}`]
  const freeMine = (cmp?.lines || []).filter(r => r.missing_theirs && r.m_item).map(r => r.m_item as string)

  async function mapItem(theirItem: string, myItem: string) {
    setBusy(true)
    const { error } = await setItemXref(supabase, {
      p_link: linkId,
      p_other_item: theirItem,
      p_my_item: myItem,
    })
    setBusy(false)
    if (error) {
      flash(errText(error), false)
      return
    }
    flash(myItem ? `Remembered: their ${theirItem} = your ${myItem}` : `Forgot the code for ${theirItem}`)
    load()
    onChanged()
  }

  const th: React.CSSProperties = {
    padding: '6px 10px',
    textAlign: 'left',
    fontFamily: mono,
    fontSize: 11,
    color: C.faint,
    letterSpacing: '0.03em',
    fontWeight: 400,
    borderBottom: '1px solid var(--byk-border)',
    whiteSpace: 'nowrap',
  }
  const td: React.CSSProperties = {
    padding: '6px 10px',
    fontFamily: exo,
    fontSize: 13,
    color: C.sec,
    borderBottom: '1px solid var(--byk-border)',
  }
  const right: React.CSSProperties = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
  const bad = (on: boolean): React.CSSProperties => (on ? { color: C.amber, fontWeight: 600 } : {})
  if (failed) return <NoAnswer why={failed} again={load} />
  if (!cmp) return <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, padding: 8 }}>COMPARING…</div>
  return (
    <div style={{ marginTop: 8 }}>
      <HeaderDiff header={cmp.header} side={side} />
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {[
                'THEIR LINE',
                'THEIR GOODS/SERVICE',
                'DESCRIPTION',
                'THEIR QTY',
                'THEIR PRICE',
                'YOUR GOODS/SERVICE',
                'YOUR QTY',
                'YOUR PRICE',
                'CHECK',
              ].map(h => (
                <th key={h} style={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cmp.lines.map((r, i) => {
              const noTheirs = side === 'linker' ? r.missing_theirs : r.missing_mine
              const noMine = side === 'linker' ? r.missing_mine : r.missing_theirs
              const flags = [
                noMine && 'NOT IN YOUR ORDER',
                noTheirs && 'NOT IN THEIR ORDER',
                r.qty_diff && 'QTY',
                r.price_diff && 'PRICE',
                r.uom_diff && 'UOM',
              ].filter(Boolean) as string[]
              return (
                <tr key={i}>
                  <td style={{ ...td, ...right }}>{get(r, theirs, 'line')}</td>
                  <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{get(r, theirs, 'item')}</td>
                  <td style={td}>{get(r, theirs, 'desc') || get(r, mine, 'desc')}</td>
                  <td style={{ ...td, ...right, ...bad(r.qty_diff) }}>
                    {num(get(r, theirs, 'qty'))} {get(r, theirs, 'uom') || ''}
                  </td>
                  <td style={{ ...td, ...right, ...bad(r.price_diff) }}>{money(get(r, theirs, 'price'))}</td>
                  <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>
                    {side === 'linker' && canEdit && r.missing_mine && r.o_item ? (
                      <select
                        aria-label={`Your goods/service for ${r.o_item}`}
                        disabled={busy || freeMine.length === 0}
                        value=""
                        onChange={e => e.target.value && mapItem(r.o_item!, e.target.value)}
                        style={{
                          background: 'var(--byk-bg)',
                          border: '1px solid var(--byk-border)',
                          color: C.text,
                          borderRadius: 5,
                          padding: '3px 6px',
                          fontFamily: exo,
                          fontSize: 13,
                        }}
                      >
                        <option value="">
                          {freeMine.length ? 'Match to your goods/service…' : 'No free goods/service to match'}
                        </option>
                        {freeMine.map(c => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <>
                        {get(r, mine, 'item')}
                        {r.via_xref && side === 'linker' && canEdit && (
                          <button
                            type="button"
                            title="Forget this pairing"
                            onClick={() => mapItem(r.o_item!, '')}
                            disabled={busy}
                            style={{
                              marginLeft: 6,
                              background: 'none',
                              border: 'none',
                              color: C.faint,
                              cursor: 'pointer',
                              fontFamily: mono,
                              fontSize: 12,
                            }}
                          >
                            UNPAIR
                          </button>
                        )}
                      </>
                    )}
                  </td>
                  <td style={{ ...td, ...right, ...bad(r.qty_diff) }}>
                    {num(get(r, mine, 'qty'))} {get(r, mine, 'uom') || ''}
                  </td>
                  <td style={{ ...td, ...right, ...bad(r.price_diff) }}>{money(get(r, mine, 'price'))}</td>
                  <td style={td}>
                    {flags.length ? (
                      flags.map(f => (
                        <span key={f} style={{ ...tagStyle(C.amber), marginRight: 4 }}>
                          {f}
                        </span>
                      ))
                    ) : (
                      <span style={tagStyle(C.green)}>MATCH</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {side === 'linker' && canEdit && freeMine.length > 0 && cmp.lines.some(r => r.missing_mine) && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginTop: 6 }}>
          Goods/service codes differ between organizations. Match a line once and the pairing is remembered for every
          future {myKind === 'SO' ? 'order from this customer' : 'order from this supplier'}.
        </div>
      )}
    </div>
  )
}

/** The own orders that look like the shared one, best first, with the reason */
function Suggested({
  sugs,
  myKind,
  pick,
  setPick,
  orderNo,
}: {
  sugs: Suggestion[] | null
  myKind: Kind
  pick: string
  setPick: (id: string) => void
  orderNo?: string
}) {
  const why = (s: Suggestion) =>
    [
      s.ref_hit && `mentions ${orderNo}`,
      s.same_partner && `same ${myKind === 'SO' ? 'customer' : 'supplier'}`,
      s.item_hits > 0 && `${s.item_hits} matching goods/service code${s.item_hits === 1 ? '' : 's'}`,
    ]
      .filter(Boolean)
      .join(' · ')
  return (
    <>
      {sugs === null ? (
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>LOOKING FOR MATCHES…</div>
      ) : sugs.length === 0 ? (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
          No {myKind === 'SO' ? 'sales' : 'purchase'} order looks like a match. Choose one below.
        </div>
      ) : (
        sugs.map(s => (
          <label
            key={s.id}
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
              padding: '8px 10px',
              border: `1px solid ${pick === s.id ? C.blue : 'var(--byk-border)'}`,
              borderRadius: 8,
              cursor: s.already ? 'default' : 'pointer',
              opacity: s.already ? 0.6 : 1,
            }}
          >
            <input
              type="radio"
              name="pick"
              checked={pick === s.id}
              disabled={s.already}
              onChange={() => setPick(s.id)}
              style={{ marginTop: 3 }}
            />
            <span style={{ flex: 1 }}>
              <span style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600 }}>
                {myKind} {s.order_no}
              </span>
              <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
                {' '}
                · {s.order_date}
                {s.partner ? ` · ${s.partner}` : ''} · {s.lines} line{s.lines === 1 ? '' : 's'}
              </span>
              <span style={{ display: 'block', fontFamily: exo, fontSize: 13, color: C.green }}>
                {s.already ? 'Already linked' : why(s)}
              </span>
            </span>
          </label>
        ))
      )}
    </>
  )
}

/** Choose which of my orders a shared order belongs to. */
export function LinkPicker({
  supabase,
  order,
  myKind,
  myOrders,
  flash,
  onClose,
  onLinked,
}: {
  supabase: Db
  order: SharedOrder | null
  myKind: Kind
  myOrders: { id: string; order_no: string; order_date: string; partner: string; status: string }[]
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onLinked: () => void
}) {
  const [sugs, setSugs] = useState<Suggestion[] | null>(null)
  const [unread, setUnread] = useState('')
  const [again, setAgain] = useState(0)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const ask = useLatest()
  useEffect(() => {
    const newest = ask() // a late answer about the order before must not choose one of my orders for this one
    setSugs(null)
    setUnread('')
    setPick('')
    if (!order) return
    suggestLinks(supabase, { p_other_kind: order.their_kind, p_other_order: order.id }).then(({ data, error }) => {
      if (!newest()) return
      if (error) {
        setUnread(errText(error))
        return
      }
      const list = (data || []) as Suggestion[]
      setSugs(list)
      const best = list.find(s => !s.already)
      if (best) setPick(chosen => chosen || best.id)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- suggests again only for another order, or when asked
  }, [order?.id, again])

  async function link() {
    if (!order || !pick) return
    setBusy(true)
    const { error } = await linkOrder(supabase, {
      p_other_kind: order.their_kind,
      p_other_order: order.id,
      p_my_order: pick,
    })
    setBusy(false)
    if (error) {
      flash(errText(error), false)
      return
    }
    const no = myOrders.find(o => o.id === pick)?.order_no || sugs?.find(s => s.id === pick)?.order_no || ''
    flash(
      `${order.company}'s ${order.their_kind} ${order.order_no} is linked to your ${myKind} ${no}. ${order.company} can see the link.`,
    )
    onLinked()
    onClose()
  }

  const others = myOrders.filter(o => o.status !== 'cancelled' && !(sugs || []).some(s => s.id === o.id))
  return (
    <Drawer
      open={!!order}
      onClose={onClose}
      width={560}
      kicker={`LINK TO MY ${myKind}`}
      title={order ? `${order.company.toUpperCase()} · ${order.their_kind} ${order.order_no}` : ''}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !pick} onClick={link}>
            {busy ? 'LINKING…' : `LINK TO MY ${myKind}`}
          </Btn>
        </>
      }
    >
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
        Each organization keeps its own order. The link only pairs them, so lines can be compared and {order?.company}{' '}
        sees which of your orders covers theirs, with its status.
      </div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginTop: 6 }}>
        SUGGESTED
      </div>
      <NoAnswer why={unread} again={() => setAgain(n => n + 1)} />
      {!unread && <Suggested sugs={sugs} myKind={myKind} pick={pick} setPick={setPick} orderNo={order?.order_no} />}
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginTop: 8 }}>
        OR CHOOSE ANY OF YOUR {myKind === 'SO' ? 'SALES' : 'PURCHASE'} ORDERS
      </div>
      <select
        aria-label={`Your ${myKind}`}
        value={others.some(o => o.id === pick) ? pick : ''}
        onChange={e => setPick(e.target.value)}
        style={{
          background: 'var(--byk-bg)',
          border: '1px solid var(--byk-border)',
          color: C.text,
          borderRadius: 6,
          padding: '7px 10px',
          fontFamily: exo,
          fontSize: 13,
        }}
      >
        <option value="">Choose…</option>
        {others.map(o => (
          <option key={o.id} value={o.id}>
            {o.order_no} · {o.order_date} · {o.partner}
          </option>
        ))}
      </select>
    </Drawer>
  )
}
