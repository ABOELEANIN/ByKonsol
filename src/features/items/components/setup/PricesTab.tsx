// Item setup: PRICES tab (goods_services.price_list, goods_services.sales_price).
import type { Db } from '@/infra/supabase/types'
import {
  itemxPriceListRemove,
  itemxPriceListSave,
  itemxPriceRemove,
  itemxPriceSave,
  itemxPrices,
} from '../../data/items'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Btn, C, Drawer, Empty, Field, Input, Select, Td, Th, errMsg, exo, mono } from '@/shared/ui/kit'
import { todayIso } from '@/shared/lib/format'
import { type Any, s, lab, fmt, codeOf, opt, grid, Section, Check, Search, type P } from './shared'

// ================================================================ SALES PRICES
export function PricesTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const lists = useMemo(() => (meta.price_lists || []) as Any[], [meta.price_lists])
  const [list, setList] = useState<string>(s((lists.find(l => l.is_default) || lists[0])?.code))
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Any[]>([])
  const [editList, setEditList] = useState<Any | null>(null)
  const [editPrice, setEditPrice] = useState<Any | null>(null)
  const w = !!meta.can_write
  const flashRef = useRef(flash)
  flashRef.current = flash
  const cur = lists.find(l => l.code === list)
  const load = useCallback(async () => {
    if (!list) {
      setRows([])
      return
    }
    const { data, error } = await itemxPrices(supabase, {
      p_tenant: tenant,
      p_list: list,
      p_q: q || null,
      p_limit: 500,
    })
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    setRows((data || []) as Any[])
  }, [supabase, tenant, list, q])
  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])
  useEffect(() => {
    if (!list && lists.length) setList(lists[0].code)
  }, [lists, list])
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Section title="PRICE LISTS" right={w && <Btn onClick={() => setEditList({} as Any)}>+ NEW PRICE LIST</Btn>}>
        {lists.length === 0 ? (
          <Empty>NO PRICE LISTS YET</Empty>
        ) : (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {lists.map(l => (
              <div
                key={l.code}
                onClick={() => setList(l.code)}
                style={{
                  cursor: 'pointer',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: `1px solid ${l.code === list ? '#38BDF8' : C.border}`,
                }}
              >
                <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{l.code}</span>{' '}
                <span style={lab}>
                  {l.currency} · {fmt(l.prices)} PRICES{l.is_default ? ' · DEFAULT' : ''}
                  {l.incl_tax ? ' · INCL. TAX' : ''}
                  {!l.active ? ' · INACTIVE' : ''}
                </span>
                {w && (
                  <span
                    onClick={e => {
                      e.stopPropagation()
                      setEditList(l)
                    }}
                    style={{ ...lab, color: '#38BDF8', marginLeft: 8 }}
                  >
                    EDIT
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>
      {cur && (
        <Section
          title={`PRICES · ${cur.code}`}
          sub={cur.name}
          right={
            <>
              <Input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Search goods/service…"
                style={{ width: 240 }}
              />
              {w && (
                <Btn
                  onClick={() => setEditPrice({ list: cur.code, from: todayIso(), min_qty: '0', per_qty: '1' } as Any)}
                >
                  + ADD PRICE
                </Btn>
              )}
            </>
          }
        >
          {rows.length === 0 ? (
            <Empty>NO PRICES</Empty>
          ) : (
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  <Th>GOODS/SERVICE</Th>
                  <Th>DESCRIPTION</Th>
                  <Th>CUSTOMER</Th>
                  <Th>FROM QTY</Th>
                  <Th>PRICE</Th>
                  <Th>PER</Th>
                  <Th>FROM</Th>
                  <Th>TO</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr
                    key={r.id}
                    onClick={() => w && setEditPrice({ ...r, list: cur.code })}
                    style={{ cursor: w ? 'pointer' : 'default' }}
                  >
                    <Td style={{ fontFamily: mono, color: C.text }}>{r.item_code}</Td>
                    <Td
                      style={{
                        fontFamily: exo,
                        maxWidth: 320,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {r.item_name}
                    </Td>
                    <Td style={{ fontFamily: exo }}>{r.partner_uid ? r.partner_name : 'All customers'}</Td>
                    <Td style={{ fontFamily: mono }}>{fmt(r.min_qty)}</Td>
                    <Td style={{ fontFamily: mono, color: C.text }}>
                      {fmt(r.price)} {cur.currency}
                    </Td>
                    <Td style={{ fontFamily: mono }}>
                      {fmt(r.per_qty)} {r.uom}
                    </Td>
                    <Td style={{ fontFamily: mono }}>{r.from}</Td>
                    <Td style={{ fontFamily: mono }}>{r.to || '—'}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      )}
      {editList && (
        <PriceListDrawer
          row={editList}
          meta={meta}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setEditList(null)}
          onSaved={(code?: string) => {
            setEditList(null)
            reloadMeta()
            if (code !== undefined) setList(code)
          }}
        />
      )}
      {editPrice && (
        <PriceDrawer
          row={editPrice}
          cur={cur || ({} as Any)}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setEditPrice(null)}
          onSaved={() => {
            setEditPrice(null)
            load()
            reloadMeta()
          }}
        />
      )}
    </div>
  )
}

function PriceListDrawer({
  row,
  meta,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  meta: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: (code?: string) => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    name: s(row.name),
    name_ar: s(row.name_ar),
    currency: s(row.currency) || 'EGP',
    incl_tax: !!row.incl_tax,
    is_default: !!row.is_default,
    active: row.active !== false,
  } as Any)
  const [busy, setBusy] = useState(false)
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await itemxPriceListSave(supabase, { p_tenant: tenant, p_pl: f, p_is_new: isNew })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? 'Price list added' : 'Price list saved')
    onSaved(f.code)
  }
  async function remove() {
    setBusy(true)
    const { error } = await itemxPriceListRemove(supabase, { p_tenant: tenant, p_code: row.code })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Price list removed')
    onSaved('')
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      kicker="PRICE LISTS"
      title={isNew ? 'New price list' : row.code}
      footer={
        <>
          {!isNew && (
            <Btn variant="ghost" color="#FB7185" onClick={remove} disabled={busy}>
              REMOVE WITH ITS PRICES
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !f.name.trim() || !f.code.trim()} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {isNew && (
        <Field label="PRICE LIST CODE" required>
          <Input value={f.code} onChange={e => up({ code: codeOf(e.target.value, 30) })} placeholder="e.g. WHOLESALE" />
        </Field>
      )}
      <Field label="NAME" required>
        <Input value={f.name} onChange={e => up({ name: e.target.value })} />
      </Field>
      <Field label="NAME (ARABIC)">
        <Input value={f.name_ar} dir="rtl" onChange={e => up({ name_ar: e.target.value })} />
      </Field>
      <Field label="CURRENCY" required>
        <Select
          value={f.currency}
          style={!isNew && Number(row.prices) > 0 ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
          onChange={(v: string) => up({ currency: v })}
          options={opt((meta.currencies || []) as string[])}
        />
      </Field>
      <div style={{ display: 'grid', gap: 8 }}>
        <Check label="PRICES INCLUDE TAX" checked={!!f.incl_tax} onChange={v => up({ incl_tax: v })} />
        <Check label="DEFAULT PRICE LIST" checked={!!f.is_default} onChange={v => up({ is_default: v })} />
        <Check label="ACTIVE" checked={!!f.active} onChange={v => up({ active: v })} />
      </div>
    </Drawer>
  )
}

function PriceDrawer({
  row,
  cur,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  cur: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.id
  const [f, setF] = useState<Any>({
    id: row.id || null,
    list: row.list,
    item_code: s(row.item_code),
    item_name: s(row.item_name),
    partner_uid: s(row.partner_uid),
    partner_name: s(row.partner_name),
    min_qty: s(row.min_qty),
    price: s(row.price),
    per_qty: s(row.per_qty) || '1',
    from: s(row.from) || todayIso(),
    to: s(row.to),
  } as Any)
  const [busy, setBusy] = useState(false)
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await itemxPriceSave(supabase, { p_tenant: tenant, p_price: f })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Price saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await itemxPriceRemove(supabase, { p_tenant: tenant, p_id: row.id })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Price removed')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      kicker={`SALES PRICE · ${cur?.code || ''}`}
      title={isNew ? 'New price' : f.item_code}
      footer={
        <>
          {!isNew && (
            <Btn variant="ghost" color="#FB7185" onClick={remove} disabled={busy}>
              REMOVE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !f.item_code || f.price === ''} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <Field label="GOODS/SERVICE" required>
        {isNew ? (
          <Search
            rpc="fn_itemx_item_search"
            supabase={supabase}
            tenant={tenant}
            value={f.item_code}
            onPick={h => up({ item_code: h.code, item_name: h.name })}
            keyOf={h => h.code}
            render={h => (
              <>
                <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
              </>
            )}
          />
        ) : (
          <Input value={`${f.item_code} · ${f.item_name}`} disabled />
        )}
      </Field>
      <Field label="CUSTOMER (EMPTY = ALL CUSTOMERS)">
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ flex: 1 }}>
            <Search
              rpc="fn_itemx_partner_search"
              supabase={supabase}
              tenant={tenant}
              value={f.partner_name || f.partner_uid}
              onPick={h => up({ partner_uid: h.uid, partner_name: h.name })}
              placeholder="All customers"
              keyOf={h => h.uid}
              render={h => (
                <>
                  <span style={{ fontFamily: exo, color: C.text, fontSize: 12, flex: 1 }}>{h.name}</span>
                  <span style={lab}>{h.uid}</span>
                </>
              )}
            />
          </div>
          {f.partner_uid && (
            <Btn small variant="ghost" onClick={() => up({ partner_uid: '', partner_name: '' })}>
              CLEAR
            </Btn>
          )}
        </div>
      </Field>
      <div style={grid(3)}>
        <Field label={`PRICE (${cur?.currency || ''})`} required>
          <Input type="number" value={f.price} onChange={e => up({ price: e.target.value })} />
        </Field>
        <Field label="PER QTY">
          <Input type="number" value={f.per_qty} onChange={e => up({ per_qty: e.target.value })} />
        </Field>
        <Field label="FROM QTY">
          <Input type="number" value={f.min_qty} onChange={e => up({ min_qty: e.target.value })} />
        </Field>
        <Field label="FROM">
          <Input type="date" value={f.from} onChange={e => up({ from: e.target.value })} />
        </Field>
        <Field label="TO">
          <Input type="date" value={f.to} onChange={e => up({ to: e.target.value })} />
        </Field>
      </div>
      <div style={{ ...lab, marginTop: 8 }}>
        A CUSTOMER'S OWN PRICE BEATS THE LIST PRICE · THE HIGHEST QUANTITY BREAK REACHED WINS
      </div>
    </Drawer>
  )
}
