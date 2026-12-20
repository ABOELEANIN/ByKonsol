'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import {
  Badge,
  Btn,
  C,
  Drawer,
  Empty,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  Td,
  Th,
  errMsg,
  exo,
  mono,
  useToast,
} from '@/components/ui/kit'
import { todayIso } from '@/lib/format'

// Item setup (owner 17-18 Dec 2026): one item.item table + optional side tables item.item_manfacture, item.item_trade, item.item_service;
// categories (item.item_category), price lists (item.price_list, item.sales_price), stock (item.site, item.stock_move, item.stock_balance),
// tax (md.tax_code), routings (item.routing), garment variants (item.variant_scale, item.variant_axis, item.size_pack, item.recipe_line_variant_qty).

type Any = Record<string, any>
type Tab = 'details' | 'categories' | 'prices' | 'stock' | 'variants' | 'routings' | 'tax'
const s = (v: any) => (v === null || v === undefined ? '' : String(v))
const lab = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' } as const
const fmt = (v: any) => {
  const n = Number(v)
  return v !== null && v !== '' && isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 4 }) : s(v)
}
const codeOf = (v: string, max = 40) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9._/-]/g, '')
    .slice(0, max)
const BILLING = [
  'FIXED',
  'HOUR',
  'DAY',
  'WEEK',
  'MONTH',
  'PER_SHIPMENT',
  'PER_KM',
  'PER_KG',
  'PER_CBM',
  'PER_CONTAINER',
  'PER_UNIT',
  'PERCENT',
]
const BILLING_LABEL: Record<string, string> = {
  FIXED: 'Fixed price',
  HOUR: 'Per hour',
  DAY: 'Per day',
  WEEK: 'Per week',
  MONTH: 'Per month',
  PER_SHIPMENT: 'Per shipment',
  PER_KM: 'Per km',
  PER_KG: 'Per kg',
  PER_CBM: 'Per m³',
  PER_CONTAINER: 'Per container',
  PER_UNIT: 'Per unit',
  PERCENT: 'Percent of value',
}
const DUR_UNITS = ['MINUTE', 'HOUR', 'DAY', 'WEEK', 'MONTH']
const PERIODS = ['WEEK', 'MONTH', 'QUARTER', 'HALF_YEAR', 'YEAR']
const DG_CLASSES = [
  '1',
  '1.1',
  '1.2',
  '1.3',
  '1.4',
  '1.5',
  '1.6',
  '2.1',
  '2.2',
  '2.3',
  '3',
  '4.1',
  '4.2',
  '4.3',
  '5.1',
  '5.2',
  '6.1',
  '6.2',
  '7',
  '8',
  '9',
]
const MOVE_TYPES = [
  'OPENING',
  'RECEIPT',
  'ISSUE',
  'TRANSFER',
  'ADJUST',
  'PRODUCE',
  'CONSUME',
  'RETURN_IN',
  'RETURN_OUT',
  'SCRAP',
]
const MOVE_LABEL: Record<string, string> = {
  OPENING: 'Opening balance',
  RECEIPT: 'Receipt',
  ISSUE: 'Issue',
  TRANSFER: 'Transfer to another site',
  ADJUST: 'Adjustment (+ or −)',
  PRODUCE: 'Produced',
  CONSUME: 'Consumed in production',
  RETURN_IN: 'Customer return',
  RETURN_OUT: 'Return to supplier',
  SCRAP: 'Scrap',
}
const FILE_KINDS = ['PHOTO', 'DATASHEET', 'MSDS', 'CERTIFICATE', 'DRAWING', 'MANUAL', 'OTHER']
const AXIS_KINDS = ['SIZE', 'COLOUR', 'LENGTH', 'WIDTH', 'FIT', 'OTHER']
const opt = (xs: string[], lbl?: Record<string, string>) => xs.map(x => ({ value: x, label: lbl?.[x] || x }))
const inp = {
  fontFamily: mono,
  fontSize: 13,
  width: '100%',
  padding: '7px 9px',
  borderRadius: 6,
  border: `1px solid ${C.border}`,
  background: 'transparent',
  color: C.text,
  outline: 'none',
} as const
const grid = (cols: number) =>
  ({ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 12 }) as const

