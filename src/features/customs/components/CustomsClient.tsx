'use client'
// CUSTOMS screen v2 (20 Dec 2026): customs = declarations only.
// ICD (import customs declaration, linked by ACID) and ECD (export customs declaration, linked by UCR).
// Each declaration line links to commercial invoice lines (ops.commercial_invoice_line): ICD -> purchase invoices, ECD -> sales invoices.
// RPCs: fn_cst_home, fn_cst_declaration_get, fn_cst_declaration_save, fn_invoice_get, fn_invoice_save, fn_hs_search, fn_unlocode_search.
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import {
  cstDeclarationGet,
  cstDeclarationSave,
  cstHome,
  hsSearch,
  invoiceGet,
  invoiceSave,
  unlocodeSearch,
} from '../data/customs'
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
} from '@/shared/ui/kit'

type Opt = { value: string; label: string }
const REGIMES: Opt[] = [
  { value: 'HOME_USE', label: 'HOME USE' },
  { value: 'EXPORT', label: 'EXPORT' },
  { value: 'TEMP_ADMISSION', label: 'TEMPORARY ADMISSION' },
  { value: 'FREE_ZONE', label: 'FREE ZONE' },
  { value: 'DRAWBACK', label: 'DRAWBACK' },
  { value: 'TRANSIT', label: 'TRANSIT' },
  { value: 'RE_EXPORT', label: 'RE-EXPORT' },
  { value: 'QIZ', label: 'QIZ' },
]
const TYPES: Opt[] = [
  { value: 'ICD', label: 'ICD · IMPORT CUSTOMS DECLARATION' },
  { value: 'ECD', label: 'ECD · EXPORT CUSTOMS DECLARATION' },
]
const INV_DIRS: Opt[] = [
  { value: 'PURCHASE', label: 'PURCHASE INVOICE' },
  { value: 'SALE', label: 'SALES INVOICE' },
]
const D_STATUS: Opt[] = ['DRAFT', 'LODGED', 'INSPECTION', 'ASSESSED', 'PAID', 'RELEASED', 'CANCELLED'].map(v => ({
  value: v,
  label: v,
}))
const CHANNELS: Opt[] = [
  { value: 'GREEN', label: 'GREEN' },
  { value: 'YELLOW', label: 'YELLOW' },
  { value: 'RED', label: 'RED' },
]
const PREFS: Opt[] = ['NONE', 'EUR1', 'EUR_MED', 'AGADIR', 'COMESA', 'GAFTA', 'QIZ', 'MERCOSUR', 'OTHER'].map(v => ({
  value: v,
  label: v.replace('_', '-'),
}))
const CH_COLOR: Record<string, string> = { GREEN: '#22C55E', YELLOW: '#FBBF24', RED: '#EF4444' }
// Numbers come from the DB as numbers and from the form fields as text.
type Num = number | string | null
const money = (n?: Num) =>
  (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const qty = (n?: Num) => (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })
const dt = (s?: string | null) => (s ? String(s).slice(0, 10) : '')
type Link = {
  invoice_line_id: string
  quantity?: Num
  value?: Num
  invoice_no?: string
  line_no?: number
  description?: string
}
type Line = {
  item_code?: string
  description?: string
  hs_code: string
  hs_desc?: string
  origin_country?: string
  quantity?: Num
  uom?: string
  customs_value?: Num
  preference?: string
  preference_ref?: string
  taxes?: Tax[]
  invoice_links?: Link[]
}
type ILine = {
  id?: string
  item_code?: string
  description?: string
  hs_code?: string
  origin_country?: string
  quantity?: Num
  uom?: string
  unit_price?: Num
  line_value?: Num
  net_kg?: Num
  gross_kg?: Num
}
// cst.declaration_tax
type Tax = { tax_type: string; base?: Num; rate_pct?: Num; amount?: Num; is_estimate?: boolean }
// cst.declaration + its lines (public.fn_cst_declaration_get)
type Dec = {
  id?: string
  shipment_id?: string | null
  acid_id?: string | null
  acid_no?: string | null
  country_code?: string
  direction?: string
  regime?: string
  decl_type?: string | null
  declaration_no?: string | null
  ucr_no?: string | null
  customs_office?: string | null
  broker_org_uid?: string | null
  currency?: string
  fx_rate?: Num
  channel?: string | null
  status?: string
  lodged_at?: string | null
  assessed_at?: string | null
  paid_at?: string | null
  released_at?: string | null
  remark?: string | null
  lines: Line[]
}
// ops.commercial_invoice + its lines (public.fn_invoice_get)
type Inv = {
  id?: string
  direction?: string
  invoice_no?: string
  invoice_date?: string | null
  seller_org_uid?: string | null
  buyer_org_uid?: string | null
  currency?: string
  incoterm?: string | null
  shipment_id?: string | null
  remark?: string | null
  lines: ILine[]
}
// ops.v_invoice_line_pick
type PickLine = ILine & {
  id: string
  direction: string
  invoice_id: string
  invoice_no: string
  invoice_date: string | null
  currency: string
  line_no: number
  declared_qty: Num
}
// public.fn_cst_home
type Home = {
  on: boolean
  acid: {
    id: string
    acid_no: string
    shipment_id: string | null
    shipment_ref: string | null
    status: string
    origin_country: string | null
    valid_until: string | null
  }[]
  declarations: {
    id: string
    shipment_ref: string | null
    direction: string
    regime: string
    decl_type: string | null
    declaration_no: string | null
    acid_no: string | null
    acid_status: string | null
    customs_office: string | null
    currency: string
    channel: string | null
    status: string
    lodged_at: string | null
    released_at: string | null
    lines: number
    customs_value: Num
    duty: Num
    taxes_total: Num
    ucr_no: string | null
  }[]
  invoices: {
    id: string
    direction: string
    invoice_no: string
    invoice_date: string | null
    currency: string
    shipment_id: string | null
    lines: number
    value: Num
  }[]
  invoice_lines: PickLine[]
  shipments: { id: string; reference: string }[]
}