function Section({ title, sub, right, children }: { title: string; sub?: string; right?: any; children: any }) {
  return (
    <Panel>
      <div
        style={{
          padding: '10px 16px',
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <span style={{ fontFamily: mono, fontSize: 12, color: C.text, letterSpacing: '0.05em' }}>{title}</span>
        {sub && <span style={lab}>{sub}</span>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>{right}</span>
      </div>
      <div style={{ padding: 16 }}>{children}</div>
    </Panel>
  )
}

function Check({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label
      style={{ ...lab, display: 'inline-flex', gap: 6, alignItems: 'center', cursor: disabled ? 'default' : 'pointer' }}
    >
      <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function Search({
  rpc,
  supabase,
  tenant,
  value,
  onPick,
  disabled,
  placeholder,
  render,
  keyOf,
}: {
  rpc: string
  supabase: any
  tenant: string | null
  value: string
  onPick: (h: Any) => void
  disabled?: boolean
  placeholder?: string
  render: (h: Any) => any
  keyOf: (h: Any) => string
}) {
  const [q, setQ] = useState(value)
  const [hits, setHits] = useState<Any[]>([])
  const [show, setShow] = useState(false)
  useEffect(() => {
    setQ(value)
  }, [value])
  useEffect(() => {
    if (!show) {
      setHits([])
      return
    }
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc(rpc, { p_tenant: tenant, p_q: q.trim() || null, p_limit: 15 })
      setHits((data || []) as Any[])
    }, 250)
    return () => clearTimeout(t)
  }, [q, show, supabase, tenant, rpc])
  return (
    <div style={{ position: 'relative' }}>
      <input
        value={q}
        disabled={disabled}
        onChange={e => {
          setQ(e.target.value)
          setShow(true)
        }}
        onFocus={() => setShow(true)}
        onBlur={() => setTimeout(() => setShow(false), 200)}
        placeholder={placeholder || 'Code or words…'}
        style={inp}
      />
      {show && hits.length > 0 && (
        <div
          style={{
            position: 'absolute',
            zIndex: 40,
            top: '100%',
            left: 0,
            minWidth: 380,
            maxHeight: 280,
            overflow: 'auto',
            background: C.surface,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          }}
        >
          {hits.map(h => (
            <div
              key={keyOf(h)}
              onMouseDown={() => {
                onPick(h)
                setShow(false)
              }}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                borderBottom: `1px solid ${C.border}`,
                display: 'flex',
                gap: 8,
                alignItems: 'center',
              }}
            >
              {render(h)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ItemSetupClient({
  isPlatformAdmin,
  initialCompany,
  initialItem,
  initialTab,
}: {
  isPlatformAdmin: boolean
  initialCompany?: string
  initialItem?: string
  initialTab?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const flashRef = useRef(flash)
  flashRef.current = flash
  const [company, setCompany] = useState<string>(initialCompany || '')
  const [meta, setMeta] = useState<Any | null>(null)
  const [tab, setTab] = useState<Tab>(
    ((['details', 'categories', 'prices', 'stock', 'variants', 'routings', 'tax'] as Tab[]).includes(initialTab as Tab)
      ? initialTab
      : 'details') as Tab,
  )
  const tenant = company || null

  const loadMeta = useCallback(async () => {
    const { data, error } = await supabase.rpc('fn_itemx_meta', { p_tenant: tenant })
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    setMeta(data as Any)
  }, [supabase, tenant])
  useEffect(() => {
    loadMeta()
  }, [loadMeta])

  const tabBtn = (k: Tab, label: string) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      style={{
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.04em',
        padding: '8px 14px',
        cursor: 'pointer',
        background: 'transparent',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? '#38BDF8' : 'transparent'}`,
        color: tab === k ? C.text : C.faint,
      }}
    >
      {label}
    </button>
  )
  const noCompany = !meta?.company_uid
  const p = { meta: meta as Any, supabase, tenant, flash, reloadMeta: loadMeta }

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {toast}
      <PageHeader
        kicker={s(meta?.company_name).toUpperCase()}
        title="ITEM SETUP"
        sub="PRICES · TAX · STOCK · CATEGORIES · TRADING, MANUFACTURING AND SERVICE DETAILS · VARIANTS"
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {isPlatformAdmin && (
              <Select
                value={company}
                onChange={(v: string) => setCompany(v)}
                style={{ width: 240 }}
                placeholder="Pick a company"
                options={((meta?.companies || []) as Any[]).map(c => ({
                  value: c.tenant_id,
                  label: `${c.name} (${c.items})`,
                }))}
              />
            )}
            <Link
              href="/admin/items"
              style={{ fontFamily: mono, fontSize: 12, color: C.sec, textDecoration: 'none', letterSpacing: '0.03em' }}
            >
              ← ITEMS
            </Link>
            <Link
              href="/admin/items/recipes"
              style={{
                fontFamily: mono,
                fontSize: 12,
                color: '#22C55E',
                textDecoration: 'none',
                letterSpacing: '0.03em',
              }}
            >
              RECIPES (BOM) →
            </Link>
          </div>
        }
      />
      <div
        style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${C.border}`, marginBottom: 14, flexWrap: 'wrap' }}
      >
        {tabBtn('details', 'ITEM DETAILS')}
        {tabBtn('categories', 'CATEGORIES')}
        {tabBtn('prices', 'SALES PRICES')}
        {tabBtn('stock', 'STOCK')}
        {tabBtn('variants', 'SIZES & COLOURS')}
        {tabBtn('routings', 'ROUTINGS')}
        {tabBtn('tax', 'TAX & ACCOUNTS')}
      </div>
      {!meta ? (
        <Panel>
          <Empty>LOADING…</Empty>
        </Panel>
      ) : noCompany ? (
        <Panel>
          <Empty>PICK A COMPANY</Empty>
        </Panel>
      ) : (
        <>
          {tab === 'details' && <DetailsTab {...p} initialItem={initialItem} />}
          {tab === 'categories' && <CategoriesTab {...p} />}
          {tab === 'prices' && <PricesTab {...p} />}
          {tab === 'stock' && <StockTab {...p} />}
          {tab === 'variants' && <VariantsTab {...p} />}
          {tab === 'routings' && <RoutingsTab {...p} />}
          {tab === 'tax' && <TaxTab {...p} />}
        </>
      )}
    </div>
  )
}

type P = {
  meta: Any
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  reloadMeta: () => void
}

// ================================================================ ITEM DETAILS
function DetailsTab({ meta, supabase, tenant, flash, initialItem }: P & { initialItem?: string }) {
  const [code, setCode] = useState(s(initialItem).toUpperCase())
  const [d, setD] = useState<Any | null>(null)
  const [it, setIt] = useState<Any>({})
  const [mf, setMf] = useState<Any | null>(null)
  const [tr, setTr] = useState<Any | null>(null)
  const [sv, setSv] = useState<Any | null>(null)
  const [cust, setCust] = useState<Any[]>([])
  const [subs, setSubs] = useState<Any[]>([])
  const [packs, setPacks] = useState<Any[]>([])
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  const flashRef = useRef(flash)
  flashRef.current = flash

  const apply = (x: Any) => {
    setD(x)
    const i = x.item || {}
    setIt({
      is_service: !!i.is_service,
      category_code: s(i.category_code),
      brand: s(i.brand),
      manufacturer_partner_uid: s(i.manufacturer_partner_uid),
      manufacturer_name: s(x.manufacturer_name),
      manufacturer_part_no: s(i.manufacturer_part_no),
      tax_code: s(i.tax_code),
      purchase_tax_code: s(i.purchase_tax_code),
      einvoice_code: s(i.einvoice_code),
      einvoice_code_type: s(i.einvoice_code_type),
      is_hazardous: !!i.is_hazardous,
      un_number: s(i.un_number),
      dg_class: s(i.dg_class),
      packing_group: s(i.packing_group),
      length_m: s(i.length_m),
      width_m: s(i.width_m),
      height_m: s(i.height_m),
      stackable: i.stackable !== false,
      max_stack: s(i.max_stack),
      default_origin_country: s(i.default_origin_country),
      export_control_class: s(i.export_control_class),
      is_dual_use: !!i.is_dual_use,
      export_licence_required: !!i.export_licence_required,
    })
    const sx = (o: Any | null) =>
      o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'boolean' ? v : s(v)])) : null
    setMf(sx(x.manfacture))
    setTr(sx(x.trade))
    setSv(sx(x.service))
    setCust(
      ((x.customers || []) as Any[]).map(c => ({
        partner_uid: c.partner_uid,
        name: s(c.name),
        code: s(c.code),
        description: s(c.description),
      })),
    )
    setSubs(
      ((x.substitutes || []) as Any[]).map(c => ({
        code: c.code,
        name: s(c.name),
        priority: s(c.priority),
        ratio: s(c.ratio),
        from: s(c.from),
        to: s(c.to),
        note: s(c.note),
      })),
    )
    setPacks(
      ((x.packs || []) as Any[]).map(k => ({
        pack_code: s(k.pack_code),
        qty_in_base: s(k.qty_in_base),
        is_purchase: !!k.is_purchase,
        barcode: s(k.barcode),
        length_m: s(k.length_m),
        width_m: s(k.width_m),
        height_m: s(k.height_m),
        gross_weight_kg: s(k.gross_weight_kg),
        stackable: k.stackable !== false,
        max_stack: s(k.max_stack),
      })),
    )
  }
  const load = useCallback(
    async (c: string) => {
      if (!c) {
        setD(null)
        return
      }
      const { data, error } = await supabase.rpc('fn_itemx_get', { p_tenant: tenant, p_item: c })
      if (error) {
        flashRef.current(errMsg(error), false)
        setD(null)
        return
      }
      apply(data as Any)
    },
    [supabase, tenant],
  )
  useEffect(() => {
    load(code)
  }, [code, load])

  const up = (x: Any) => setIt(v => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { manufacturer_name, ...item } = it
    const { data, error } = await supabase.rpc('fn_itemx_save', {
      p_tenant: tenant,
      p_item: code,
      p_data: {
        item,
        manfacture: mf,
        trade: tr,
        service: sv,
        customers: cust
          .filter(c => c.partner_uid)
          .map(c => ({ partner_uid: c.partner_uid, code: c.code, description: c.description })),
        substitutes: subs
          .filter(c => c.code)
          .map(c => ({ code: c.code, priority: c.priority, ratio: c.ratio, from: c.from, to: c.to, note: c.note })),
        packs: packs.filter(k => k.pack_code && k.qty_in_base),
      },
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    apply(data as Any)
    flash('Item details saved')
  }

  const i = d?.item || {}
  const kind = s(d?.type_kind)
  const taxOpts = [
    { value: '', label: '—' },
    ...((meta.tax_codes || []) as Any[])
      .filter(t => t.active)
      .map(t => ({ value: t.tax_code, label: `${t.tax_code} · ${t.name_en}` })),
  ]
  const catOpts = [
    { value: '', label: '—' },
    ...((meta.categories || []) as Any[])
      .filter(c => c.active)
      .map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ]
  const plOpts = [
    { value: '', label: '—' },
    ...((meta.price_lists || []) as Any[]).map(c => ({ value: c.code, label: `${c.code} · ${c.currency}` })),
  ]
  const ctyOpts = [
    { value: '', label: '—' },
    ...((meta.countries || []) as Any[]).map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ]
  const svcOpts = [
    { value: '', label: '—' },
    ...((meta.services || []) as Any[]).map(c => ({
      value: `${c.tenant_id}|${c.row_key}`,
      label: `${c.code} · ${c.name}${c.unit ? ' · ' + c.unit : ''}`,
    })),
  ]
  const upPack = (n: number, x: Any) => setPacks(v => v.map((k, j) => (j === n ? { ...k, ...x } : k)))
  const rtOpts = [
    { value: '', label: '—' },
    ...((meta.routings || []) as Any[]).map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
  ]
  const num = (label: string, o: Any | null, set: (f: (v: Any) => Any) => void, k: string, dis?: boolean) => (
    <Field label={label}>
      <Input
        type="number"
        value={s(o?.[k])}
        disabled={!w || dis || !o}
        onChange={(e: any) => set((v: Any) => ({ ...v, [k]: e.target.value }))}
      />
    </Field>
  )

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Panel>
        <div style={{ padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={lab}>ITEM</span>
          <div style={{ width: 420 }}>
            <Search
              rpc="fn_itemx_item_search"
              supabase={supabase}
              tenant={tenant}
              value={code}
              onPick={h => setCode(h.code)}
              placeholder="Search item code or name…"
              keyOf={h => h.code}
              render={h => (
                <>
                  <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                  <span
                    style={{
                      fontFamily: exo,
                      color: C.sec,
                      fontSize: 12,
                      flex: 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {h.name}
                  </span>
                  <Badge color={C.muted}>{h.type}</Badge>
                  {h.is_template && <Badge color="#FB923C">STYLE</Badge>}
                </>
              )}
            />
          </div>
          {d && (
            <>
              <span style={{ fontFamily: exo, color: C.text }}>{i.description}</span>
              <Badge color={C.muted}>{i.type_code}</Badge>
              <Badge color={i.status === 'ACTIVE' ? '#22C55E' : '#94A3B8'}>{i.status}</Badge>
              {i.parent_code && (
                <span style={lab}>
                  VARIANT OF <span style={{ color: C.text }}>{i.parent_code}</span>
                </span>
              )}
              <span style={{ ...lab, marginLeft: 'auto' }}>
                LAST CHANGED{' '}
                <span style={{ color: C.text }}>{i.updated_at ? new Date(i.updated_at).toLocaleString() : '—'}</span>
                {i.updated_by && (
                  <>
                    {' '}
                    · BY <span style={{ color: C.text }}>{i.updated_by}</span>
                  </>
                )}
              </span>
              {w && (
                <Btn disabled={busy} onClick={save}>
                  {busy ? 'SAVING…' : 'SAVE'}
                </Btn>
              )}
            </>
          )}
        </div>
      </Panel>
      {!d ? (
        <Panel>
          <Empty>PICK AN ITEM</Empty>
        </Panel>
      ) : (
        <>
          <Section title="CLASSIFICATION" sub="ONE ITEM TABLE FOR GOODS AND SERVICES">
            <div style={grid(4)}>
              <Field label="CATEGORY">
                <Select
                  value={it.category_code}
                  style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                  onChange={(v: string) => up({ category_code: v })}
                  options={catOpts}
                />
              </Field>
              <Field label="BRAND">
                <Input value={it.brand} disabled={!w} onChange={(e: any) => up({ brand: e.target.value })} />
              </Field>
              <Field label="MANUFACTURER">
                <Search
                  rpc="fn_itemx_partner_search"
                  supabase={supabase}
                  tenant={tenant}
                  value={it.manufacturer_name || it.manufacturer_partner_uid}
                  disabled={!w}
                  onPick={h => up({ manufacturer_partner_uid: h.uid, manufacturer_name: h.name })}
                  placeholder="Search partner…"
                  keyOf={h => h.uid}
                  render={h => (
                    <>
                      <span style={{ fontFamily: exo, color: C.text, fontSize: 12, flex: 1 }}>{h.name}</span>
                      <span style={{ ...lab }}>{h.uid}</span>
                    </>
                  )}
                />
              </Field>
              <Field label="MANUFACTURER PART NO.">
                <Input
                  value={it.manufacturer_part_no}
                  disabled={!w}
                  onChange={(e: any) => up({ manufacturer_part_no: e.target.value })}
                />
              </Field>
            </div>
            <div style={{ display: 'flex', gap: 18, marginTop: 10, flexWrap: 'wrap' }}>
              <Check
                label="THIS IS A SERVICE (NO STOCK)"
                checked={!!it.is_service}
                disabled={!w || i.lot_tracked || i.serial_tracked}
                onChange={v => up({ is_service: v })}
              />
              <span style={lab}>
                BUY <span style={{ color: C.text }}>{i.is_purchasable ? 'Yes' : 'No'}</span> · SELL{' '}
                <span style={{ color: C.text }}>{i.is_sellable ? 'Yes' : 'No'}</span> · MAKE{' '}
                <span style={{ color: C.text }}>{i.is_manufacturable ? 'Yes' : 'No'}</span> · KIND{' '}
                <span style={{ color: C.text }}>{kind || '—'}</span>
              </span>
            </div>
          </Section>

          <Section title="TAX & E-INVOICE">
            <div style={grid(4)}>
              <Field label="SALES TAX">
                <Select
                  value={it.tax_code}
                  style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                  onChange={(v: string) => up({ tax_code: v })}
                  options={taxOpts}
                />
              </Field>
              <Field label="PURCHASE TAX">
                <Select
                  value={it.purchase_tax_code}
                  style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                  onChange={(v: string) => up({ purchase_tax_code: v })}
                  options={taxOpts}
                />
              </Field>
              <Field label="E-INVOICE CODE TYPE">
                <Select
                  value={it.einvoice_code_type}
                  style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                  onChange={(v: string) => up({ einvoice_code_type: v, einvoice_code: v ? it.einvoice_code : '' })}
                  options={[
                    { value: '', label: '—' },
                    { value: 'EGS', label: 'EGS (internal code)' },
                    { value: 'GS1', label: 'GS1 (GTIN)' },
                  ]}
                />
              </Field>
              <Field label="E-INVOICE ITEM CODE">
                <Input
                  value={it.einvoice_code}
                  disabled={!w || !it.einvoice_code_type}
                  onChange={(e: any) => up({ einvoice_code: e.target.value.toUpperCase() })}
                />
              </Field>
            </div>
          </Section>

          {!it.is_service && (
            <Section title="DANGEROUS GOODS & DIMENSIONS">
              <div style={{ marginBottom: 10 }}>
                <Check
                  label="DANGEROUS GOODS"
                  checked={!!it.is_hazardous}
                  disabled={!w}
                  onChange={v =>
                    up(
                      v
                        ? { is_hazardous: true }
                        : { is_hazardous: false, un_number: '', dg_class: '', packing_group: '' },
                    )
                  }
                />
              </div>
              <div style={grid(4)}>
                <Field label="UN NUMBER">
                  <Input
                    value={it.un_number}
                    disabled={!w || !it.is_hazardous}
                    placeholder="e.g. 1993"
                    onChange={(e: any) => up({ un_number: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) })}
                  />
                </Field>
                <Field label="DG CLASS">
                  <Select
                    value={it.dg_class}
                    style={!w || !it.is_hazardous ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => up({ dg_class: v })}
                    options={[{ value: '', label: '—' }, ...opt(DG_CLASSES)]}
                  />
                </Field>
                <Field label="PACKING GROUP">
                  <Select
                    value={it.packing_group}
                    style={!w || !it.is_hazardous ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => up({ packing_group: v })}
                    options={[{ value: '', label: '—' }, ...opt(['I', 'II', 'III'])]}
                  />
                </Field>
                <div />
                <Field label="LENGTH (M)">
                  <Input
                    type="number"
                    value={it.length_m}
                    disabled={!w}
                    onChange={(e: any) => up({ length_m: e.target.value })}
                  />
                </Field>
                <Field label="WIDTH (M)">
                  <Input
                    type="number"
                    value={it.width_m}
                    disabled={!w || i.status !== 'DRAFT'}
                    onChange={(e: any) => up({ width_m: e.target.value })}
                  />
                </Field>
                <Field label="HEIGHT (M)">
                  <Input
                    type="number"
                    value={it.height_m}
                    disabled={!w}
                    onChange={(e: any) => up({ height_m: e.target.value })}
                  />
                </Field>
                <Field label="MAX STACK">
                  <Input
                    type="number"
                    value={it.max_stack}
                    disabled={!w || !it.stackable}
                    onChange={(e: any) => up({ max_stack: e.target.value })}
                  />
                </Field>
              </div>
              <div style={{ marginTop: 6 }}>
                <Check
                  label="STACKABLE"
                  checked={!!it.stackable}
                  disabled={!w}
                  onChange={v => up(v ? { stackable: true } : { stackable: false, max_stack: '' })}
                />
              </div>
            </Section>
          )}

          {!it.is_service && (
            <Section title="ORIGIN & EXPORT CONTROL" sub="DEFAULT FOR NEW LOTS · EACH LOT KEEPS ITS OWN ORIGIN">
              <div style={grid(4)}>
                <Field label="DEFAULT COUNTRY OF ORIGIN">
                  <Select
                    value={it.default_origin_country}
                    style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => up({ default_origin_country: v })}
                    options={ctyOpts}
                  />
                </Field>
                <Field label="EXPORT CONTROL CLASS (ECCN)">
                  <Input
                    value={it.export_control_class}
                    disabled={!w}
                    placeholder="e.g. EAR99, 5A002"
                    onChange={(e: any) => up({ export_control_class: e.target.value.toUpperCase() })}
                  />
                </Field>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Check
                    label="DUAL-USE ITEM"
                    checked={!!it.is_dual_use}
                    disabled={!w}
                    onChange={v => up({ is_dual_use: v })}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Check
                    label="EXPORT LICENCE REQUIRED"
                    checked={!!it.export_licence_required}
                    disabled={!w}
                    onChange={v => up({ export_licence_required: v })}
                  />
                </div>
              </div>
            </Section>
          )}

          {!it.is_service && (
            <Section
              title="PACKS & CARTONS"
              sub="ITEM.ITEM_PACK · BARCODE AND SIZE OF EACH PACK"
              right={
                w && (
                  <Btn
                    small
                    onClick={() =>
                      setPacks(c => [
                        ...c,
                        {
                          pack_code: '',
                          qty_in_base: '',
                          is_purchase: false,
                          barcode: '',
                          length_m: '',
                          width_m: '',
                          height_m: '',
                          gross_weight_kg: '',
                          stackable: true,
                          max_stack: '',
                        },
                      ])
                    }
                  >
                    + ADD
                  </Btn>
                )
              }
            >
              {packs.length === 0 ? (
                <div style={lab}>NONE</div>
              ) : (
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      <Th>PACK</Th>
                      <Th>{`QTY IN ${i.base_uom || 'BASE UNIT'}`}</Th>
                      <Th>BARCODE (GTIN)</Th>
                      <Th>LENGTH (M)</Th>
                      <Th>WIDTH (M)</Th>
                      <Th>HEIGHT (M)</Th>
                      <Th>GROSS KG</Th>
                      <Th>PURCHASE PACK</Th>
                      <Th>STACKABLE</Th>
                      <Th>MAX STACK</Th>
                      <Th></Th>
                    </tr>
                  </thead>
                  <tbody>
                    {packs.map((k, n) => (
                      <tr key={n}>
                        <Td>
                          <Input
                            value={k.pack_code}
                            disabled={!w}
                            placeholder="CTN"
                            style={{ width: 90 }}
                            onChange={(e: any) =>
                              upPack(n, {
                                pack_code: e.target.value
                                  .toUpperCase()
                                  .replace(/[^A-Z0-9_-]/g, '')
                                  .slice(0, 20),
                              })
                            }
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.qty_in_base}
                            disabled={!w}
                            style={{ width: 90 }}
                            onChange={(e: any) => upPack(n, { qty_in_base: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Input
                            value={k.barcode}
                            disabled={!w}
                            style={{ width: 150 }}
                            onChange={(e: any) => upPack(n, { barcode: e.target.value.replace(/\s/g, '') })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.length_m}
                            disabled={!w}
                            style={{ width: 80 }}
                            onChange={(e: any) => upPack(n, { length_m: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.width_m}
                            disabled={!w}
                            style={{ width: 80 }}
                            onChange={(e: any) => upPack(n, { width_m: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.height_m}
                            disabled={!w}
                            style={{ width: 80 }}
                            onChange={(e: any) => upPack(n, { height_m: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.gross_weight_kg}
                            disabled={!w}
                            style={{ width: 80 }}
                            onChange={(e: any) => upPack(n, { gross_weight_kg: e.target.value })}
                          />
                        </Td>
                        <Td>
                          <Check
                            label=""
                            checked={!!k.is_purchase}
                            disabled={!w}
                            onChange={v => upPack(n, { is_purchase: v })}
                          />
                        </Td>
                        <Td>
                          <Check
                            label=""
                            checked={!!k.stackable}
                            disabled={!w}
                            onChange={v => upPack(n, v ? { stackable: true } : { stackable: false, max_stack: '' })}
                          />
                        </Td>
                        <Td>
                          <Input
                            type="number"
                            value={k.max_stack}
                            disabled={!w || !k.stackable}
                            style={{ width: 70 }}
                            onChange={(e: any) => upPack(n, { max_stack: e.target.value })}
                          />
                        </Td>
                        <Td>
                          {w && (
                            <Btn
                              small
                              variant="ghost"
                              color="#FB7185"
                              onClick={() => setPacks(v => v.filter((_, j) => j !== n))}
                            >
                              REMOVE
                            </Btn>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
          )}

          {!it.is_service && (
            <Section
              title="MANUFACTURING"
              sub="ITEM.ITEM_MANFACTURE"
              right={<Check label="USE" checked={!!mf} disabled={!w} onChange={v => setMf(v ? {} : null)} />}
            >
              {!mf ? (
                <div style={lab}>NOT USED FOR THIS ITEM</div>
              ) : (
                <div style={grid(3)}>
                  {num('SHELF LIFE (DAYS)', mf, setMf as any, 'shelf_life_days')}
                  {num('MIN. LIFE LEFT AT DISPATCH (DAYS)', mf, setMf as any, 'min_remaining_life_days')}
                  <Field label="ROUTING">
                    <Select
                      value={s(mf.routing_code)}
                      style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                      onChange={(v: string) => setMf(x => ({ ...x, routing_code: v }))}
                      options={rtOpts}
                    />
                  </Field>
                  {num('PRODUCTION LEAD TIME (DAYS)', mf, setMf as any, 'production_lead_days')}
                  {num('MIN. BATCH QTY', mf, setMf as any, 'min_batch_qty')}
                  {num('BATCH MULTIPLE', mf, setMf as any, 'batch_multiple')}
                </div>
              )}
            </Section>
          )}

          {!it.is_service && (
            <Section
              title="TRADING & STOCK LEVELS"
              sub="ITEM.ITEM_TRADE"
              right={<Check label="USE" checked={!!tr} disabled={!w} onChange={v => setTr(v ? {} : null)} />}
            >
              {!tr ? (
                <div style={lab}>NOT USED FOR THIS ITEM</div>
              ) : (
                <div style={grid(4)}>
                  {num('REORDER POINT', tr, setTr as any, 'reorder_point')}
                  {num('REORDER QTY', tr, setTr as any, 'reorder_qty')}
                  {num('MIN QTY', tr, setTr as any, 'min_qty')}
                  {num('MAX QTY', tr, setTr as any, 'max_qty')}
                  {num('SAFETY STOCK', tr, setTr as any, 'safety_stock')}
                  {num('LEAD TIME (DAYS)', tr, setTr as any, 'lead_time_days')}
                  <Field label="DEFAULT BIN">
                    <Input
                      value={s(tr.default_bin)}
                      disabled={!w}
                      onChange={(e: any) => setTr(x => ({ ...x, default_bin: e.target.value }))}
                    />
                  </Field>
                  <Field label="DEFAULT PRICE LIST">
                    <Select
                      value={s(tr.default_price_list)}
                      style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                      onChange={(v: string) => setTr(x => ({ ...x, default_price_list: v }))}
                      options={plOpts}
                    />
                  </Field>
                </div>
              )}
            </Section>
          )}

          <Section
            title="SERVICE"
            sub="ITEM.ITEM_SERVICE"
            right={
              <Check
                label="USE"
                checked={!!sv}
                disabled={!w}
                onChange={v => setSv(v ? { billing_basis: 'FIXED', is_subscription: false } : null)}
              />
            }
          >
            {!sv ? (
              <div style={lab}>NOT USED FOR THIS ITEM</div>
            ) : (
              <div style={grid(4)}>
                <Field label="SERVICE CODE (MASTER DATA)">
                  <Select
                    value={sv.svc_row_key ? `${s(sv.svc_tenant_id)}|${s(sv.svc_row_key)}` : ''}
                    style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => {
                      const [t, r] = v ? v.split('|') : ['', '']
                      setSv(x => ({ ...x, svc_tenant_id: t, svc_row_key: r }))
                    }}
                    options={svcOpts}
                  />
                </Field>
                <Field label="BILLING BASIS">
                  <Select
                    value={s(sv.billing_basis) || 'FIXED'}
                    style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => setSv(x => ({ ...x, billing_basis: v }))}
                    options={opt(BILLING, BILLING_LABEL)}
                  />
                </Field>
                <Field label="DEFAULT DURATION">
                  <Input
                    type="number"
                    value={s(sv.default_duration)}
                    disabled={!w}
                    onChange={(e: any) =>
                      setSv(x => ({
                        ...x,
                        default_duration: e.target.value,
                        duration_unit: e.target.value ? x?.duration_unit || 'HOUR' : '',
                      }))
                    }
                  />
                </Field>
                <Field label="DURATION UNIT">
                  <Select
                    value={s(sv.duration_unit)}
                    style={!w || !sv.default_duration ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => setSv(x => ({ ...x, duration_unit: v }))}
                    options={[{ value: '', label: '—' }, ...opt(DUR_UNITS)]}
                  />
                </Field>
                <Field label="BILLING PERIOD">
                  <Select
                    value={s(sv.billing_period)}
                    style={!w || !sv.is_subscription ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                    onChange={(v: string) => setSv(x => ({ ...x, billing_period: v }))}
                    options={[{ value: '', label: '—' }, ...opt(PERIODS)]}
                  />
                </Field>
                <Field label="REVENUE ACCOUNT">
                  <Input
                    value={s(sv.revenue_account)}
                    disabled={!w}
                    onChange={(e: any) => setSv(x => ({ ...x, revenue_account: e.target.value }))}
                  />
                </Field>
                <Field label="EXPENSE ACCOUNT">
                  <Input
                    value={s(sv.expense_account)}
                    disabled={!w}
                    onChange={(e: any) => setSv(x => ({ ...x, expense_account: e.target.value }))}
                  />
                </Field>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <Check
                    label="SUBSCRIPTION (BILLED EVERY PERIOD)"
                    checked={!!sv.is_subscription}
                    disabled={!w}
                    onChange={v =>
                      setSv(x => ({ ...x, is_subscription: v, billing_period: v ? x?.billing_period || 'MONTH' : '' }))
                    }
                  />
                </div>
              </div>
            )}
          </Section>

          <Section
            title="CUSTOMER ITEM CODES"
            sub="ITEM.ITEM_CUSTOMER"
            right={
              w && (
                <Btn
                  small
                  onClick={() => setCust(c => [...c, { partner_uid: '', name: '', code: '', description: '' }])}
                >
                  + ADD
                </Btn>
              )
            }
          >
            {cust.length === 0 ? (
              <div style={lab}>NONE</div>
            ) : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    <Th>CUSTOMER</Th>
                    <Th>THEIR ITEM CODE</Th>
                    <Th>THEIR DESCRIPTION</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {cust.map((c, k) => (
                    <tr key={k}>
                      <Td style={{ width: 320 }}>
                        <Search
                          rpc="fn_itemx_partner_search"
                          supabase={supabase}
                          tenant={tenant}
                          value={c.name || c.partner_uid}
                          disabled={!w}
                          onPick={h =>
                            setCust(xs => xs.map((x, j) => (j === k ? { ...x, partner_uid: h.uid, name: h.name } : x)))
                          }
                          placeholder="Search customer…"
                          keyOf={h => h.uid}
                          render={h => (
                            <>
                              <span style={{ fontFamily: exo, color: C.text, fontSize: 12, flex: 1 }}>{h.name}</span>
                              <span style={lab}>{h.uid}</span>
                            </>
                          )}
                        />
                      </Td>
                      <Td>
                        <Input
                          value={c.code}
                          disabled={!w}
                          onChange={(e: any) =>
                            setCust(xs => xs.map((x, j) => (j === k ? { ...x, code: e.target.value } : x)))
                          }
                        />
                      </Td>
                      <Td>
                        <Input
                          value={c.description}
                          disabled={!w}
                          onChange={(e: any) =>
                            setCust(xs => xs.map((x, j) => (j === k ? { ...x, description: e.target.value } : x)))
                          }
                        />
                      </Td>
                      <Td>
                        {w && (
                          <Btn
                            small
                            variant="ghost"
                            color="#FB7185"
                            onClick={() => setCust(xs => xs.filter((_, j) => j !== k))}
                          >
                            REMOVE
                          </Btn>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <Section
            title="SUBSTITUTE ITEMS"
            sub="ITEMS THAT CAN REPLACE THIS ONE"
            right={
              w && (
                <Btn
                  small
                  onClick={() =>
                    setSubs(c => [
                      ...c,
                      {
                        code: '',
                        name: '',
                        priority: String(c.length + 1),
                        ratio: '1',
                        from: todayIso(),
                        to: '',
                        note: '',
                      },
                    ])
                  }
                >
                  + ADD
                </Btn>
              )
            }
          >
            {subs.length === 0 ? (
              <div style={lab}>NONE</div>
            ) : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    <Th>SUBSTITUTE</Th>
                    <Th>PRIORITY</Th>
                    <Th>QTY PER 1</Th>
                    <Th>FROM</Th>
                    <Th>TO</Th>
                    <Th>NOTE</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {subs.map((c, k) => (
                    <tr key={k}>
                      <Td style={{ width: 280 }}>
                        <Search
                          rpc="fn_itemx_item_search"
                          supabase={supabase}
                          tenant={tenant}
                          value={c.code}
                          disabled={!w}
                          onPick={h =>
                            setSubs(xs => xs.map((x, j) => (j === k ? { ...x, code: h.code, name: h.name } : x)))
                          }
                          keyOf={h => h.code}
                          render={h => (
                            <>
                              <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                              <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
                            </>
                          )}
                        />
                      </Td>
                      {(['priority', 'ratio'] as const).map(f => (
                        <Td key={f} style={{ width: 90 }}>
                          <Input
                            type="number"
                            value={c[f]}
                            disabled={!w}
                            onChange={(e: any) =>
                              setSubs(xs => xs.map((x, j) => (j === k ? { ...x, [f]: e.target.value } : x)))
                            }
                          />
                        </Td>
                      ))}
                      {(['from', 'to'] as const).map(f => (
                        <Td key={f} style={{ width: 150 }}>
                          <Input
                            type="date"
                            value={c[f]}
                            disabled={!w}
                            onChange={(e: any) =>
                              setSubs(xs => xs.map((x, j) => (j === k ? { ...x, [f]: e.target.value } : x)))
                            }
                          />
                        </Td>
                      ))}
                      <Td>
                        <Input
                          value={c.note}
                          disabled={!w}
                          onChange={(e: any) =>
                            setSubs(xs => xs.map((x, j) => (j === k ? { ...x, note: e.target.value } : x)))
                          }
                        />
                      </Td>
                      <Td>
                        {w && (
                          <Btn
                            small
                            variant="ghost"
                            color="#FB7185"
                            onClick={() => setSubs(xs => xs.filter((_, j) => j !== k))}
                          >
                            REMOVE
                          </Btn>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {(d.substitute_for || []).length > 0 && (
              <div style={{ ...lab, marginTop: 8 }}>
                THIS ITEM CAN REPLACE ·{' '}
                <span style={{ color: C.text }}>{(d.substitute_for as string[]).join(', ')}</span>
              </div>
            )}
          </Section>

          <div style={grid(2)}>
            <Section title="SALES PRICES" sub="EDIT ON THE SALES PRICES TAB">
              {(d.prices || []).length === 0 ? (
                <div style={lab}>NO PRICES</div>
              ) : (
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      <Th>LIST</Th>
                      <Th>CUSTOMER</Th>
                      <Th>FROM QTY</Th>
                      <Th>PRICE</Th>
                      <Th>FROM</Th>
                      <Th>TO</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(d.prices as Any[]).map(x => (
                      <tr key={x.id}>
                        <Td style={{ fontFamily: mono }}>{x.list}</Td>
                        <Td style={{ fontFamily: exo }}>{x.partner_uid ? x.partner_name : 'All customers'}</Td>
                        <Td style={{ fontFamily: mono }}>{fmt(x.min_qty)}</Td>
                        <Td style={{ fontFamily: mono, color: C.text }}>
                          {fmt(x.price)} {x.currency}
                          {Number(x.per_qty) !== 1 ? ` / ${fmt(x.per_qty)}` : ''}
                        </Td>
                        <Td style={{ fontFamily: mono }}>{x.from}</Td>
                        <Td style={{ fontFamily: mono }}>{x.to || '—'}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
            <Section title="STOCK ON HAND" sub={`${i.base_uom || ''}`}>
              {(d.stock || []).length === 0 ? (
                <div style={lab}>NO STOCK</div>
              ) : (
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      <Th>SITE</Th>
                      <Th>BIN</Th>
                      <Th>LOT</Th>
                      <Th>ON HAND</Th>
                      <Th>LAST MOVE</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(d.stock as Any[]).map((x, k) => (
                      <tr key={k}>
                        <Td style={{ fontFamily: mono }}>{x.site_code}</Td>
                        <Td style={{ fontFamily: mono }}>{x.bin_code || '—'}</Td>
                        <Td style={{ fontFamily: mono }}>{x.lot_no || '—'}</Td>
                        <Td style={{ fontFamily: mono, color: C.text }}>{fmt(x.qty_on_hand)}</Td>
                        <Td style={{ fontFamily: mono }}>
                          {x.last_move_at ? new Date(x.last_move_at).toLocaleDateString() : ''}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
          </div>

          <FilesSection
            d={d}
            meta={meta}
            supabase={supabase}
            tenant={tenant}
            flash={flash}
            code={code}
            onChanged={() => load(code)}
          />
        </>
      )}
    </div>
  )
}

function FilesSection({
  d,
  meta,
  supabase,
  tenant,
  flash,
  code,
  onChanged,
}: {
  d: Any
  meta: Any
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  code: string
  onChanged: () => void
}) {
  const [kind, setKind] = useState('PHOTO')
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  async function upload(f: File) {
    setBusy(true)
    const path = `${meta.tenant_id}/items/${code}/${Date.now()}_${f.name.replace(/[^A-Za-z0-9._-]/g, '_')}`
    const { error: e1 } = await supabase.storage.from('documents').upload(path, f, { contentType: f.type || undefined })
    if (e1) {
      setBusy(false)
      return flash(errMsg(e1), false)
    }
    const { error } = await supabase.rpc('fn_itemx_file_add', {
      p_tenant: tenant,
      p_item: code,
      p_file: {
        kind,
        file_name: f.name,
        storage_path: path,
        mime_type: f.type,
        size_bytes: f.size,
        is_primary: kind === 'PHOTO' && !(d.files || []).some((x: Any) => x.is_primary),
      },
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('File added')
    onChanged()
  }
  async function open(x: Any) {
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(x.storage_path, 300)
    if (error) return flash(errMsg(error), false)
    window.open(data.signedUrl, '_blank')
  }
  async function remove(x: Any) {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_file_remove', { p_tenant: tenant, p_id: x.id })
    if (!error) await supabase.storage.from('documents').remove([x.storage_path])
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('File removed')
    onChanged()
  }
  return (
    <Section
      title="FILES"
      sub="PHOTOS, DATASHEETS, MSDS"
      right={
        w && (
          <>
            <Select
              value={kind}
              onChange={(v: string) => setKind(v)}
              style={{ width: 160 }}
              options={opt(FILE_KINDS)}
            />
            <label style={{ fontFamily: mono, fontSize: 12, color: '#38BDF8', cursor: 'pointer' }}>
              {busy ? 'UPLOADING…' : '+ UPLOAD'}
              <input
                type="file"
                style={{ display: 'none' }}
                disabled={busy}
                onChange={e => {
                  const f = e.target.files?.[0]
                  if (f) upload(f)
                  e.target.value = ''
                }}
              />
            </label>
          </>
        )
      }
    >
      {(d.files || []).length === 0 ? (
        <div style={lab}>NO FILES</div>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>KIND</Th>
              <Th>FILE</Th>
              <Th>SIZE</Th>
              <Th>ADDED</Th>
              <Th>BY</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {(d.files as Any[]).map(x => (
              <tr key={x.id}>
                <Td>
                  <Badge color={x.is_primary ? '#22C55E' : C.muted}>{x.file_kind}</Badge>
                </Td>
                <Td>
                  <span onClick={() => open(x)} style={{ fontFamily: exo, color: '#38BDF8', cursor: 'pointer' }}>
                    {x.file_name}
                  </span>
                </Td>
                <Td style={{ fontFamily: mono }}>
                  {x.size_bytes ? `${Math.ceil(Number(x.size_bytes) / 1024)} KB` : ''}
                </Td>
                <Td style={{ fontFamily: mono }}>{new Date(x.uploaded_at).toLocaleDateString()}</Td>
                <Td style={{ fontFamily: mono }}>{x.uploaded_by}</Td>
                <Td>
                  {w && (
                    <Btn small variant="ghost" color="#FB7185" disabled={busy} onClick={() => remove(x)}>
                      REMOVE
                    </Btn>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}

// ================================================================ CATEGORIES
function CategoriesTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const [edit, setEdit] = useState<Any | null>(null)
  const w = !!meta.can_write
  const cats = (meta.categories || []) as Any[]
  const rows = useMemo(() => {
    const out: { c: Any; depth: number }[] = []
    const walk = (parent: string | null, depth: number) =>
      cats
        .filter(c => (c.parent || null) === parent)
        .forEach(c => {
          out.push({ c, depth })
          if (depth < 20) walk(c.code, depth + 1)
        })
    walk(null, 0)
    return out
  }, [cats])
  return (
    <Section
      title="CATEGORIES"
      sub="A TREE · EACH ITEM BELONGS TO ONE CATEGORY"
      right={w && <Btn onClick={() => setEdit({})}>+ NEW CATEGORY</Btn>}
    >
      {rows.length === 0 ? (
        <Empty>NO CATEGORIES YET</Empty>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>CODE</Th>
              <Th>NAME</Th>
              <Th>NAME (ARABIC)</Th>
              <Th>ITEMS</Th>
              <Th>ACTIVE</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ c, depth }) => (
              <tr key={c.code} onClick={() => setEdit(c)} style={{ cursor: 'pointer' }}>
                <Td style={{ fontFamily: mono, color: C.text, paddingLeft: 12 + depth * 22 }}>
                  {depth > 0 ? '└ ' : ''}
                  {c.code}
                </Td>
                <Td style={{ fontFamily: exo }}>{c.name}</Td>
                <Td style={{ fontFamily: exo }}>
                  <span dir="rtl">{c.name_ar}</span>
                </Td>
                <Td style={{ fontFamily: mono }}>{fmt(c.items)}</Td>
                <Td style={{ fontFamily: mono }}>{c.active ? 'Yes' : 'No'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {edit && (
        <CategoryDrawer
          row={edit}
          meta={meta}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            reloadMeta()
          }}
        />
      )}
    </Section>
  )
}

function CategoryDrawer({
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
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    parent: s(row.parent),
    name: s(row.name),
    name_ar: s(row.name_ar),
    sort: s(row.sort || 0),
    active: row.active !== false,
  })
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  const up = (x: Any) => setF((v: Any) => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_category_save', { p_tenant: tenant, p_cat: f, p_is_new: isNew })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? 'Category added' : 'Category saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_category_remove', { p_tenant: tenant, p_code: row.code })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Category removed')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      kicker="CATEGORIES"
      title={isNew ? 'New category' : row.code}
      footer={
        <>
          {!isNew && w && (
            <Btn variant="ghost" color="#FB7185" onClick={remove} disabled={busy}>
              REMOVE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            {w ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {w && (
            <Btn disabled={busy || !f.name.trim() || !f.code.trim()} onClick={save}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          )}
        </>
      }
    >
      {isNew && (
        <Field label="CATEGORY CODE" required>
          <Input
            value={f.code}
            onChange={(e: any) => up({ code: codeOf(e.target.value) })}
            placeholder="e.g. APPAREL"
          />
        </Field>
      )}
      <Field label="INSIDE CATEGORY">
        <Select
          value={f.parent}
          style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
          onChange={(v: string) => up({ parent: v })}
          options={[
            { value: '', label: '— (top level)' },
            ...((meta.categories || []) as Any[])
              .filter(c => c.code !== row.code)
              .map(c => ({ value: c.code, label: `${c.code} · ${c.name}` })),
          ]}
        />
      </Field>
      <Field label="NAME" required>
        <Input value={f.name} disabled={!w} onChange={(e: any) => up({ name: e.target.value })} />
      </Field>
      <Field label="NAME (ARABIC)">
        <Input value={f.name_ar} disabled={!w} dir="rtl" onChange={(e: any) => up({ name_ar: e.target.value })} />
      </Field>
      <Field label="SORT ORDER">
        <Input type="number" value={f.sort} disabled={!w} onChange={(e: any) => up({ sort: e.target.value })} />
      </Field>
      <Check label="ACTIVE" checked={!!f.active} disabled={!w} onChange={v => up({ active: v })} />
    </Drawer>
  )
}

// ================================================================ SALES PRICES
function PricesTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const lists = (meta.price_lists || []) as Any[]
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
    const { data, error } = await supabase.rpc('fn_itemx_prices', {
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
      <Section title="PRICE LISTS" right={w && <Btn onClick={() => setEditList({})}>+ NEW PRICE LIST</Btn>}>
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
                onChange={(e: any) => setQ(e.target.value)}
                placeholder="Search item…"
                style={{ width: 240 }}
              />
              {w && (
                <Btn onClick={() => setEditPrice({ list: cur.code, from: todayIso(), min_qty: '0', per_qty: '1' })}>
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
                  <Th>ITEM</Th>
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
          cur={cur || {}}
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
  supabase: any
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
  })
  const [busy, setBusy] = useState(false)
  const up = (x: Any) => setF((v: Any) => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_price_list_save', { p_tenant: tenant, p_pl: f, p_is_new: isNew })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? 'Price list added' : 'Price list saved')
    onSaved(f.code)
  }
  async function remove() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_price_list_remove', { p_tenant: tenant, p_code: row.code })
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
          <Input
            value={f.code}
            onChange={(e: any) => up({ code: codeOf(e.target.value, 30) })}
            placeholder="e.g. WHOLESALE"
          />
        </Field>
      )}
      <Field label="NAME" required>
        <Input value={f.name} onChange={(e: any) => up({ name: e.target.value })} />
      </Field>
      <Field label="NAME (ARABIC)">
        <Input value={f.name_ar} dir="rtl" onChange={(e: any) => up({ name_ar: e.target.value })} />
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
  supabase: any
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
  })
  const [busy, setBusy] = useState(false)
  const up = (x: Any) => setF((v: Any) => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_price_save', { p_tenant: tenant, p_price: f })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Price saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_price_remove', { p_tenant: tenant, p_id: row.id })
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
      <Field label="ITEM" required>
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
          <Input type="number" value={f.price} onChange={(e: any) => up({ price: e.target.value })} />
        </Field>
        <Field label="PER QTY">
          <Input type="number" value={f.per_qty} onChange={(e: any) => up({ per_qty: e.target.value })} />
        </Field>
        <Field label="FROM QTY">
          <Input type="number" value={f.min_qty} onChange={(e: any) => up({ min_qty: e.target.value })} />
        </Field>
        <Field label="FROM">
          <Input type="date" value={f.from} onChange={(e: any) => up({ from: e.target.value })} />
        </Field>
        <Field label="TO">
          <Input type="date" value={f.to} onChange={(e: any) => up({ to: e.target.value })} />
        </Field>
      </div>
      <div style={{ ...lab, marginTop: 8 }}>
        A CUSTOMER'S OWN PRICE BEATS THE LIST PRICE · THE HIGHEST QUANTITY BREAK REACHED WINS
      </div>
    </Drawer>
  )
}

// ================================================================ STOCK
function StockTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const sites = (meta.sites || []) as Any[]
  const [site, setSite] = useState('')
  const [q, setQ] = useState('')
  const [data, setData] = useState<Any>({ balances: [], moves: [], below_reorder: [] })
  const [move, setMove] = useState<Any | null>(null)
  const [siteEdit, setSiteEdit] = useState<Any | null>(null)
  const w = !!meta.can_write
  const flashRef = useRef(flash)
  flashRef.current = flash
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('fn_itemx_stock', {
      p_tenant: tenant,
      p_q: q || null,
      p_site: site || null,
      p_limit: 500,
    })
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    setData(data as Any)
  }, [supabase, tenant, q, site])
  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Section title="SITES & WAREHOUSES" right={w && <Btn onClick={() => setSiteEdit({})}>+ NEW SITE</Btn>}>
        {sites.length === 0 ? (
          <Empty>ADD A SITE FIRST · STOCK IS KEPT PER SITE</Empty>
        ) : (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {sites.map(x => (
              <div
                key={x.code}
                onClick={() => setSite(site === x.code ? '' : x.code)}
                style={{
                  cursor: 'pointer',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: `1px solid ${site === x.code ? '#38BDF8' : C.border}`,
                }}
              >
                <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{x.code}</span>{' '}
                <span style={lab}>
                  {x.name} · {x.regime}
                </span>
                {w && (
                  <span
                    onClick={e => {
                      e.stopPropagation()
                      setSiteEdit(x)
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
      {(data.below_reorder || []).length > 0 && (
        <Section title="BELOW REORDER POINT" sub="FROM ITEM.ITEM_TRADE">
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>ITEM</Th>
                <Th>DESCRIPTION</Th>
                <Th>ON HAND</Th>
                <Th>REORDER POINT</Th>
                <Th>REORDER QTY</Th>
              </tr>
            </thead>
            <tbody>
              {(data.below_reorder as Any[]).map(r => (
                <tr key={r.item_code}>
                  <Td style={{ fontFamily: mono, color: C.text }}>{r.item_code}</Td>
                  <Td style={{ fontFamily: exo }}>{r.item_name}</Td>
                  <Td style={{ fontFamily: mono, color: '#FB7185' }}>{fmt(r.on_hand)}</Td>
                  <Td style={{ fontFamily: mono }}>{fmt(r.reorder_point)}</Td>
                  <Td style={{ fontFamily: mono }}>{fmt(r.reorder_qty)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      <Section
        title="STOCK ON HAND"
        sub="ITEM.STOCK_BALANCE"
        right={
          <>
            <Input
              value={q}
              onChange={(e: any) => setQ(e.target.value)}
              placeholder="Search item…"
              style={{ width: 240 }}
            />
            {w && sites.length > 0 && (
              <Btn onClick={() => setMove({ move_type: 'RECEIPT', site_code: site || sites[0].code, qty: '' })}>
                + POST STOCK MOVE
              </Btn>
            )}
          </>
        }
      >
        {(data.balances || []).length === 0 ? (
          <Empty>NO STOCK YET</Empty>
        ) : (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>ITEM</Th>
                <Th>DESCRIPTION</Th>
                <Th>SITE</Th>
                <Th>BIN</Th>
                <Th>LOT</Th>
                <Th>EXPIRY</Th>
                <Th>ON HAND</Th>
                <Th>LAST MOVE</Th>
              </tr>
            </thead>
            <tbody>
              {(data.balances as Any[]).map((r, k) => (
                <tr key={k}>
                  <Td style={{ fontFamily: mono, color: C.text }}>{r.item_code}</Td>
                  <Td
                    style={{
                      fontFamily: exo,
                      maxWidth: 300,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {r.item_name}
                  </Td>
                  <Td style={{ fontFamily: mono }}>{r.site}</Td>
                  <Td style={{ fontFamily: mono }}>{r.bin || '—'}</Td>
                  <Td style={{ fontFamily: mono }}>{r.lot || '—'}</Td>
                  <Td style={{ fontFamily: mono, color: r.expiry && r.expiry < todayIso() ? '#FB7185' : undefined }}>
                    {r.expiry || '—'}
                  </Td>
                  <Td style={{ fontFamily: mono, color: Number(r.qty) < 0 ? '#FB7185' : C.text }}>
                    {fmt(r.qty)} {r.uom}
                  </Td>
                  <Td style={{ fontFamily: mono }}>{r.last ? new Date(r.last).toLocaleDateString() : ''}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section title="LATEST STOCK MOVES" sub="ITEM.STOCK_MOVE · NEVER EDITED, CORRECT WITH A NEW MOVE">
        {(data.moves || []).length === 0 ? (
          <Empty>NO MOVES YET</Empty>
        ) : (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>WHEN</Th>
                <Th>ITEM</Th>
                <Th>SITE</Th>
                <Th>LOT</Th>
                <Th>TYPE</Th>
                <Th>QTY</Th>
                <Th>DOCUMENT</Th>
                <Th>BY</Th>
                <Th>NOTE</Th>
              </tr>
            </thead>
            <tbody>
              {(data.moves as Any[]).map(r => (
                <tr key={r.id}>
                  <Td style={{ fontFamily: mono }}>{r.id}</Td>
                  <Td style={{ fontFamily: mono }}>{new Date(r.moved_at).toLocaleString()}</Td>
                  <Td style={{ fontFamily: mono, color: C.text }}>{r.item_code}</Td>
                  <Td style={{ fontFamily: mono }}>{r.site_code}</Td>
                  <Td style={{ fontFamily: mono }}>{r.lot_no || '—'}</Td>
                  <Td>
                    <Badge color={Number(r.qty) > 0 ? '#22C55E' : '#FB7185'}>{r.move_type}</Badge>
                  </Td>
                  <Td style={{ fontFamily: mono, color: C.text }}>{fmt(r.qty)}</Td>
                  <Td style={{ fontFamily: mono }}>
                    {[r.source_doc_type, r.source_doc_ref].filter(Boolean).join(' ')}
                  </Td>
                  <Td style={{ fontFamily: mono }}>{r.created_by}</Td>
                  <Td style={{ fontFamily: exo }}>{r.note}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      {move && (
        <MoveDrawer
          row={move}
          sites={sites}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setMove(null)}
          onSaved={() => {
            setMove(null)
            load()
          }}
        />
      )}
      {siteEdit && (
        <SiteDrawer
          row={siteEdit}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setSiteEdit(null)}
          onSaved={() => {
            setSiteEdit(null)
            reloadMeta()
          }}
        />
      )}
    </div>
  )
}

function SiteDrawer({
  row,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    name: s(row.name),
    name_ar: s(row.name_ar),
    regime: s(row.regime) || 'DOMESTIC',
  })
  const [busy, setBusy] = useState(false)
  const up = (x: Any) => setF((v: Any) => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_site_save', { p_tenant: tenant, p_site: f, p_is_new: isNew })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? 'Site added' : 'Site saved')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={480}
      kicker="SITES & WAREHOUSES"
      title={isNew ? 'New site' : row.code}
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !f.code.trim() || !(f.name.trim() || f.name_ar.trim())} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {isNew && (
        <Field label="SITE CODE" required>
          <Input
            value={f.code}
            onChange={(e: any) =>
              up({
                code: e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z0-9_-]/g, '')
                  .slice(0, 20),
              })
            }
            placeholder="e.g. MAIN"
          />
        </Field>
      )}
      <Field label="NAME" required>
        <Input value={f.name} onChange={(e: any) => up({ name: e.target.value })} />
      </Field>
      <Field label="NAME (ARABIC)">
        <Input value={f.name_ar} dir="rtl" onChange={(e: any) => up({ name_ar: e.target.value })} />
      </Field>
      <Field label="CUSTOMS REGIME">
        {isNew ? (
          <Select
            value={f.regime}
            onChange={(v: string) => up({ regime: v })}
            options={opt(['DOMESTIC', 'FREE_ZONE', 'BONDED', 'TEMPORARY_ADMISSION', 'DRAWBACK', 'QIZ'])}
          />
        ) : (
          <Input value={f.regime} disabled />
        )}
      </Field>
    </Drawer>
  )
}

function MoveDrawer({
  row,
  sites,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  sites: Any[]
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const [f, setF] = useState<Any>({
    ...row,
    item_code: '',
    item_name: '',
    lot_no: '',
    bin_code: '',
    to_site: '',
    ref: '',
    doc_type: '',
    note: '',
    unit_cost: '',
    currency: 'EGP',
  })
  const [busy, setBusy] = useState(false)
  const up = (x: Any) => setF((v: Any) => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_stock_post', { p_tenant: tenant, p_move: f })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Stock move posted')
    onSaved()
  }
  const siteOpts = sites.map(x => ({ value: x.code, label: `${x.code} · ${x.name}` }))
  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      kicker="STOCK"
      title="Post stock move"
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !f.item_code || !f.qty || Number(f.qty) === 0} onClick={save}>
            {busy ? 'POSTING…' : 'POST'}
          </Btn>
        </>
      }
    >
      <Field label="MOVE TYPE" required>
        <Select
          value={f.move_type}
          onChange={(v: string) => up({ move_type: v })}
          options={opt(MOVE_TYPES, MOVE_LABEL)}
        />
      </Field>
      <Field label="ITEM" required>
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
      </Field>
      <div style={grid(2)}>
        <Field label="SITE" required>
          <Select value={f.site_code} onChange={(v: string) => up({ site_code: v })} options={siteOpts} />
        </Field>
        {f.move_type === 'TRANSFER' ? (
          <Field label="TO SITE" required>
            <Select
              value={f.to_site}
              onChange={(v: string) => up({ to_site: v })}
              options={[{ value: '', label: '—' }, ...siteOpts]}
            />
          </Field>
        ) : (
          <Field label="BIN">
            <Input value={f.bin_code} onChange={(e: any) => up({ bin_code: e.target.value })} />
          </Field>
        )}
        <Field label={f.move_type === 'ADJUST' ? 'QUANTITY (+ OR −)' : 'QUANTITY'} required>
          <Input type="number" value={f.qty} onChange={(e: any) => up({ qty: e.target.value })} />
        </Field>
        <Field label="LOT">
          <Input value={f.lot_no} onChange={(e: any) => up({ lot_no: e.target.value })} />
        </Field>
        <Field label="DOCUMENT TYPE">
          <Input
            value={f.doc_type}
            placeholder="PO, SO, SHIPMENT…"
            onChange={(e: any) => up({ doc_type: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="DOCUMENT NO.">
          <Input value={f.ref} onChange={(e: any) => up({ ref: e.target.value })} />
        </Field>
        {['OPENING', 'RECEIPT', 'PRODUCE'].includes(f.move_type) && (
          <>
            <Field label="UNIT COST">
              <Input type="number" value={f.unit_cost} onChange={(e: any) => up({ unit_cost: e.target.value })} />
            </Field>
            <Field label="CURRENCY">
              <Input
                value={f.currency}
                onChange={(e: any) => up({ currency: e.target.value.toUpperCase().slice(0, 3) })}
              />
            </Field>
          </>
        )}
      </div>
      <Field label="NOTE">
        <Input value={f.note} onChange={(e: any) => up({ note: e.target.value })} />
      </Field>
    </Drawer>
  )
}

// ================================================================ SIZES & COLOURS (garment variants)
function VariantsTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const [scaleEdit, setScaleEdit] = useState<Any | null>(null)
  const [style, setStyle] = useState('')
  const [d, setD] = useState<Any | null>(null)
  const [axes, setAxes] = useState<Any[]>([])
  const [packs, setPacks] = useState<Any>({ variants: [], packs: [] })
  const [packEdit, setPackEdit] = useState<Any | null>(null)
  const [recipeId, setRecipeId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  const scales = (meta.scales || []) as Any[]
  const flashRef = useRef(flash)
  flashRef.current = flash

  const load = useCallback(
    async (c: string) => {
      if (!c) {
        setD(null)
        return
      }
      const [g, pk, rl] = await Promise.all([
        supabase.rpc('fn_itemx_get', { p_tenant: tenant, p_item: c }),
        supabase.rpc('fn_itemx_packs', { p_tenant: tenant, p_parent: c }),
        supabase.rpc('fn_recipe_list', { p_tenant: tenant, p_q: c }),
      ])
      if (g.error) {
        flashRef.current(errMsg(g.error), false)
        return
      }
      setD(g.data as Any)
      setAxes(
        ((g.data as Any).axes || []).map((a: Any) => ({
          axis: a.axis,
          scale: s(a.scale),
          label: s(a.label),
          values: (a.values || []) as string[],
        })),
      )
      setPacks((pk.data || { variants: [], packs: [] }) as Any)
      const r =
        (((rl.data as Any)?.recipes || []) as Any[]).find(x => x.item_code === c && x.status === 'DRAFT') ||
        (((rl.data as Any)?.recipes || []) as Any[]).find(x => x.item_code === c)
      setRecipeId(r ? Number(r.recipe_id) : null)
    },
    [supabase, tenant],
  )
  useEffect(() => {
    load(style)
  }, [style, load])

  async function call(fn: string, args: Any, ok: string) {
    setBusy(true)
    const { data, error } = await supabase.rpc(fn, { p_tenant: tenant, ...args })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return null
    }
    flash(ok)
    return data
  }
  const i = d?.item || {}
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Section
        title="SIZE RUNS & COLOUR LISTS"
        sub="ITEM.VARIANT_SCALE · DEFINE ONCE, USE ON EVERY STYLE"
        right={w && <Btn onClick={() => setScaleEdit({ kind: 'SIZE', values: [] })}>+ NEW LIST</Btn>}
      >
        {scales.length === 0 ? (
          <Empty>NO LISTS YET · E.G. SIZES XS–XXL, COLOURS</Empty>
        ) : (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>CODE</Th>
                <Th>KIND</Th>
                <Th>NAME</Th>
                <Th>VALUES</Th>
              </tr>
            </thead>
            <tbody>
              {scales.map(x => (
                <tr key={x.code} onClick={() => setScaleEdit(x)} style={{ cursor: 'pointer' }}>
                  <Td style={{ fontFamily: mono, color: C.text }}>{x.code}</Td>
                  <Td>
                    <Badge color={x.kind === 'COLOUR' ? '#F472B6' : '#38BDF8'}>{x.kind}</Badge>
                  </Td>
                  <Td style={{ fontFamily: exo }}>{x.name}</Td>
                  <Td>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {((x.values || []) as Any[])
                        .filter(v => v.active)
                        .map(v => (
                          <span
                            key={v.value_code}
                            style={{
                              fontFamily: mono,
                              fontSize: 11,
                              padding: '2px 6px',
                              borderRadius: 4,
                              border: `1px solid ${C.border}`,
                              display: 'inline-flex',
                              gap: 4,
                              alignItems: 'center',
                            }}
                          >
                            {v.color_hex && (
                              <span
                                style={{
                                  width: 10,
                                  height: 10,
                                  borderRadius: 2,
                                  background: v.color_hex,
                                  display: 'inline-block',
                                }}
                              />
                            )}
                            {v.value_code}
                          </span>
                        ))}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Panel>
        <div style={{ padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={lab}>STYLE</span>
          <div style={{ width: 420 }}>
            <Search
              rpc="fn_itemx_item_search"
              supabase={supabase}
              tenant={tenant}
              value={style}
              onPick={h => setStyle(h.code)}
              placeholder="Search the style (parent item)…"
              keyOf={h => h.code}
              render={h => (
                <>
                  <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                  <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
                  {h.is_template && <Badge color="#FB923C">STYLE</Badge>}
                  {h.parent && <span style={lab}>VARIANT</span>}
                </>
              )}
            />
          </div>
          {d && (
            <>
              <span style={{ fontFamily: exo, color: C.text }}>{i.description}</span>
              <Badge color={i.status === 'DRAFT' ? '#94A3B8' : '#22C55E'}>{i.status}</Badge>
              {i.is_template ? <Badge color="#FB923C">STYLE</Badge> : <span style={lab}>NOT A STYLE YET</span>}
              <span style={lab}>
                VARIANTS <span style={{ color: C.text }}>{fmt(d.variants)}</span>
              </span>
            </>
          )}
        </div>
      </Panel>

      {d && !i.is_template && (
        <Section title="MAKE THIS ITEM A STYLE">
          {i.parent_code ? (
            <div style={lab}>THIS ITEM IS A VARIANT OF {i.parent_code}</div>
          ) : i.status !== 'DRAFT' ? (
            <div style={lab}>ONLY A DRAFT ITEM CAN BECOME A STYLE · CREATE A NEW DRAFT ITEM FOR THE STYLE</div>
          ) : (
            w && (
              <Btn
                disabled={busy}
                onClick={async () => {
                  const r = await call('fn_itemx_template_set', { p_item: style, p_on: true }, 'Item is now a style')
                  if (r) load(style)
                }}
              >
                MAKE IT A STYLE
              </Btn>
            )
          )}
        </Section>
      )}

      {d && i.is_template && (
        <>
          <Section
            title="SIZES & COLOURS OF THIS STYLE"
            sub="ITEM.VARIANT_AXIS"
            right={
              w && (
                <>
                  <Btn small onClick={() => setAxes(a => [...a, { axis: '', scale: '', label: '', values: [] }])}>
                    + ADD AXIS
                  </Btn>
                  <Btn
                    small
                    disabled={busy}
                    onClick={async () => {
                      const r = await call(
                        'fn_itemx_axes_save',
                        { p_item: style, p_axes: axes.filter(a => a.axis) },
                        'Sizes and colours saved',
                      )
                      if (r) load(style)
                    }}
                  >
                    SAVE
                  </Btn>
                  <Btn
                    small
                    disabled={busy || axes.length === 0}
                    onClick={async () => {
                      const r = await call('fn_itemx_generate_variants', { p_item: style }, 'Variants created')
                      if (r) {
                        flash(`${(r as Any).created} variants created`)
                        load(style)
                      }
                    }}
                  >
                    CREATE ALL VARIANTS
                  </Btn>
                </>
              )
            }
          >
            {axes.length === 0 ? (
              <div style={lab}>ADD AN AXIS SUCH AS COLOUR AND SIZE</div>
            ) : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    <Th>AXIS</Th>
                    <Th>LIST</Th>
                    <Th>VALUES USED (NONE TICKED = ALL)</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {axes.map((a, k) => {
                    const sc = scales.find(x => x.code === a.scale)
                    const set = (x: Any) => setAxes(xs => xs.map((y, j) => (j === k ? { ...y, ...x } : y)))
                    return (
                      <tr key={k}>
                        <Td style={{ width: 160 }}>
                          <Input
                            value={a.axis}
                            disabled={!w}
                            placeholder="SIZE"
                            onChange={(e: any) =>
                              set({
                                axis: e.target.value
                                  .toUpperCase()
                                  .replace(/[^A-Z0-9_]/g, '')
                                  .slice(0, 20),
                              })
                            }
                          />
                        </Td>
                        <Td style={{ width: 220 }}>
                          <Select
                            value={a.scale}
                            style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                            onChange={(v: string) => {
                              const x = scales.find(z => z.code === v)
                              set({ scale: v, values: [], axis: a.axis || (x ? x.kind : '') })
                            }}
                            options={[
                              { value: '', label: '—' },
                              ...scales
                                .filter(x => x.active)
                                .map(x => ({ value: x.code, label: `${x.code} · ${x.name}` })),
                            ]}
                          />
                        </Td>
                        <Td>
                          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            {((sc?.values || []) as Any[])
                              .filter(v => v.active)
                              .map(v => (
                                <Check
                                  key={v.value_code}
                                  label={v.value_code}
                                  checked={a.values.includes(v.value_code)}
                                  disabled={!w}
                                  onChange={on =>
                                    set({
                                      values: on
                                        ? [...a.values, v.value_code]
                                        : a.values.filter((x: string) => x !== v.value_code),
                                    })
                                  }
                                />
                              ))}
                          </div>
                        </Td>
                        <Td>
                          {w && (
                            <Btn
                              small
                              variant="ghost"
                              color="#FB7185"
                              onClick={() => setAxes(xs => xs.filter((_, j) => j !== k))}
                            >
                              REMOVE
                            </Btn>
                          )}
                        </Td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            <div style={{ ...lab, marginTop: 8 }}>
              CODES ARE STYLE-VALUE-VALUE, E.G. {style}-RED-M · EXISTING VARIANTS ARE KEPT · NEW VARIANTS START AS DRAFT
            </div>
          </Section>

          <Section title="VARIANTS" sub={`${(packs.variants || []).length}`}>
            {(packs.variants || []).length === 0 ? (
              <div style={lab}>NONE YET</div>
            ) : (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(packs.variants as Any[]).map(v => (
                  <Link
                    key={v.code}
                    href={`/admin/items/setup?item=${encodeURIComponent(v.code)}`}
                    style={{
                      fontFamily: mono,
                      fontSize: 11,
                      padding: '3px 7px',
                      borderRadius: 4,
                      border: `1px solid ${C.border}`,
                      color: C.text,
                      textDecoration: 'none',
                    }}
                  >
                    {v.code} <span style={{ color: C.faint }}>{v.status}</span>
                  </Link>
                ))}
              </div>
            )}
          </Section>

          <Section
            title="SIZE RATIO PACKS (PREPACKS)"
            sub="ITEM.SIZE_PACK · E.G. S1 M2 L2 XL1 IN ONE CARTON"
            right={
              w &&
              (packs.variants || []).length > 0 && (
                <Btn small onClick={() => setPackEdit({ parent: style, lines: [] })}>
                  + NEW PACK
                </Btn>
              )
            }
          >
            {(packs.packs || []).length === 0 ? (
              <div style={lab}>NO PACKS</div>
            ) : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    <Th>PACK</Th>
                    <Th>NAME</Th>
                    <Th>MIX</Th>
                    <Th>UNITS</Th>
                    <Th>PACK ITEM</Th>
                  </tr>
                </thead>
                <tbody>
                  {(packs.packs as Any[]).map(x => (
                    <tr
                      key={x.code}
                      onClick={() => w && setPackEdit({ ...x, parent: style })}
                      style={{ cursor: w ? 'pointer' : 'default' }}
                    >
                      <Td style={{ fontFamily: mono, color: C.text }}>{x.code}</Td>
                      <Td style={{ fontFamily: exo }}>{x.name}</Td>
                      <Td style={{ fontFamily: mono, fontSize: 11 }}>
                        {((x.lines || []) as Any[]).map(l => `${l.code.replace(style + '-', '')}×${l.qty}`).join('  ')}
                      </Td>
                      <Td style={{ fontFamily: mono }}>{fmt(x.units)}</Td>
                      <Td style={{ fontFamily: mono }}>{x.pack_item || '—'}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <SizeQtySection
            recipeId={recipeId}
            style={style}
            meta={meta}
            supabase={supabase}
            tenant={tenant}
            flash={flash}
          />
        </>
      )}

      {scaleEdit && (
        <ScaleDrawer
          row={scaleEdit}
          meta={meta}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setScaleEdit(null)}
          onSaved={() => {
            setScaleEdit(null)
            reloadMeta()
          }}
        />
      )}
      {packEdit && (
        <PackDrawer
          row={packEdit}
          variants={packs.variants || []}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setPackEdit(null)}
          onSaved={() => {
            setPackEdit(null)
            load(style)
          }}
        />
      )}
    </div>
  )
}

function SizeQtySection({
  recipeId,
  style,
  meta,
  supabase,
  tenant,
  flash,
}: {
  recipeId: number | null
  style: string
  meta: Any
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
}) {
  const [d, setD] = useState<Any | null>(null)
  const [lines, setLines] = useState<Any[]>([])
  const [busy, setBusy] = useState(false)
  const flashRef = useRef(flash)
  flashRef.current = flash
  useEffect(() => {
    if (!recipeId) {
      setD(null)
      return
    }
    supabase.rpc('fn_itemx_size_qty_get', { p_tenant: tenant, p_recipe_id: recipeId }).then(({ data, error }: any) => {
      if (error) {
        flashRef.current(errMsg(error), false)
        return
      }
      setD(data)
      setLines(
        ((data.lines || []) as Any[]).map(l => ({
          ...l,
          axis: s(l.axis),
          by: Object.fromEntries(Object.entries(l.by || {}).map(([k, v]) => [k, s(v)])),
        })),
      )
    })
  }, [recipeId, supabase, tenant])
  const w = !!meta.can_write && d?.status === 'DRAFT'
  async function save() {
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_itemx_size_qty_save', {
      p_tenant: tenant,
      p_recipe_id: recipeId,
      p_lines: lines
        .filter(l => l.axis)
        .map(l => ({
          line_no: l.line_no,
          axis: l.axis,
          by: Object.fromEntries(
            Object.entries(l.by)
              .filter(([, v]) => v !== '')
              .map(([k, v]) => [k, Number(v)]),
          ),
        })),
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    setD(data)
    flash('Quantities by size saved')
  }
  const axes = (d?.axes || []) as Any[]
  return (
    <Section
      title="RECIPE QUANTITIES BY SIZE"
      sub="ITEM.RECIPE_LINE_VARIANT_QTY · EMPTY = THE LINE'S NORMAL QUANTITY"
      right={
        w && (
          <Btn small disabled={busy} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        )
      }
    >
      {!recipeId ? (
        <div style={lab}>
          THIS STYLE HAS NO RECIPE YET ·{' '}
          <Link href="/admin/items/recipes" style={{ color: '#38BDF8' }}>
            ADD ONE IN RECIPES (BOM)
          </Link>
        </div>
      ) : !d ? (
        <div style={lab}>LOADING…</div>
      ) : (
        <>
          {d.status !== 'DRAFT' && (
            <div style={{ ...lab, marginBottom: 8 }}>THE RECIPE IS {d.status} · ONLY A DRAFT VERSION CAN CHANGE</div>
          )}
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>LINE</Th>
                <Th>COMPONENT</Th>
                <Th>NORMAL QTY</Th>
                <Th>VARIES BY</Th>
                <Th>QUANTITY PER VALUE</Th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, k) => {
                const ax = axes.find(a => a.axis === l.axis)
                const set = (x: Any) => setLines(xs => xs.map((y, j) => (j === k ? { ...y, ...x } : y)))
                return (
                  <tr key={l.line_no}>
                    <Td style={{ fontFamily: mono }}>{l.line_no}</Td>
                    <Td style={{ fontFamily: mono, color: C.text }}>
                      {l.component} <span style={{ fontFamily: exo, color: C.sec }}>{l.name}</span>
                    </Td>
                    <Td style={{ fontFamily: mono }}>
                      {fmt(l.qty)} {l.uom}
                    </Td>
                    <Td style={{ width: 150 }}>
                      <Select
                        value={l.axis}
                        style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                        onChange={(v: string) => set({ axis: v, by: {} })}
                        options={[{ value: '', label: '—' }, ...axes.map(a => ({ value: a.axis, label: a.axis }))]}
                      />
                    </Td>
                    <Td>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {((ax?.values || []) as string[]).map(v => (
                          <label key={v} style={{ ...lab, display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                            {v}
                            <input
                              type="number"
                              value={s(l.by[v])}
                              disabled={!w}
                              placeholder={s(l.qty)}
                              onChange={e => set({ by: { ...l.by, [v]: e.target.value } })}
                              style={{ ...inp, width: 80 }}
                            />
                          </label>
                        ))}
                      </div>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      <div style={{ ...lab, marginTop: 8 }}>
        EXPLODING A VARIANT ({style}-…) USES ITS SIZE'S QUANTITY AND PICKS THE MATCHING COLOUR OF "ANY COLOUR"
        COMPONENTS
      </div>
    </Section>
  )
}

function ScaleDrawer({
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
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    kind: s(row.kind) || 'SIZE',
    name: s(row.name),
    name_ar: s(row.name_ar),
    active: row.active !== false,
  })
  const [vals, setVals] = useState<Any[]>(
    ((row.values || []) as Any[])
      .filter(v => v.active)
      .map(v => ({
        value_code: v.value_code,
        label_en: s(v.label_en),
        label_ar: s(v.label_ar),
        color_hex: s(v.color_hex),
        pantone: s(v.pantone),
      })),
  )
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  const up = (x: Any) => setF((v: Any) => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_scale_save', {
      p_tenant: tenant,
      p_s: { ...f, values: vals.map((v, k) => ({ ...v, sort_order: k + 1 })) },
      p_is_new: isNew,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? 'List added' : 'List saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_scale_remove', { p_tenant: tenant, p_code: row.code })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('List removed')
    onSaved()
  }
  const move = (k: number, dir: number) =>
    setVals(xs => {
      const a = [...xs]
      const j = k + dir
      if (j < 0 || j >= a.length) return a
      ;[a[k], a[j]] = [a[j], a[k]]
      return a
    })
  return (
    <Drawer
      open
      onClose={onClose}
      width={720}
      kicker="SIZE RUNS & COLOUR LISTS"
      title={isNew ? 'New list' : row.code}
      footer={
        <>
          {!isNew && w && (
            <Btn variant="ghost" color="#FB7185" onClick={remove} disabled={busy}>
              REMOVE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            {w ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {w && (
            <Btn disabled={busy || !f.name.trim() || !f.code.trim()} onClick={save}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          )}
        </>
      }
    >
      <div style={grid(2)}>
        {isNew ? (
          <Field label="LIST CODE" required>
            <Input
              value={f.code}
              onChange={(e: any) =>
                up({
                  code: e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9_]/g, '')
                    .slice(0, 20),
                })
              }
              placeholder="e.g. SIZE_ALPHA"
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="KIND">
          <Select
            value={f.kind}
            style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
            onChange={(v: string) => up({ kind: v })}
            options={opt(AXIS_KINDS)}
          />
        </Field>
        <Field label="NAME" required>
          <Input value={f.name} disabled={!w} onChange={(e: any) => up({ name: e.target.value })} />
        </Field>
        <Field label="NAME (ARABIC)">
          <Input value={f.name_ar} disabled={!w} dir="rtl" onChange={(e: any) => up({ name_ar: e.target.value })} />
        </Field>
      </div>
      <div style={{ ...lab, margin: '12px 0 6px' }}>VALUES, IN ORDER</div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <Th>CODE</Th>
            <Th>LABEL</Th>
            <Th>LABEL (ARABIC)</Th>
            {f.kind === 'COLOUR' && (
              <>
                <Th>COLOUR</Th>
                <Th>PANTONE</Th>
              </>
            )}
            <Th />
          </tr>
        </thead>
        <tbody>
          {vals.map((v, k) => {
            const set = (x: Any) => setVals(xs => xs.map((y, j) => (j === k ? { ...y, ...x } : y)))
            return (
              <tr key={k}>
                <Td style={{ width: 110 }}>
                  <Input
                    value={v.value_code}
                    disabled={!w}
                    onChange={(e: any) =>
                      set({
                        value_code: e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9._/]/g, '')
                          .slice(0, 20),
                      })
                    }
                  />
                </Td>
                <Td>
                  <Input value={v.label_en} disabled={!w} onChange={(e: any) => set({ label_en: e.target.value })} />
                </Td>
                <Td>
                  <Input
                    value={v.label_ar}
                    disabled={!w}
                    dir="rtl"
                    onChange={(e: any) => set({ label_ar: e.target.value })}
                  />
                </Td>
                {f.kind === 'COLOUR' && (
                  <>
                    <Td style={{ width: 70 }}>
                      <input
                        type="color"
                        value={v.color_hex || '#000000'}
                        disabled={!w}
                        onChange={e => set({ color_hex: e.target.value.toUpperCase() })}
                      />
                    </Td>
                    <Td style={{ width: 120 }}>
                      <Input value={v.pantone} disabled={!w} onChange={(e: any) => set({ pantone: e.target.value })} />
                    </Td>
                  </>
                )}
                <Td style={{ whiteSpace: 'nowrap' }}>
                  {w && (
                    <>
                      <Btn small variant="ghost" onClick={() => move(k, -1)}>
                        ↑
                      </Btn>
                      <Btn small variant="ghost" onClick={() => move(k, 1)}>
                        ↓
                      </Btn>
                      <Btn
                        small
                        variant="ghost"
                        color="#FB7185"
                        onClick={() => setVals(xs => xs.filter((_, j) => j !== k))}
                      >
                        REMOVE
                      </Btn>
                    </>
                  )}
                </Td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {w && (
        <div style={{ marginTop: 8 }}>
          <Btn
            small
            onClick={() =>
              setVals(xs => [...xs, { value_code: '', label_en: '', label_ar: '', color_hex: '', pantone: '' }])
            }
          >
            + ADD VALUE
          </Btn>
        </div>
      )}
      <div style={{ ...lab, marginTop: 8 }}>
        A VALUE ALREADY USED BY A STYLE IS KEPT BUT HIDDEN WHEN YOU REMOVE IT HERE
      </div>
    </Drawer>
  )
}

function PackDrawer({
  row,
  variants,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  variants: Any[]
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    parent: row.parent,
    name: s(row.name),
    name_ar: s(row.name_ar),
    pack_item: s(row.pack_item),
    active: row.active !== false,
  })
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(((row.lines || []) as Any[]).map(l => [l.code, s(l.qty)])),
  )
  const [busy, setBusy] = useState(false)
  const up = (x: Any) => setF((v: Any) => ({ ...v, ...x }))
  const total = Object.values(qty).reduce((a, b) => a + (Number(b) || 0), 0)
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_pack_save', {
      p_tenant: tenant,
      p_pack: {
        ...f,
        lines: Object.entries(qty)
          .filter(([, v]) => Number(v) > 0)
          .map(([code, v]) => ({ code, qty: Number(v) })),
      },
      p_is_new: isNew,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Pack saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_pack_remove', { p_tenant: tenant, p_code: row.code })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Pack removed')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={640}
      kicker={`SIZE RATIO PACKS · ${row.parent}`}
      title={isNew ? 'New pack' : row.code}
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
          <Btn disabled={busy || !f.code.trim() || !f.name.trim() || total === 0} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <div style={grid(2)}>
        {isNew ? (
          <Field label="PACK CODE" required>
            <Input
              value={f.code}
              onChange={(e: any) => up({ code: codeOf(e.target.value) })}
              placeholder={`e.g. ${row.parent}-PP6`}
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="PACK ITEM (OPTIONAL)">
          <Search
            rpc="fn_itemx_item_search"
            supabase={supabase}
            tenant={tenant}
            value={f.pack_item}
            onPick={h => up({ pack_item: h.code })}
            keyOf={h => h.code}
            render={h => (
              <>
                <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
              </>
            )}
          />
        </Field>
        <Field label="NAME" required>
          <Input value={f.name} onChange={(e: any) => up({ name: e.target.value })} />
        </Field>
        <Field label="NAME (ARABIC)">
          <Input value={f.name_ar} dir="rtl" onChange={(e: any) => up({ name_ar: e.target.value })} />
        </Field>
      </div>
      <div style={{ ...lab, margin: '12px 0 6px' }}>
        UNITS OF EACH VARIANT IN ONE PACK · TOTAL <span style={{ color: C.text }}>{total}</span>
      </div>
      <div style={grid(4)}>
        {variants.map(v => (
          <label key={v.code} style={{ ...lab, display: 'grid', gap: 4 }}>
            {v.code.replace(row.parent + '-', '')}
            <input
              type="number"
              min={0}
              value={qty[v.code] || ''}
              onChange={e => setQty(q => ({ ...q, [v.code]: e.target.value }))}
              style={inp}
            />
          </label>
        ))}
      </div>
    </Drawer>
  )
}

// ================================================================ ROUTINGS
function RoutingsTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const [edit, setEdit] = useState<Any | null>(null)
  const w = !!meta.can_write
  const rts = (meta.routings || []) as Any[]
  return (
    <Section
      title="ROUTINGS"
      sub="PRODUCTION STEPS, TIMES AND COSTS · LINKED FROM ITEM.ITEM_MANFACTURE"
      right={w && <Btn onClick={() => setEdit({ steps: [] })}>+ NEW ROUTING</Btn>}
    >
      {rts.length === 0 ? (
        <Empty>NO ROUTINGS YET</Empty>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>CODE</Th>
              <Th>NAME</Th>
              <Th>STEPS</Th>
              <Th>RUN MINUTES PER UNIT</Th>
              <Th>ACTIVE</Th>
            </tr>
          </thead>
          <tbody>
            {rts.map(r => (
              <tr key={r.code} onClick={() => setEdit(r)} style={{ cursor: 'pointer' }}>
                <Td style={{ fontFamily: mono, color: C.text }}>{r.code}</Td>
                <Td style={{ fontFamily: exo }}>{r.name}</Td>
                <Td style={{ fontFamily: mono }}>{(r.steps || []).length}</Td>
                <Td style={{ fontFamily: mono }}>
                  {fmt(((r.steps || []) as Any[]).reduce((a, x) => a + Number(x.run_minutes || 0), 0))}
                </Td>
                <Td style={{ fontFamily: mono }}>{r.active ? 'Yes' : 'No'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {edit && (
        <RoutingDrawer
          row={edit}
          meta={meta}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            reloadMeta()
          }}
        />
      )}
    </Section>
  )
}

function RoutingDrawer({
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
  supabase: any
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    name: s(row.name),
    name_ar: s(row.name_ar),
    active: row.active !== false,
  })
  const [steps, setSteps] = useState<Any[]>(
    ((row.steps || []) as Any[]).map(x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, s(v)]))),
  )
  const [busy, setBusy] = useState(false)
  const w = !!meta.can_write
  const up = (x: Any) => setF((v: Any) => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_routing_save', {
      p_tenant: tenant,
      p_r: { ...f, steps },
      p_is_new: isNew,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(isNew ? 'Routing added' : 'Routing saved')
    onSaved()
  }
  async function remove() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_routing_remove', { p_tenant: tenant, p_code: row.code })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Routing removed')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={900}
      kicker="ROUTINGS"
      title={isNew ? 'New routing' : row.code}
      footer={
        <>
          {!isNew && w && (
            <Btn variant="ghost" color="#FB7185" onClick={remove} disabled={busy}>
              REMOVE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            {w ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {w && (
            <Btn disabled={busy || !f.name.trim() || !f.code.trim()} onClick={save}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          )}
        </>
      }
    >
      <div style={grid(3)}>
        {isNew ? (
          <Field label="ROUTING CODE" required>
            <Input
              value={f.code}
              onChange={(e: any) => up({ code: codeOf(e.target.value) })}
              placeholder="e.g. SEWING"
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="NAME" required>
          <Input value={f.name} disabled={!w} onChange={(e: any) => up({ name: e.target.value })} />
        </Field>
        <Field label="NAME (ARABIC)">
          <Input value={f.name_ar} disabled={!w} dir="rtl" onChange={(e: any) => up({ name_ar: e.target.value })} />
        </Field>
      </div>
      <Check label="ACTIVE" checked={!!f.active} disabled={!w} onChange={v => up({ active: v })} />
      <div style={{ ...lab, margin: '12px 0 6px' }}>STEPS</div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <Th>STEP</Th>
            <Th>OPERATION</Th>
            <Th>WORK CENTRE</Th>
            <Th>SETUP MIN.</Th>
            <Th>RUN MIN. / UNIT</Th>
            <Th>COST / HOUR</Th>
            <Th>CURRENCY</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {steps.map((x, k) => {
            const set = (y: Any) => setSteps(xs => xs.map((z, j) => (j === k ? { ...z, ...y } : z)))
            return (
              <tr key={k}>
                <Td style={{ width: 70 }}>
                  <Input
                    type="number"
                    value={x.step_no}
                    disabled={!w}
                    onChange={(e: any) => set({ step_no: e.target.value })}
                  />
                </Td>
                <Td>
                  <Input value={x.operation} disabled={!w} onChange={(e: any) => set({ operation: e.target.value })} />
                </Td>
                <Td>
                  <Input
                    value={x.work_center}
                    disabled={!w}
                    onChange={(e: any) => set({ work_center: e.target.value })}
                  />
                </Td>
                {(['setup_minutes', 'run_minutes', 'cost_per_hour'] as const).map(c => (
                  <Td key={c} style={{ width: 100 }}>
                    <Input
                      type="number"
                      value={x[c]}
                      disabled={!w}
                      onChange={(e: any) =>
                        set({
                          [c]: e.target.value,
                          ...(c === 'cost_per_hour' && e.target.value && !x.currency ? { currency: 'EGP' } : {}),
                        })
                      }
                    />
                  </Td>
                ))}
                <Td style={{ width: 80 }}>
                  <Input
                    value={x.currency}
                    disabled={!w || !x.cost_per_hour}
                    onChange={(e: any) => set({ currency: e.target.value.toUpperCase().slice(0, 3) })}
                  />
                </Td>
                <Td>
                  {w && (
                    <Btn
                      small
                      variant="ghost"
                      color="#FB7185"
                      onClick={() => setSteps(xs => xs.filter((_, j) => j !== k))}
                    >
                      REMOVE
                    </Btn>
                  )}
                </Td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {w && (
        <div style={{ marginTop: 8 }}>
          <Btn
            small
            onClick={() =>
              setSteps(xs => [
                ...xs,
                {
                  step_no: String((xs.length + 1) * 10),
                  operation: '',
                  work_center: '',
                  setup_minutes: '0',
                  run_minutes: '0',
                  cost_per_hour: '',
                  currency: '',
                },
              ])
            }
          >
            + ADD STEP
          </Btn>
        </div>
      )}
    </Drawer>
  )
}

// ================================================================ TAX & ACCOUNTS
function TaxTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const [edit, setEdit] = useState<Any | null>(null)
  const [acc, setAcc] = useState<Record<string, Any>>({})
  const [busy, setBusy] = useState('')
  const sa = !!meta.is_platform_admin
  const w = !!meta.can_write
  useEffect(() => {
    setAcc(
      Object.fromEntries(
        ((meta.types || []) as Any[]).map(t => [
          t.code,
          {
            inventory_account: s(t.inventory_account),
            cogs_account: s(t.cogs_account),
            revenue_account: s(t.revenue_account),
            expense_account: s(t.expense_account),
          },
        ]),
      ),
    )
  }, [meta.types])
  async function saveAcc(code: string) {
    setBusy(code)
    const { error } = await supabase.rpc('fn_itemx_type_accounts_save', {
      p_tenant: tenant,
      p_type: code,
      p_acc: acc[code],
    })
    setBusy('')
    if (error) return flash(errMsg(error), false)
    flash('Accounts saved')
    reloadMeta()
  }
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Section
        title="TAX CODES"
        sub="MD.TAX_CODE · SHARED BY ALL COMPANIES · PLATFORM ADMINS EDIT"
        right={
          sa && <Btn onClick={() => setEdit({ country_code: 'EG', tax_kind: 'VAT', active: true })}>+ NEW TAX CODE</Btn>
        }
      >
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>CODE</Th>
              <Th>COUNTRY</Th>
              <Th>KIND</Th>
              <Th>RATE %</Th>
              <Th>NAME</Th>
              <Th>NAME (ARABIC)</Th>
              <Th>E-INVOICE TYPE</Th>
              <Th>FROM</Th>
              <Th>TO</Th>
              <Th>ACTIVE</Th>
            </tr>
          </thead>
          <tbody>
            {((meta.tax_codes || []) as Any[]).map(t => (
              <tr key={t.tax_code} onClick={() => sa && setEdit(t)} style={{ cursor: sa ? 'pointer' : 'default' }}>
                <Td style={{ fontFamily: mono, color: C.text }}>{t.tax_code}</Td>
                <Td style={{ fontFamily: mono }}>{t.country_code}</Td>
                <Td>
                  <Badge color={C.muted}>{t.tax_kind}</Badge>
                </Td>
                <Td style={{ fontFamily: mono }}>{fmt(t.rate_pct)}</Td>
                <Td style={{ fontFamily: exo }}>{t.name_en}</Td>
                <Td style={{ fontFamily: exo }}>
                  <span dir="rtl">{t.name_ar}</span>
                </Td>
                <Td style={{ fontFamily: mono }}>{t.einvoice_type || '—'}</Td>
                <Td style={{ fontFamily: mono }}>{t.effective_from}</Td>
                <Td style={{ fontFamily: mono }}>{t.effective_to || '—'}</Td>
                <Td style={{ fontFamily: mono }}>{t.active ? 'Yes' : 'No'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section
        title="ACCOUNTS BY ITEM TYPE"
        sub="ITEM.ITEM_TYPE · A SERVICE CAN OVERRIDE ITS OWN REVENUE AND EXPENSE ACCOUNTS"
      >
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>TYPE</Th>
              <Th>KIND</Th>
              <Th>INVENTORY</Th>
              <Th>COST OF SALES</Th>
              <Th>REVENUE</Th>
              <Th>EXPENSE</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {((meta.types || []) as Any[]).map(t => {
              const a = acc[t.code] || {}
              const set = (x: Any) => setAcc(v => ({ ...v, [t.code]: { ...a, ...x } }))
              return (
                <tr key={t.code}>
                  <Td style={{ fontFamily: mono, color: C.text }}>{t.code}</Td>
                  <Td>
                    <Badge color={C.muted}>{t.kind}</Badge>
                  </Td>
                  {(['inventory_account', 'cogs_account', 'revenue_account', 'expense_account'] as const).map(c => (
                    <Td key={c}>
                      <Input value={s(a[c])} disabled={!w} onChange={(e: any) => set({ [c]: e.target.value })} />
                    </Td>
                  ))}
                  <Td>
                    {w && (
                      <Btn small disabled={busy === t.code} onClick={() => saveAcc(t.code)}>
                        SAVE
                      </Btn>
                    )}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Section>
      {edit && (
        <TaxDrawer
          row={edit}
          supabase={supabase}
          flash={flash}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            reloadMeta()
          }}
        />
      )}
    </div>
  )
}

function TaxDrawer({
  row,
  supabase,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  supabase: any
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = !row.tax_code
  const [f, setF] = useState<Any>(() =>
    Object.fromEntries(
      Object.entries({
        tax_code: '',
        country_code: 'EG',
        tax_kind: 'VAT',
        rate_pct: '0',
        name_en: '',
        name_ar: '',
        einvoice_type: '',
        effective_from: '',
        effective_to: '',
        active: true,
        ...row,
      }).map(([k, v]) => [k, typeof v === 'boolean' ? v : s(v)]),
    ),
  )
  const [busy, setBusy] = useState(false)
  const up = (x: Any) => setF((v: Any) => ({ ...v, ...x }))
  async function save() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_itemx_tax_save', { p_tax: f })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Tax code saved')
    onSaved()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      kicker="TAX CODES"
      title={isNew ? 'New tax code' : row.tax_code}
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !f.tax_code || !f.name_en.trim()} onClick={save}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      <div style={grid(2)}>
        {isNew ? (
          <Field label="TAX CODE" required>
            <Input
              value={f.tax_code}
              onChange={(e: any) =>
                up({
                  tax_code: e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9_-]/g, '')
                    .slice(0, 20),
                })
              }
              placeholder="e.g. EG-VAT-14"
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="COUNTRY" required>
          <Input
            value={f.country_code}
            onChange={(e: any) =>
              up({
                country_code: e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z]/g, '')
                  .slice(0, 2),
              })
            }
          />
        </Field>
        <Field label="KIND" required>
          <Select
            value={f.tax_kind}
            onChange={(v: string) => up({ tax_kind: v })}
            options={opt(['VAT', 'SALES_TAX', 'TABLE_TAX', 'EXEMPT', 'ZERO', 'WITHHOLDING', 'OTHER'])}
          />
        </Field>
        <Field label="RATE %" required>
          <Input type="number" value={f.rate_pct} onChange={(e: any) => up({ rate_pct: e.target.value })} />
        </Field>
        <Field label="NAME" required>
          <Input value={f.name_en} onChange={(e: any) => up({ name_en: e.target.value })} />
        </Field>
        <Field label="NAME (ARABIC)">
          <Input value={f.name_ar} dir="rtl" onChange={(e: any) => up({ name_ar: e.target.value })} />
        </Field>
        <Field label="E-INVOICE TAX TYPE">
          <Input value={f.einvoice_type} onChange={(e: any) => up({ einvoice_type: e.target.value })} />
        </Field>
        <div />
        <Field label="FROM">
          <Input type="date" value={f.effective_from} onChange={(e: any) => up({ effective_from: e.target.value })} />
        </Field>
        <Field label="TO">
          <Input type="date" value={f.effective_to} onChange={(e: any) => up({ effective_to: e.target.value })} />
        </Field>
      </div>
      <Check label="ACTIVE" checked={!!f.active} onChange={v => up({ active: v })} />
    </Drawer>
  )
}