export default function CustomsClient({ companyName }: { companyName: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [home, setHome] = useState<Home | null>(null)
  const [tab, setTab] = useState<'DEC' | 'INV'>('DEC')
  const [dec, setDec] = useState<Dec | null>(null)
  const [inv, setInv] = useState<Inv | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [fromInv, setFromInv] = useState('')
  const [busy, setBusy] = useState(false)
  const [hs, setHs] = useState<Opt[]>([])
  const [ports, setPorts] = useState<Opt[]>([])

  const load = useCallback(async () => {
    const { data, error } = await cstHome(supabase)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setHome(data)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  const shipOpts: Opt[] = (home?.shipments || []).map(s => ({ value: s.id, label: s.reference }))
  const shipRef = (id: string | null) => (home?.shipments || []).find(s => s.id === id)?.reference || ''

  async function findHs(q: string) {
    if (q.replace(/\D/g, '').length < 2 && q.length < 3) return
    const { data } = await hsSearch(supabase, { p_q: q })
    setHs((data || []).map((h: any) => ({ value: h.code, label: `${h.code} · ${h.description || ''}` })))
  }
  async function findPort(q: string) {
    if (q.length < 2) return
    const { data } = await unlocodeSearch(supabase, { p_q: q, p_limit: 20 })
    setPorts(
      (data || []).map((p: any) => ({ value: p.code, label: `${p.code} · ${p.name}, ${p.country_name || p.country}` })),
    )
  }

  // ---------- declarations ----------
  async function openDec(id: string | null, type: 'ICD' | 'ECD' = 'ICD') {
    setOpen(null)
    setFromInv('')
    if (!id) {
      setDec({
        decl_type: type,
        regime: type === 'ECD' ? 'EXPORT' : 'HOME_USE',
        currency: 'USD',
        status: 'DRAFT',
        lines: [{ hs_code: '', preference: 'NONE', invoice_links: [] }],
      })
      return
    }
    const { data, error } = await cstDeclarationGet(supabase, { p_id: id })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setDec(fixDec(data))
  }
  const fixDec = (data: Dec) => ({
    ...data,
    decl_type: data.decl_type || (data.direction === 'EXPORT' ? 'ECD' : 'ICD'),
    lines: (data.lines || []).map(l => ({
      ...l,
      quantity: l.quantity ?? '',
      customs_value: l.customs_value ?? '',
      invoice_links: l.invoice_links || [],
    })),
  })
  async function saveDec() {
    if (!dec) return
    if (!dec.lines?.length) {
      flash('Add at least one line', false)
      return
    }
    setBusy(true)
    const { data, error } = await cstDeclarationSave(supabase, { p: dec })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setDec(fixDec(data))
    flash('Saved. Duty and VAT estimated.')
    load()
  }

  // ---------- invoices ----------
  async function openInv(id: string | null) {
    if (!id) {
      setInv({ direction: 'PURCHASE', currency: 'USD', lines: [{ quantity: '' }] })
      return
    }
    const { data, error } = await invoiceGet(supabase, { p_id: id })
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setInv({ ...data, lines: data.lines || [] })
  }
  async function saveInv() {
    if (!inv) return
    if (!inv.lines?.length) {
      flash('Add at least one line', false)
      return
    }
    setBusy(true)
    const { data, error } = await invoiceSave(supabase, { p: inv })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setInv({ ...data, lines: data.lines || [] })
    flash('Saved')
    load()
  }

  if (!home)
    return (
      <div style={{ padding: '24px 32px' }}>
        <Panel>
          <Empty>LOADING…</Empty>
        </Panel>
        {node}
      </div>
    )
  if (!home.on)
    return (
      <div
        style={{
          padding: '48px 32px',
          fontFamily: "'Poppins',sans-serif",
          color: 'var(--byk-sub)',
          fontSize: 15,
          maxWidth: 560,
          lineHeight: 1.6,
        }}
      >
        Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.
      </div>
    )

  const isEcd = dec?.decl_type === 'ECD'
  const invDir = isEcd ? 'SALE' : 'PURCHASE'
  const pick = (home.invoice_lines || []).filter(v => v.direction === invDir)
  const invPick: Opt[] = (home.invoices || [])
    .filter(i => i.direction === invDir)
    .map(i => ({
      value: i.id,
      label: `${i.invoice_no} · ${dt(i.invoice_date)} · ${i.currency || ''} ${money(i.value)}`,
    }))
  const acids = home.acid || []

  const setD = (k: keyof Dec, v: Dec[keyof Dec]) => setDec(d => d && { ...d, [k]: v })
  const setL = (i: number, k: keyof Line, v: Line[keyof Line]) =>
    setDec(d => d && { ...d, lines: d.lines.map((l: Line, j: number) => (j === i ? { ...l, [k]: v } : l)) })
  const setType = (t: string) =>
    setDec(
      d =>
        d && {
          ...d,
          decl_type: t,
          regime: t === 'ECD' ? 'EXPORT' : 'HOME_USE',
          lines: d.lines.map((l: Line) => ({ ...l, invoice_links: [] })),
        },
    )
  const tax = (l: Line, t: string) => (l.taxes || []).find(x => x.tax_type === t)?.amount
  const fromPick = (v: PickLine): Line => ({
    hs_code: v.hs_code || '',
    item_code: v.item_code || '',
    description: v.description || '',
    origin_country: v.origin_country || '',
    quantity: v.quantity ?? '',
    uom: v.uom || '',
    customs_value: v.line_value ?? '',
    preference: 'NONE',
    invoice_links: [
      {
        invoice_line_id: v.id,
        quantity: v.quantity,
        value: v.line_value,
        invoice_no: v.invoice_no,
        line_no: v.line_no,
        description: v.description,
      },
    ],
  })
  function addFromInvoice(id: string) {
    const rows = pick.filter(v => v.invoice_id === id)
    if (!rows.length) {
      flash('This invoice has no lines', false)
      return
    }
    setDec(
      d =>
        d && {
          ...d,
          lines: [
            ...d.lines.filter((l: Line) => l.hs_code || l.description || (l.invoice_links || []).length),
            ...rows.map(fromPick),
          ],
        },
    )
    setFromInv('')
  }
  function linkTo(i: number, id: string) {
    const v = pick.find(x => x.id === id)
    if (!v) return
    setDec(
      d =>
        d && {
          ...d,
          lines: d.lines.map((l: Line, j: number) => {
            if (j !== i || (l.invoice_links || []).some(k => k.invoice_line_id === id)) return l
            const left = Math.max(0, (Number(v.quantity) || 0) - (Number(v.declared_qty) || 0))
            const n: Line = {
              ...l,
              invoice_links: [
                ...(l.invoice_links || []),
                {
                  invoice_line_id: v.id,
                  quantity: left || v.quantity,
                  value: v.line_value,
                  invoice_no: v.invoice_no,
                  line_no: v.line_no,
                  description: v.description,
                },
              ],
            }
            if (!n.hs_code && v.hs_code) n.hs_code = v.hs_code
            if (!n.description && v.description) n.description = v.description
            if (!n.origin_country && v.origin_country) n.origin_country = v.origin_country
            if (!n.uom && v.uom) n.uom = v.uom
            return n
          }),
        },
    )
  }
  const setK = (i: number, x: number, k: 'quantity' | 'value', val: Num) =>
    setDec(
      d =>
        d && {
          ...d,
          lines: d.lines.map((l: Line, j: number) =>
            j !== i
              ? l
              : { ...l, invoice_links: (l.invoice_links || []).map((q, y) => (y === x ? { ...q, [k]: val } : q)) },
          ),
        },
    )
  const unK = (i: number, x: number) =>
    setDec(
      d =>
        d && {
          ...d,
          lines: d.lines.map((l: Line, j: number) =>
            j !== i ? l : { ...l, invoice_links: (l.invoice_links || []).filter((_, y) => y !== x) },
          ),
        },
    )

  const setI = (k: keyof Inv, v: Inv[keyof Inv]) => setInv(d => d && { ...d, [k]: v })
  const setIL = (i: number, k: keyof ILine, v: ILine[keyof ILine]) =>
    setInv(d => d && { ...d, lines: d.lines.map((l: ILine, j: number) => (j === i ? { ...l, [k]: v } : l)) })
  const lineVal = (l: ILine) =>
    l.line_value !== '' && l.line_value != null
      ? Number(l.line_value)
      : (Number(l.unit_price) || 0) * (Number(l.quantity) || 0)

  const tabBtn = (k: 'DEC' | 'INV', label: string, n: number) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      style={{
        background: 'none',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? C.orange : 'transparent'}`,
        padding: '6px 10px',
        color: tab === k ? C.text : C.muted,
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
      }}
    >
      {label} ({n})
    </button>
  )
  const inp = (v: Num | undefined, on: (s: string) => void, w = 110, ph = '', font = exo) => (
    <input
      value={v ?? ''}
      placeholder={ph}
      onChange={e => on(e.target.value)}
      style={{
        width: w,
        background: C.bg,
        color: C.text,
        border: `1px solid ${C.border}`,
        borderRadius: 6,
        padding: '5px 8px',
        fontFamily: font,
        fontSize: 12,
      }}
    />
  )
  const hsInp = (v: Num | undefined, on: (s: string) => void, title = '') => (
    <input
      list="byk-cst-hs"
      value={v ?? ''}
      title={title}
      onChange={e => {
        on(e.target.value.replace(/[^0-9]/g, ''))
        findHs(e.target.value)
      }}
      style={{
        width: 110,
        background: C.bg,
        color: C.text,
        border: `1px solid ${C.border}`,
        borderRadius: 6,
        padding: '5px 8px',
        fontFamily: mono,
        fontSize: 12,
      }}
    />
  )
  const selStyle = {
    background: C.bg,
    color: C.text,
    border: `1px solid ${C.border}`,
    borderRadius: 6,
    padding: '5px 6px',
    fontFamily: exo,
    fontSize: 12,
  }
  const numTd = { fontFamily: mono, fontSize: 12, textAlign: 'right' as const }

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={companyName.toUpperCase()}
        title="CUSTOMS"
        sub="IMPORT AND EXPORT CUSTOMS DECLARATIONS"
        right={
          tab === 'DEC' ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn onClick={() => openDec(null, 'ICD')}>+ NEW ICD</Btn>
              <Btn onClick={() => openDec(null, 'ECD')}>+ NEW ECD</Btn>
            </div>
          ) : (
            <Btn onClick={() => openInv(null)}>+ NEW INVOICE</Btn>
          )
        }
      />
      <Panel>
        <div style={{ padding: 12, borderBottom: `1px solid ${C.border}`, display: 'flex', gap: 4 }}>
          {tabBtn('DEC', 'DECLARATIONS', home.declarations.length)}
          {tabBtn('INV', 'COMMERCIAL INVOICES', (home.invoices || []).length)}
        </div>
        {tab === 'DEC' ? (
          home.declarations.length === 0 ? (
            <Empty>NO DECLARATIONS YET</Empty>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    {[
                      'TYPE',
                      'DECLARATION NO',
                      'ACID / UCR',
                      'SHIPMENT',
                      'REGIME',
                      'CHANNEL',
                      'STATUS',
                      'CUSTOMS VALUE',
                      'DUTY',
                      'TAXES TOTAL',
                    ].map(h => (
                      <Th key={h}>{h}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {home.declarations.map(d => (
                    <tr key={d.id} onClick={() => openDec(d.id)} style={{ cursor: 'pointer' }}>
                      <Td>
                        <Badge color={d.decl_type === 'ECD' ? C.blue : C.orange}>
                          {d.decl_type || (d.direction === 'EXPORT' ? 'ECD' : 'ICD')}
                        </Badge>
                      </Td>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>{d.declaration_no || '—'}</Td>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>
                        {d.decl_type === 'ECD' ? d.ucr_no || '' : d.acid_no || ''}
                      </Td>
                      <Td>{d.shipment_ref || ''}</Td>
                      <Td>{REGIMES.find(r => r.value === d.regime)?.label || d.regime}</Td>
                      <Td>{d.channel && <Badge color={CH_COLOR[d.channel]}>{d.channel}</Badge>}</Td>
                      <Td>{d.status}</Td>
                      <Td style={numTd}>
                        {d.currency} {money(d.customs_value)}
                      </Td>
                      <Td style={numTd}>{money(d.duty)}</Td>
                      <Td style={numTd}>{money(d.taxes_total)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (home.invoices || []).length === 0 ? (
          <Empty>NO COMMERCIAL INVOICES YET</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {['INVOICE NO', 'TYPE', 'DATE', 'SHIPMENT', 'LINES', 'VALUE'].map(h => (
                    <Th key={h}>{h}</Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {home.invoices.map(i => (
                  <tr key={i.id} onClick={() => openInv(i.id)} style={{ cursor: 'pointer' }}>
                    <Td style={{ fontFamily: mono, fontSize: 12 }}>{i.invoice_no}</Td>
                    <Td>
                      <Badge color={i.direction === 'SALE' ? C.blue : C.orange}>
                        {i.direction === 'SALE' ? 'SALES INVOICE' : 'PURCHASE INVOICE'}
                      </Badge>
                    </Td>
                    <Td>{dt(i.invoice_date)}</Td>
                    <Td>{shipRef(i.shipment_id)}</Td>
                    <Td style={numTd}>{i.lines}</Td>
                    <Td style={numTd}>
                      {i.currency || ''} {money(i.value)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <datalist id="byk-cst-hs">
        {hs.map(h => (
          <option key={h.value} value={h.value}>
            {h.label}
          </option>
        ))}
      </datalist>

      <Drawer
        open={!!dec}
        onClose={() => setDec(null)}
        kicker={isEcd ? 'EXPORT CUSTOMS DECLARATION' : 'IMPORT CUSTOMS DECLARATION'}
        title={`${dec?.decl_type || 'ICD'} · ${dec?.declaration_no || (dec?.id ? 'DRAFT' : 'NEW')}`}
        width={980}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setDec(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy} onClick={saveDec}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {dec && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
              <Field label="TYPE" required>
                <Select value={dec.decl_type || ''} onChange={setType} options={TYPES} />
              </Field>
              {isEcd ? (
                <Field label="UCR NO">
                  <Input
                    value={dec.ucr_no || ''}
                    placeholder="Unique Consignment Reference"
                    onChange={e => setD('ucr_no', e.target.value.toUpperCase())}
                  />
                </Field>
              ) : (
                <Field label="ACID NO">
                  <Input
                    list="byk-cst-acid"
                    value={dec.acid_no || ''}
                    maxLength={19}
                    placeholder="19 digits"
                    onChange={e => {
                      setD('acid_no', e.target.value.replace(/\D/g, ''))
                      setD('acid_id', null)
                    }}
                  />
                  <datalist id="byk-cst-acid">
                    {acids.map(a => (
                      <option key={a.id} value={a.acid_no}>{`${a.acid_no} · ${a.shipment_ref || ''}`}</option>
                    ))}
                  </datalist>
                </Field>
              )}
              <Field label="DECLARATION NO">
                <Input value={dec.declaration_no || ''} onChange={e => setD('declaration_no', e.target.value)} />
              </Field>
              <Field label="REGIME" required>
                <Select value={dec.regime || ''} onChange={(v: string) => setD('regime', v)} options={REGIMES} />
              </Field>
              <Field label="STATUS">
                <Select value={dec.status || ''} onChange={(v: string) => setD('status', v)} options={D_STATUS} />
              </Field>
              <Field label="SHIPMENT">
                <Select
                  value={dec.shipment_id || ''}
                  onChange={(v: string) => setD('shipment_id', v)}
                  placeholder="None"
                  options={shipOpts}
                />
              </Field>
              <Field label="CUSTOMS OFFICE">
                <Input
                  list="byk-cst-ports"
                  value={dec.customs_office || ''}
                  placeholder="EGALY"
                  onChange={e => {
                    setD('customs_office', e.target.value.toUpperCase().split(' ')[0])
                    findPort(e.target.value)
                  }}
                />
                <datalist id="byk-cst-ports">
                  {ports.map(p => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </datalist>
              </Field>
              <Field label="CURRENCY">
                <Input
                  value={dec.currency || ''}
                  maxLength={3}
                  onChange={e => setD('currency', e.target.value.toUpperCase())}
                />
              </Field>
              <Field label="EXCHANGE RATE">
                <Input value={dec.fx_rate ?? ''} onChange={e => setD('fx_rate', e.target.value)} />
              </Field>
              <Field label="CHANNEL">
                <Select
                  value={dec.channel || ''}
                  onChange={(v: string) => setD('channel', v)}
                  placeholder="—"
                  options={CHANNELS}
                />
              </Field>
              <Field label="LODGED">
                <Input type="date" value={dt(dec.lodged_at)} onChange={e => setD('lodged_at', e.target.value)} />
              </Field>
              <Field label="RELEASED">
                <Input type="date" value={dt(dec.released_at)} onChange={e => setD('released_at', e.target.value)} />
              </Field>
            </div>
            <Field label="REMARK">
              <Input value={dec.remark || ''} onChange={e => setD('remark', e.target.value)} />
            </Field>
            <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, margin: '4px 0 0', lineHeight: 1.6 }}>
              {isEcd
                ? 'An ECD is linked by its UCR and its lines link to sales invoice lines.'
                : 'An ICD is linked by its ACID and its lines link to purchase invoice lines.'}{' '}
              {'A declaration can be saved as a draft without it; it is needed before the status moves on from DRAFT.'}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '16px 0 8px' }}>
              <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, flex: 1 }}>LINES</span>
              <select
                value={fromInv}
                onChange={e => {
                  setFromInv(e.target.value)
                  if (e.target.value) addFromInvoice(e.target.value)
                }}
                style={selStyle}
              >
                <option value="">
                  {isEcd ? 'Add lines from a sales invoice…' : 'Add lines from a purchase invoice…'}
                </option>
                {invPick.map(o => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    {[
                      '#',
                      'HS CODE',
                      'DESCRIPTION',
                      'ORIGIN',
                      'QTY',
                      'UNIT',
                      'CUSTOMS VALUE',
                      'PREFERENCE',
                      'INVOICE LINES',
                      'DUTY',
                      'VAT',
                      '',
                    ].map(h => (
                      <Th key={h}>{h}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dec.lines.map((l: Line, i: number) => (
                    <Fragment key={i}>
                      <tr>
                        <Td style={{ fontFamily: mono, fontSize: 12 }}>{i + 1}</Td>
                        <Td>{hsInp(l.hs_code, v => setL(i, 'hs_code', v), l.hs_desc || '')}</Td>
                        <Td>{inp(l.description, v => setL(i, 'description', v), 170)}</Td>
                        <Td>
                          {inp(l.origin_country, v => setL(i, 'origin_country', v.toUpperCase().slice(0, 2)), 46, 'CN')}
                        </Td>
                        <Td>{inp(l.quantity, v => setL(i, 'quantity', v), 70)}</Td>
                        <Td>{inp(l.uom, v => setL(i, 'uom', v.toUpperCase()), 56, 'KGM')}</Td>
                        <Td>{inp(l.customs_value, v => setL(i, 'customs_value', v), 100)}</Td>
                        <Td>
                          <select
                            value={l.preference || 'NONE'}
                            onChange={e => setL(i, 'preference', e.target.value)}
                            style={selStyle}
                          >
                            {PREFS.map(p => (
                              <option key={p.value} value={p.value}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </Td>
                        <Td>
                          <Btn
                            small
                            variant="ghost"
                            color={(l.invoice_links || []).length ? C.green : C.blue}
                            onClick={() => setOpen(open === i ? null : i)}
                          >
                            {(l.invoice_links || []).length ? `🔗 ${(l.invoice_links || []).length}` : '+ LINK'}
                          </Btn>
                        </Td>
                        <Td style={numTd}>{tax(l, 'DUTY') != null ? money(tax(l, 'DUTY')) : ''}</Td>
                        <Td style={numTd}>{tax(l, 'VAT') != null ? money(tax(l, 'VAT')) : ''}</Td>
                        <Td>
                          <Btn
                            small
                            variant="ghost"
                            color={C.red}
                            onClick={() => {
                              setOpen(null)
                              setDec(d => d && { ...d, lines: d.lines.filter((_, j) => j !== i) })
                            }}
                          >
                            ✕
                          </Btn>
                        </Td>
                      </tr>
                      {open === i && (
                        <tr>
                          <td
                            colSpan={12}
                            style={{
                              padding: '6px 10px 12px 34px',
                              background: C.bg,
                              borderBottom: `1px solid ${C.border}`,
                            }}
                          >
                            <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginBottom: 6 }}>
                              {isEcd ? 'LINKED SALES INVOICE LINES' : 'LINKED PURCHASE INVOICE LINES'}
                            </div>
                            {(l.invoice_links || []).length === 0 && (
                              <div style={{ fontFamily: exo, fontSize: 12, color: C.muted, marginBottom: 6 }}>
                                No invoice lines linked yet.
                              </div>
                            )}
                            {(l.invoice_links || []).map((k, x) => (
                              <div
                                key={k.invoice_line_id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  marginBottom: 4,
                                  fontFamily: exo,
                                  fontSize: 12,
                                  color: C.text,
                                }}
                              >
                                <span style={{ fontFamily: mono, minWidth: 150 }}>
                                  {k.invoice_no} / {k.line_no}
                                </span>
                                <span style={{ flex: 1, color: C.muted }}>{k.description || ''}</span>
                                <span style={{ color: C.faint }}>QTY</span>
                                {inp(k.quantity, v => setK(i, x, 'quantity', v), 70, '', mono)}
                                <span style={{ color: C.faint }}>VALUE</span>
                                {inp(k.value, v => setK(i, x, 'value', v), 90, '', mono)}
                                <Btn small variant="ghost" color={C.red} onClick={() => unK(i, x)}>
                                  ✕
                                </Btn>
                              </div>
                            ))}
                            <select
                              value=""
                              onChange={e => linkTo(i, e.target.value)}
                              style={{ ...selStyle, marginTop: 4, maxWidth: 640 }}
                            >
                              <option value="">
                                {pick.length
                                  ? '+ Link an invoice line…'
                                  : isEcd
                                    ? 'No sales invoices yet: add one in COMMERCIAL INVOICES'
                                    : 'No purchase invoices yet: add one in COMMERCIAL INVOICES'}
                              </option>
                              {pick
                                .filter(v => !(l.invoice_links || []).some(k => k.invoice_line_id === v.id))
                                .map(v => (
                                  <option
                                    key={v.id}
                                    value={v.id}
                                  >{`${v.invoice_no} / ${v.line_no} · ${v.hs_code || ''} · ${v.description || v.item_code || ''} · ${qty(v.quantity)} ${v.uom || ''} (${qty(v.declared_qty)} declared)`}</option>
                                ))}
                            </select>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ marginTop: 10 }}>
              <Btn
                small
                variant="ghost"
                color={C.blue}
                onClick={() =>
                  setDec(
                    d =>
                      d && {
                        ...d,
                        lines: [...d.lines, { hs_code: '', preference: 'NONE', invoice_links: [] }],
                      },
                  )
                }
              >
                + ADD LINE
              </Btn>
            </div>
            <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 12, lineHeight: 1.6 }}>
              Duty and VAT are estimates: duty comes from the organization's own rate for the HS code, then the country
              tariff; preference certificates (EUR.1, Agadir, QIZ…) count as zero duty; VAT is 14% of value plus duty.
            </div>
          </>
        )}
      </Drawer>

      <Drawer
        open={!!inv}
        onClose={() => setInv(null)}
        kicker="COMMERCIAL INVOICE"
        title={inv?.invoice_no || 'NEW'}
        width={980}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <Btn variant="ghost" color={C.muted} onClick={() => setInv(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy} onClick={saveInv}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        {inv && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
              <Field label="TYPE" required>
                <Select value={inv.direction || ''} onChange={(v: string) => setI('direction', v)} options={INV_DIRS} />
              </Field>
              <Field label="INVOICE NO" required>
                <Input value={inv.invoice_no || ''} onChange={e => setI('invoice_no', e.target.value)} />
              </Field>
              <Field label="INVOICE DATE">
                <Input type="date" value={dt(inv.invoice_date)} onChange={e => setI('invoice_date', e.target.value)} />
              </Field>
              <Field label="CURRENCY">
                <Input
                  value={inv.currency || ''}
                  maxLength={3}
                  onChange={e => setI('currency', e.target.value.toUpperCase())}
                />
              </Field>
              <Field label="INCOTERM">
                <Input
                  value={inv.incoterm || ''}
                  maxLength={3}
                  placeholder="FOB"
                  onChange={e => setI('incoterm', e.target.value.toUpperCase())}
                />
              </Field>
              <Field label="SHIPMENT">
                <Select
                  value={inv.shipment_id || ''}
                  onChange={(v: string) => setI('shipment_id', v)}
                  placeholder="None"
                  options={shipOpts}
                />
              </Field>
            </div>
            <Field label="REMARK">
              <Input value={inv.remark || ''} onChange={e => setI('remark', e.target.value)} />
            </Field>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, margin: '16px 0 8px' }}>LINES</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    {[
                      '#',
                      'ITEM CODE',
                      'DESCRIPTION',
                      'HS CODE',
                      'ORIGIN',
                      'QTY',
                      'UNIT',
                      'UNIT PRICE',
                      'LINE VALUE',
                      'NET KG',
                      'GROSS KG',
                      '',
                    ].map(h => (
                      <Th key={h}>{h}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {inv.lines.map((l: ILine, i: number) => (
                    <tr key={l.id || 'n' + i}>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>{i + 1}</Td>
                      <Td>{inp(l.item_code, v => setIL(i, 'item_code', v), 90, '', mono)}</Td>
                      <Td>{inp(l.description, v => setIL(i, 'description', v), 170)}</Td>
                      <Td>{hsInp(l.hs_code, v => setIL(i, 'hs_code', v))}</Td>
                      <Td>
                        {inp(l.origin_country, v => setIL(i, 'origin_country', v.toUpperCase().slice(0, 2)), 46, 'CN')}
                      </Td>
                      <Td>{inp(l.quantity, v => setIL(i, 'quantity', v), 70)}</Td>
                      <Td>{inp(l.uom, v => setIL(i, 'uom', v.toUpperCase()), 56, 'PCE')}</Td>
                      <Td>{inp(l.unit_price, v => setIL(i, 'unit_price', v), 80)}</Td>
                      <Td>
                        {inp(
                          l.line_value,
                          v => setIL(i, 'line_value', v),
                          90,
                          money(lineVal({ ...l, line_value: '' })),
                        )}
                      </Td>
                      <Td>{inp(l.net_kg, v => setIL(i, 'net_kg', v), 64)}</Td>
                      <Td>{inp(l.gross_kg, v => setIL(i, 'gross_kg', v), 64)}</Td>
                      <Td>
                        <Btn
                          small
                          variant="ghost"
                          color={C.red}
                          onClick={() => setInv(d => d && { ...d, lines: d.lines.filter((_, j) => j !== i) })}
                        >
                          ✕
                        </Btn>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', marginTop: 10 }}>
              <Btn
                small
                variant="ghost"
                color={C.blue}
                onClick={() => setInv(d => d && { ...d, lines: [...d.lines, { quantity: '' }] })}
              >
                + ADD LINE
              </Btn>
              <span style={{ flex: 1 }} />
              <span style={{ fontFamily: mono, fontSize: 12, color: C.text }}>
                TOTAL {inv.currency || ''} {money(inv.lines.reduce((s: number, l: ILine) => s + lineVal(l), 0))}
              </span>
            </div>
            <div style={{ fontFamily: exo, fontSize: 12, color: C.faint, marginTop: 12, lineHeight: 1.6 }}>
              Purchase invoice lines link to import declarations (ICD); sales invoice lines link to export declarations
              (ECD). A line that a declaration links to cannot be removed.
            </div>
          </>
        )}
      </Drawer>
      {node}
    </div>
  )
}
