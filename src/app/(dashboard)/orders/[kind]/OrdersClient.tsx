'use client'
import { errorText } from '@/lib/format'
import CurrencySelect from '@/components/ui/CurrencySelect'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { lastGet, lastPut } from '@/lib/lastSeen'
import { Btn, C, Drawer, Empty, Field, Input, PageHeader, exo, mono, useToast } from '@/components/ui/kit'
import {
  KIND_LABEL,
  buildOrderWorkbook,
  parseOrderWorkbook,
  saveBlob,
  type OrderKind,
  type ParsedOrder,
} from '@/lib/orders-excel'
import { fileToChunks, ordersToCsv, rowsToOrders, type AiRow, type Chunk } from '@/lib/orders-bulk'
import { parseCsv, type ApplyResult } from '@/lib/orders-mapping'
import ImportMapper from '@/components/orders/ImportMapper'
import { useOrderEntryMode, OrderEntryNote } from '@/components/orders/OrderEntry'
import ItemCell, { isMissingItem } from '@/components/orders/ItemCell'
import CompanyColumnsButton, {
  CompanyCellInput,
  CompanyFields,
  CompanyValues,
  blankV,
  useCompanyCols,
} from '@/components/master/CompanyColumns'
import { PlusBox } from '@/components/ui/Collapse'
import {
  LinkCompare,
  LinkPicker,
  tagStyle,
  theirLabel,
  type LinkInfo,
  type SharedOrder,
} from '@/components/orders/OrderLinks'
import { companyMap } from '@/lib/companies'

type Opt = { code: string; name: string }
/** A Master Data partner. id is its stakeholder link, empty until the partner is first used. */
type Party = {
  id: string
  key: string
  active: boolean
  name: string
  tax_id: string
  country_code: string
  category: string
  verified: boolean
  approval: 'approved' | 'pending' | 'rejected'
  requested_by?: string | null
  requested_at?: string | null
}
type Line = {
  line_no: number
  item_code: string
  description_ar: string
  description_en: string
  uom: string
  qty: number
  hs_code: string
  unit_price: number
  total_price?: number
  line_key?: string
  extra?: Record<string, any>
}
type Order = {
  id: string
  tenant_id: string
  stakeholder_id: string
  order_no: string
  order_date: string
  incoterm: string | null
  currency: string | null
  status: 'open' | 'awaiting_approval' | 'party_rejected' | 'cancelled'
  notes: string | null
  created_at: string
  stakeholders: { name: string; tax_id: string | null; country_code: string | null } | null
  lines: Line[]
  entry_source?: string | null
  extra?: Record<string, unknown> | null
  party_company_id?: string | null
}
const STATUS: Record<Order['status'], { label: string; color: string }> = {
  open: { label: 'OPEN', color: C.green },
  awaiting_approval: { label: 'PARTNER AWAITING APPROVAL', color: C.amber },
  party_rejected: { label: 'PARTNER REJECTED', color: C.red },
  cancelled: { label: 'CANCELLED', color: 'var(--byk-dim2)' },
}
const CATEGORIES = ['VENDOR', 'CLIENT', 'BROKER', 'FREIGHT_2PL', 'FREIGHT_3PL', 'PORT_AUTHORITY', 'GOVERNMENT', 'OTHER']
const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const qtyFmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 4 })
const today = () => new Date().toISOString().slice(0, 10)
const blankLine = (n: number): Line => ({
  line_no: n,
  item_code: '',
  description_ar: '',
  description_en: '',
  uom: '',
  qty: 0,
  hs_code: '',
  unit_price: 0,
})

export default function OrdersClient({
  kind,
  canEdit,
  isManager,
  isPlatform,
  myCompany,
  companyName,
  companies,
  incoterms,
  uoms,
}: {
  kind: OrderKind
  canEdit: boolean
  isManager: boolean
  isPlatform: boolean
  myCompany: string
  companyName: string
  companies: { id: string; name: string; tax_id: string }[]
  incoterms: Opt[]
  uoms: Opt[]
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const L = KIND_LABEL[kind]
  const ht = kind === 'PO' ? 'purchase_orders' : 'sales_orders'
  const lt = kind === 'PO' ? 'purchase_order_lines' : 'sales_order_lines'

  // Platform admins pick the company they are working for; everyone else works in their own
  const [company, setCompany] = useState<string>(isPlatform ? '' : myCompany)
  const [headCols, reloadHead] = useCompanyCols(supabase, kind, company)
  const [lineCols, reloadLine] = useCompanyCols(supabase, kind + '_LINE', company)
  const [orders, setOrders] = useState<Order[]>([])
  const [parties, setParties] = useState<Party[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'' | Order['status']>('')
  const [originFilter, setOriginFilter] = useState<string>('')
  const [openRow, setOpenRow] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Orders other companies on the portal made with this company, and links between orders
  const [shared, setShared] = useState<SharedOrder[]>([])
  const [links, setLinks] = useState<LinkInfo[]>([])
  const [src, setSrc] = useState<'all' | 'ours' | 'shared'>('all')
  const [linking, setLinking] = useState<SharedOrder | null>(null)
  const T = theirLabel(kind)

  const loadLinks = useCallback(async () => {
    if (!company || company !== myCompany) {
      setShared([])
      setLinks([])
      return
    }
    const [s, k] = await Promise.all([
      supabase.rpc('fn_shared_orders', { p_kind: kind }),
      supabase.rpc('fn_order_links_mine', { p_kind: kind }),
    ])
    if (s.error) flash(s.error.message, false)
    setShared((s.data || []) as SharedOrder[])
    setLinks((k.data || []) as LinkInfo[])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company, kind, myCompany])
  useEffect(() => {
    loadLinks()
  }, [loadLinks])

  const load = useCallback(async () => {
    // show the list seen last time at once, then reload it
    const lk = `orders:${kind}:${company || 'all'}`
    const seen = await lastGet<{ orders: Order[]; parties: Party[] }>(supabase, lk)
    if (seen) {
      setOrders(seen.orders)
      setParties(seen.parties)
      setLoading(false)
    } else setLoading(true)
    let oq = supabase
      .from(ht)
      .select(
        `id,tenant_id,stakeholder_id,order_no,order_date,incoterm,currency,status,notes,created_at,entry_source,extra,party_company_id,lines:${lt}(line_no,item_code,description_ar,description_en,uom,qty,hs_code,unit_price,total_price,line_key,extra)`,
      )
      .order('order_date', { ascending: false })
      .order('order_no')
      .limit(1000)
    if (company) oq = oq.eq('tenant_id', company)
    const [o, p] = await Promise.all([
      oq,
      company ? supabase.rpc('fn_partner_list_v2', { p_company: company }) : Promise.resolve({ data: [] }),
    ])
    if (o.error) flash(o.error.message, false)
    const orderRows = (o.data || []) as unknown as (Omit<Order, 'stakeholders'> & { party_company_id: string | null })[]
    const partyCos = await companyMap(
      supabase,
      orderRows.map(x => x.party_company_id),
    )
    const nextOrders: Order[] = orderRows.map(x => ({
      ...x,
      stakeholders: partyCos.get(x.party_company_id || '') || null,
      lines: (x.lines || []).sort((a: Line, b: Line) => a.line_no - b.line_no),
    }))
    setOrders(nextOrders)
    if ('error' in p && p.error) flash(p.error.message, false)
    // Master Data PARTNERS: a partner not used yet counts as approved and verified
    const nextParties: Party[] = (((p as any).data || []) as any[]).map(x => ({
      id: x.stakeholder_id || '',
      key: x.key,
      active: x.active !== false,
      name: x.name,
      tax_id: x.tax_id || '',
      country_code: x.country || 'EG',
      category: x.type || '',
      verified: x.stakeholder_id ? x.verified !== false : true,
      approval: x.approval || 'approved',
      requested_by: x.requested_by,
      requested_at: x.requested_at,
    }))
    setParties(nextParties)
    setLoading(false)
    if (!(o as any).error && !(p as any).error) lastPut(supabase, lk, { orders: nextOrders, parties: nextParties })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company, ht, lt, kind])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('q')
    if (v) setQ(v)
  }, [])

  const companyLabel = (id: string) => (id === myCompany ? companyName : companies.find(c => c.id === id)?.name || '')
  const totalOf = (o: { lines: Line[] }) =>
    o.lines.reduce((s, l) => s + (l.total_price ?? Math.round(l.qty * l.unit_price * 100) / 100), 0)
  const needle = q.trim().toLowerCase()
  const shown = orders.filter(
    o =>
      (!originFilter || (originFilter === 'NONE' ? !o.entry_source : o.entry_source === originFilter)) &&
      src !== 'shared' &&
      (!status || o.status === status) &&
      (!needle ||
        [
          o.order_no,
          o.stakeholders?.name,
          o.stakeholders?.tax_id,
          o.incoterm,
          ...o.lines.map(l => `${l.item_code} ${l.description_en} ${l.description_ar} ${l.hs_code}`),
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle)),
  )
  const shownShared =
    src === 'ours'
      ? []
      : shared.filter(
          o =>
            (!status || o.status === status) &&
            (!needle ||
              [
                o.order_no,
                o.company,
                o.company_tax,
                o.incoterm,
                ...o.lines.map(l => `${l.item_code} ${l.description_en}`),
              ]
                .join(' ')
                .toLowerCase()
                .includes(needle)),
        )
  const linksOf = (orderId: string) => links.filter(k => k.order_id === orderId)
  const pending = parties.filter(p => p.approval === 'pending')
  const editable = canEdit && !!company
  const entryMode = useOrderEntryMode(company, kind)
  const bulk = isManager && !!company
  const temps = parties.filter(p => !p.verified && p.approval !== 'rejected')

  // ---------- Editor ----------
  type Draft = {
    id?: string
    stakeholder_id: string
    partner_key?: string
    order_no: string
    order_date: string
    incoterm: string
    currency: string
    notes: string
    extra?: Record<string, any>
    lines: Line[]
  }
  const [draft, setDraft] = useState<Draft | null>(null)
  const [newParty, setNewParty] = useState<{ name: string; tax_id: string; country: string; category: string } | null>(
    null,
  )

  const partyLabel = (p: Party) => `${p.name}${p.tax_id ? ` · ${p.tax_id}` : ''} · ${p.key}`
  const [partyText, setPartyText] = useState('')
  const pickParty = (text: string) => {
    setPartyText(text)
    const p = parties.find(x => partyLabel(x) === text)
    setDraft(d => d && { ...d, stakeholder_id: p?.id || '', partner_key: p?.key || '' })
  }
  const startNew = () => {
    setNewParty(null)
    setPartyText('')
    setDraft({
      stakeholder_id: '',
      order_no: '',
      order_date: today(),
      incoterm: '',
      currency: '',
      notes: '',
      lines: [blankLine(1)],
    })
  }
  const startEdit = (o: Order) => {
    setNewParty(null)
    const sp = parties.find(x => x.id === o.stakeholder_id)
    setPartyText(sp ? partyLabel(sp) : o.stakeholders?.name || '')
    setDraft({
      id: o.id,
      stakeholder_id: o.stakeholder_id,
      order_no: o.order_no,
      order_date: o.order_date,
      incoterm: o.incoterm || '',
      currency: o.currency || '',
      notes: o.notes || '',
      extra: o.extra || {},
      lines: o.lines.map(l => ({
        ...l,
        description_ar: l.description_ar || '',
        description_en: l.description_en || '',
        hs_code: l.hs_code || '',
      })),
    })
  }
  const setLine = (i: number, patch: Partial<Line>) =>
    setDraft(d => d && { ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  const addLine = () =>
    setDraft(d => d && { ...d, lines: [...d.lines, blankLine(Math.max(0, ...d.lines.map(l => l.line_no)) + 1)] })
  const removeLine = (i: number) => setDraft(d => d && { ...d, lines: d.lines.filter((_, j) => j !== i) })

  async function saveDraft() {
    if (!draft) return
    const problems: string[] = []
    if (!draft.stakeholder_id && !draft.partner_key && !newParty) problems.push('choose a partner from the list')
    if (newParty && (!newParty.name.trim() || !newParty.tax_id.trim()))
      problems.push('give the new partner a name and tax ID')
    if (!draft.order_no.trim()) problems.push('order number')
    if (!draft.order_date) problems.push('order date')
    draft.lines.forEach(l => {
      if (
        !l.item_code.trim() ||
        !(l.description_ar.trim() || l.description_en.trim()) ||
        !l.uom ||
        !(l.qty > 0) ||
        !(l.unit_price >= 0)
      )
        problems.push(`item ${l.line_no}`)
    })
    if (!draft.lines.length) problems.push('at least one item')
    headCols.filter(c => c.is_required && blankV(draft.extra?.[c.col_key])).forEach(c => problems.push(c.label))
    draft.lines.forEach(l =>
      lineCols
        .filter(c => c.is_required && blankV(l.extra?.[c.col_key]))
        .forEach(c => problems.push(`item ${l.line_no} ${c.label}`)),
    )
    if (problems.length) {
      flash(`Check: ${problems.join(', ')}`, false)
      return
    }
    if (draft.lines.some(l => l.item_code.trim() && isMissingItem(l.item_code))) {
      flash('Some item codes are not in items. Pick an item from the list or use + NEW ITEM.', false)
      return
    }
    setBusy(true)
    const payload = [
      {
        id: draft.id,
        stakeholder_id: newParty ? undefined : draft.stakeholder_id || undefined,
        partner_key: newParty || draft.stakeholder_id ? undefined : draft.partner_key,
        stakeholder: newParty
          ? { name: newParty.name, tax_id: newParty.tax_id, country: newParty.country, category: newParty.category }
          : undefined,
        order_no: draft.order_no,
        order_date: draft.order_date,
        incoterm: draft.incoterm,
        currency: draft.currency,
        notes: draft.notes,
        extra: draft.extra || {},
        lines: draft.lines,
      },
    ]
    const { error } = await supabase.rpc('fn_save_orders', { p_kind: kind, p_orders: payload, p_company: company })
    setBusy(false)
    if (error) {
      flash(error.message, false)
      return
    }
    flash(
      newParty && !isManager
        ? `${L.one} saved. The new partner is waiting for the Logistics Manager's approval`
        : `${L.one} ${draft.order_no} saved`,
    )
    setDraft(null)
    setNewParty(null)
    load()
  }

  async function unlink(id: string) {
    setBusy(true)
    const { error } = await supabase.rpc('fn_order_unlink', { p_link: id })
    setBusy(false)
    if (error) {
      flash(error.message, false)
      return
    }
    flash('Link removed')
    loadLinks()
  }
  const [rejecting, setRejecting] = useState<{ k: LinkInfo; note: string } | null>(null)
  const rejectLink = (k: LinkInfo) => setRejecting({ k, note: '' })
  async function confirmReject() {
    if (!rejecting) return
    setBusy(true)
    const { error } = await supabase.rpc('fn_order_link_reject', { p_link: rejecting.k.id, p_note: rejecting.note })
    setBusy(false)
    if (error) {
      flash(error.message, false)
      return
    }
    flash(`${rejecting.k.company} will see that the link was rejected`)
    setRejecting(null)
    loadLinks()
  }

  async function cancelOrder(o: Order, cancel: boolean) {
    setBusy(true)
    const { error } = await supabase.rpc('fn_set_order_cancelled', { p_kind: kind, p_id: o.id, p_cancel: cancel })
    setBusy(false)
    if (error) flash(error.message, false)
    else {
      flash(cancel ? `${o.order_no} cancelled` : `${o.order_no} reopened`)
      load()
    }
  }

  async function decide(p: Party, approve: boolean) {
    setBusy(true)
    const { error } = await supabase.rpc('fn_decide_stakeholder', {
      p_stakeholder: p.id,
      p_approve: approve,
      p_note: null,
      p_company: company,
    })
    setBusy(false)
    if (error) flash(error.message, false)
    else {
      flash(approve ? `${p.name} approved` : `${p.name} rejected`)
      load()
    }
  }

  // ---------- Excel, CSV and any-format upload ----------
  const fileRef = useRef<HTMLInputElement>(null)
  type Stats = ApplyResult['stats']
  const [preview, setPreview] = useState<{
    orders: ParsedOrder[]
    problems: string[]
    notes: string[]
    file: string
    ai: boolean
    stats?: Stats
    failures?: string[]
  } | null>(null)
  const [onExisting, setOnExisting] = useState<'skip' | 'update'>('skip')
  const [onlyProblems, setOnlyProblems] = useState(false)
  const [mapper, setMapper] = useState<{ rows: string[][]; fileName: string; note?: string } | null>(null)
  const [reading, setReading] = useState<string>('')
  const normTax = (t: string) => t.replace(/[^0-9a-z]/gi, '').toUpperCase()

  async function downloadForm() {
    try {
      saveBlob(
        await buildOrderWorkbook(
          kind,
          incoterms.map(i => i.code),
          uoms.map(u => u.code),
        ),
        `${L.file}_Form.xlsx`,
      )
    } catch (e) {
      flash(`Could not build the form: ${errorText(e)}`, false)
    }
  }
  const exportRows = () =>
    shown.map(o => ({
      ...o,
      notes: o.notes || '',
      incoterm: o.incoterm || '',
      currency: o.currency || '',
      stakeholder_tax: o.stakeholders?.tax_id || '',
      stakeholder_name: o.stakeholders?.name || '',
      stakeholder_country: o.stakeholders?.country_code || '',
      lines: o.lines.map(l => ({
        ...l,
        description_ar: l.description_ar || '',
        description_en: l.description_en || '',
        hs_code: l.hs_code || '',
      })),
    }))
  async function exportShown(format: 'xlsx' | 'csv') {
    try {
      const name = `${L.file}${company ? `_${companyLabel(company).replace(/\W+/g, '_')}` : ''}_${today()}`
      if (format === 'csv') saveBlob(ordersToCsv(kind, exportRows()), `${name}.csv`)
      else
        saveBlob(
          await buildOrderWorkbook(
            kind,
            incoterms.map(i => i.code),
            uoms.map(u => u.code),
            exportRows(),
          ),
          `${name}.xlsx`,
        )
    } catch (e) {
      flash(`Could not export: ${errorText(e)}`, false)
    }
  }

  /** Checks every order and matches stakeholders the company already has. */
  function validate(list: ParsedOrder[]): ParsedOrder[] {
    // Match against every Master Data partner; active partners and linked stakeholders win ties
    const ranked = [...parties].sort((a, b) => Number(b.active) - Number(a.active) || Number(!!b.id) - Number(!!a.id))
    const byTax = new Map<string, Party>(),
      byName = new Map<string, Party>()
    for (const p of ranked) {
      const t = normTax(p.tax_id),
        n = p.name.trim().toLowerCase().replace(/\s+/g, ' ')
      if (t && !byTax.has(t)) byTax.set(t, p)
      if (n && !byName.has(n)) byName.set(n, p)
    }
    const seen = new Set<string>()
    return list.map(o0 => {
      const o: ParsedOrder = { ...o0, problems: [], stakeholder_id: undefined, partner_key: undefined }
      const tax = normTax(o.stakeholder?.tax_id || '')
      const p =
        (tax && byTax.get(tax)) ||
        (o.stakeholder?.name ? byName.get(o.stakeholder.name.trim().toLowerCase().replace(/\s+/g, ' ')) : undefined)
      if (p) {
        o.stakeholder_id = p.id || undefined
        o.partner_key = p.key
        if (p.approval === 'rejected') o.problems.push(`${p.name} was rejected as a partner`)
      } else if (!o.stakeholder?.name && !tax) o.problems.push('No partner name or tax ID')
      else if (tax && !o.stakeholder?.name) o.problems.push('New partner: add the name')
      if (!o.order_no) o.problems.push('Order number is missing')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(o.order_date || '')) o.problems.push('Order date is missing or not a date')
      if (o.incoterm && !incoterms.some(i => i.code === o.incoterm)) o.problems.push(`Unknown Incoterm "${o.incoterm}"`)
      if (!o.lines.length) o.problems.push('No items')
      const nums = new Set<number>()
      o.lines.forEach(l => {
        const bad: string[] = []
        if (!Number.isInteger(l.line_no) || l.line_no < 1) bad.push('item number')
        if (nums.has(l.line_no)) bad.push('repeated item number')
        nums.add(l.line_no)
        if (!l.item_code) bad.push('item code')
        if (!l.description_ar && !l.description_en) bad.push('description')
        if (!l.uom) bad.push('UOM')
        else if (!uoms.some(u => u.code === l.uom)) bad.push(`UOM "${l.uom}"`)
        if (!(l.qty > 0)) bad.push('QTY')
        if (!(l.unit_price >= 0)) bad.push('unit price')
        if (bad.length) o.problems.push(`Item ${l.line_no || '?'}: check ${bad.join(', ')}`)
      })
      const key = `${(o.partner_key || o.stakeholder_id || tax || o.stakeholder?.name || '').toUpperCase()}|${o.order_no.toUpperCase()}`
      if (seen.has(key)) o.problems.push('This order appears twice in the file')
      seen.add(key)
      return o
    })
  }
  const editPreview = (row: number, patch: Partial<ParsedOrder> | ((o: ParsedOrder) => Partial<ParsedOrder>)) =>
    setPreview(
      pv =>
        pv && {
          ...pv,
          orders: validate(
            pv.orders.map(o => (o.row === row ? { ...o, ...(typeof patch === 'function' ? patch(o) : patch) } : o)),
          ),
        },
    )

  /** Sends a big or old spreadsheet to the server converter and gets its rows back. */
  async function convertOnServer(f: File, ext: string): Promise<{ rows: string[][]; atLimit: boolean }> {
    if (typeof CompressionStream === 'undefined')
      throw new Error('This browser is too old to convert the file; save it as CSV instead')
    setReading(`Uploading ${(f.size / 1e6).toFixed(1)} MB…`)
    const gz = await new Response(f.stream().pipeThrough(new CompressionStream('gzip'))).blob()
    const path = `${company}/${crypto.randomUUID().replace(/-/g, '')}.${ext}.gz`
    const up = await supabase.storage
      .from('order-imports')
      .upload(path, gz, { contentType: 'application/gzip', upsert: true })
    if (up.error) throw new Error(`Upload failed: ${up.error.message}`)
    setReading('Converting the spreadsheet on the server…')
    const { data: sess } = await supabase.auth.getSession()
    const res = await fetch('/api/xls2csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sess.session?.access_token || ''}` },
      body: JSON.stringify({ path }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) {
      await supabase.storage.from('order-imports').remove([path])
      throw new Error(j.error || `The converter answered ${res.status}`)
    }
    setReading(`Reading ${Number(j.rows || 0).toLocaleString()} rows…`)
    const dl = await supabase.storage.from('order-imports').download(j.csv_path)
    await supabase.storage.from('order-imports').remove([j.csv_path])
    if (dl.error || !dl.data) throw new Error('The converted file could not be downloaded')
    const text = await new Response(dl.data.stream().pipeThrough(new DecompressionStream('gzip'))).text()
    return { rows: parseCsv(text), atLimit: !!j.at_row_limit }
  }
  /** Is this .xlsx the portal's own form (Header and Detail tabs)? Reads only the sheet list. */
  async function isFormXlsx(f: File) {
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(await f.arrayBuffer())
    const xml = (await zip.file('xl/workbook.xml')?.async('string')) || ''
    const names = Array.from(xml.matchAll(/<sheet [^>]*name="([^"]+)"/g)).map(m => m[1].trim().toLowerCase())
    return names.includes('header') && names.includes('detail')
  }
  async function smallXlsxRows(f: File): Promise<string[][]> {
    const mod: any = await import('exceljs/dist/exceljs.min.js')
    const ExcelJS = mod.default || mod
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await f.arrayBuffer())
    const ws = wb.worksheets.reduce((a: any, b: any) =>
      b.rowCount * b.columnCount > a.rowCount * a.columnCount ? b : a,
    )
    const rows: string[][] = []
    ws.eachRow({ includeEmpty: false }, (row: any) => {
      const out: string[] = []
      row.eachCell({ includeEmpty: true }, (c: any, i: number) => {
        const v = c.value
        out[i - 1] =
          v == null
            ? ''
            : v instanceof Date
              ? v.toISOString().slice(0, 10)
              : typeof v === 'object'
                ? String(v.result ?? v.text ?? (v.richText ? v.richText.map((t: any) => t.text).join('') : ''))
                : String(v)
      })
      rows.push(Array.from(out, x => (x ?? '').trim()))
    })
    return rows
  }

  async function runAi(fileName: string, chunks: Chunk[]) {
    const rows: AiRow[] = [],
      notes: string[] = [],
      errors: string[] = []
    let done = 0
    setReading(`Organising the data with AI… 0 of ${chunks.length}`)
    const run = async (c: Chunk, i: number) => {
      const res = await fetch('/api/orders/ai-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, company, fileName, part: i + 1, parts: chunks.length, ...c }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) errors.push(j.error || `Part ${i + 1} could not be read`)
      else {
        rows.push(...(j.rows || []))
        notes.push(...(j.notes || []))
      }
      done++
      setReading(`Organising the data with AI… ${done} of ${chunks.length}`)
    }
    for (let i = 0; i < chunks.length; i += 3) await Promise.all(chunks.slice(i, i + 3).map((c, k) => run(c, i + k)))
    if (!rows.length) {
      flash(errors[0] || 'No order lines were found in that file', false)
      return
    }
    setOnlyProblems(false)
    setPreview({
      orders: validate(rowsToOrders(rows)),
      problems: Array.from(new Set(errors)),
      notes: Array.from(new Set(notes)).slice(0, 20),
      file: fileName,
      ai: true,
    })
  }

  async function readFile(f: File) {
    const ext = f.name.toLowerCase().split('.').pop() || ''
    try {
      setReading('Reading the file…')
      const tabular = ['xls', 'xlsx', 'xlsm', 'csv', 'tsv'].includes(ext)
      // The portal's own form is read directly by everyone who can edit orders
      if ((ext === 'xlsx' || ext === 'xlsm') && (await isFormXlsx(f))) {
        const p = await parseOrderWorkbook(f, kind)
        setOnlyProblems(false)
        setPreview({ orders: validate(p.orders), problems: p.problems, notes: [], file: f.name, ai: false })
        return
      }
      if (!bulk) {
        flash('Use the order form (Download form), or ask the Logistics Manager to upload other files', false)
        return
      }
      if (tabular) {
        let rows: string[][] = [],
          note = ''
        if (ext === 'csv' || ext === 'tsv') rows = parseCsv(await f.text())
        else if (ext === 'xls' || f.size > 4e6) {
          const r = await convertOnServer(f, ext)
          rows = r.rows
          if (r.atLimit)
            note =
              'This file has 65,536 rows, the most an old .xls can hold, so the report was probably cut off. Export it again as .xlsx or CSV to get every row.'
        } else rows = await smallXlsxRows(f)
        if (!rows.length) {
          flash('The file looks empty', false)
          return
        }
        setMapper({ rows, fileName: f.name, note })
        return
      }
      const r = await fileToChunks(f)
      if (!r.chunks.length) {
        flash('The file looks empty', false)
        return
      }
      await runAi(f.name, r.chunks)
    } catch (e) {
      flash(`Could not read that file: ${errorText(e)}`, false)
    } finally {
      setReading('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  function mapperDone(r: ApplyResult) {
    const name = mapper?.fileName || ''
    setMapper(null)
    if (!r.orders.length) {
      flash('No order lines came out of that mapping. Check the order number column.', false)
      return
    }
    setOnlyProblems(false)
    setPreview({ orders: validate(r.orders), problems: [], notes: [], file: name, ai: false, stats: r.stats })
  }
  async function mapperAi() {
    if (!mapper) return
    const { rows, fileName } = mapper
    setMapper(null)
    const lines = rows.map(r => r.join('\t'))
    const chunks: Chunk[] = []
    for (let i = 0; i < lines.length; i += 60)
      chunks.push({ text: [...(i ? lines.slice(0, 1) : []), ...lines.slice(i, i + 60)].join('\n') })
    try {
      await runAi(fileName, chunks)
    } finally {
      setReading('')
    }
  }
  async function importPreview() {
    if (!preview) return
    const good = preview.orders.filter(o => !o.problems.length)
    if (!good.length) return
    setBusy(true)
    const toPayload = (o: ParsedOrder) => ({
      stakeholder_id: o.stakeholder_id,
      partner_key: o.stakeholder_id ? undefined : o.partner_key,
      stakeholder:
        o.stakeholder_id || o.partner_key
          ? undefined
          : { ...o.stakeholder, category: kind === 'PO' ? 'VENDOR' : 'CLIENT' },
      order_no: o.order_no,
      order_date: o.order_date,
      incoterm: o.incoterm,
      currency: o.currency,
      lines: o.lines,
      on_existing: onExisting,
    })
    let saved = 0,
      skipped = 0
    const failures: string[] = []
    const BATCH = 100
    for (let i = 0; i < good.length; i += BATCH) {
      setReading(`Importing… ${Math.min(i, good.length).toLocaleString()} of ${good.length.toLocaleString()} orders`)
      const part = good.slice(i, i + BATCH)
      const { data, error } = await supabase.rpc('fn_save_orders', {
        p_kind: kind,
        p_orders: part.map(toPayload),
        p_company: company,
      })
      if (!error) {
        saved += data?.saved?.length || 0
        skipped += data?.skipped?.length || 0
        continue
      }
      // One bad order stops its whole batch: save the rest one by one and keep the reasons
      for (const o of part) {
        const r = await supabase.rpc('fn_save_orders', { p_kind: kind, p_orders: [toPayload(o)], p_company: company })
        if (r.error) failures.push(r.error.message)
        else {
          saved += r.data?.saved?.length || 0
          skipped += r.data?.skipped?.length || 0
        }
      }
    }
    setReading('')
    setBusy(false)
    const temp = good.some(o => !o.stakeholder_id && !o.partner_key && !o.stakeholder?.tax_id)
    flash(
      `${saved.toLocaleString()} ${saved === 1 ? 'order' : 'orders'} ${onExisting === 'update' ? 'imported or updated' : 'imported'}${skipped ? `, ${skipped.toLocaleString()} already in the portal skipped` : ''}${failures.length ? `, ${failures.length} failed` : ''}${temp ? '. Partners without a tax ID got a temporary ID; verify them at the top of the page' : ''}`,
      !failures.length,
    )
    if (failures.length) setPreview(pv => pv && { ...pv, orders: pv.orders.filter(o => o.problems.length), failures })
    else setPreview(null)
    load()
  }

  // ---------- Temporary stakeholder IDs ----------
  const [verify, setVerify] = useState<Record<string, { tax: string; country: string }>>({})
  async function verifyParty(p: Party) {
    const v = verify[p.id] || { tax: '', country: p.country_code }
    if (!v.tax.trim()) {
      flash('Type the real tax ID', false)
      return
    }
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_verify_stakeholder', {
      p_stakeholder: p.id,
      p_tax_id: v.tax,
      p_name: null,
      p_country: v.country || p.country_code,
      p_company: company,
    })
    setBusy(false)
    if (error) {
      flash(error.message, false)
      return
    }
    flash(
      data?.merged
        ? `${p.name} matched an existing partner with that tax ID; its orders were moved there`
        : `${p.name} verified`,
    )
    setVerify(s => {
      const n = { ...s }
      delete n[p.id]
      return n
    })
    load()
  }

  // ---------- UI ----------
  const sel: React.CSSProperties = {
    background: 'var(--byk-bg)',
    border: '1px solid var(--byk-border)',
    color: C.text,
    borderRadius: 6,
    padding: '7px 10px',
    fontFamily: exo,
    fontSize: 13,
  }
  const cellIn: React.CSSProperties = { ...sel, width: '100%', padding: '6px 8px', boxSizing: 'border-box' }
  const th: React.CSSProperties = {
    padding: '8px 12px',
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
    padding: '9px 12px',
    fontFamily: exo,
    fontSize: 13,
    color: C.sec,
    borderBottom: '1px solid var(--byk-border)',
    verticalAlign: 'middle',
  }
  const num: React.CSSProperties = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
  const tag = (label: string, color: string) => (
    <span
      style={{
        fontFamily: mono,
        fontSize: 11,
        color,
        border: `1px solid ${color}55`,
        borderRadius: 3,
        padding: '2px 6px',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  )
  const draftTotal = draft
    ? draft.lines.reduce((s, l) => s + Math.round((l.qty || 0) * (l.unit_price || 0) * 100) / 100, 0)
    : 0
  const approvedParties = parties.filter(p => p.approval !== 'rejected' && p.active)

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={company ? companyLabel(company).toUpperCase() : 'ALL COMPANIES'}
        title={L.many.toUpperCase()}
        sub={`${orders.length} ${orders.length === 1 ? 'ORDER' : 'ORDERS'}${shared.length ? ` · ${shared.length} FROM ${T.who}S ON THE PORTAL` : ''}${pending.length ? ` · ${pending.length} PARTNER${pending.length === 1 ? '' : 'S'} AWAITING APPROVAL` : ''}`}
        right={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn
              variant="ghost"
              color={C.sec}
              onClick={downloadForm}
              title="Excel form with a Header tab and a Detail tab"
            >
              DOWNLOAD FORM
            </Btn>
            {editable && entryMode.source && (
              <Btn
                variant="ghost"
                color={C.blue}
                disabled={!!reading}
                onClick={() => fileRef.current?.click()}
                title={
                  bulk
                    ? 'Any file: Excel (also old .xls), CSV, text, Word, PDF or a picture. Reports are matched column by column; documents are read by AI.'
                    : 'The filled-in order form'
                }
              >
                {bulk ? 'BULK UPLOAD (ANY FORMAT)' : 'UPLOAD FILLED FORM'}
              </Btn>
            )}
            {orders.length > 0 && (
              <Btn
                variant="ghost"
                color={C.sec}
                onClick={() => exportShown('xlsx')}
                title="The orders on screen, in the form layout"
              >
                DOWNLOAD EXCEL
              </Btn>
            )}
            {orders.length > 0 && (
              <Btn variant="ghost" color={C.sec} onClick={() => exportShown('csv')} title="One row per item">
                DOWNLOAD CSV
              </Btn>
            )}
            {editable && entryMode.manual && <Btn onClick={startNew}>NEW {kind}</Btn>}
            <input
              ref={fileRef}
              type="file"
              hidden
              accept={
                bulk ? '.xlsx,.xlsm,.csv,.tsv,.txt,.json,.xml,.docx,.pdf,.png,.jpg,.jpeg,.webp,.gif,.xls,.doc' : '.xlsx'
              }
              onChange={e => e.target.files?.[0] && readFile(e.target.files[0])}
            />
          </div>
        }
      />

      {isPlatform && (
        <div style={{ marginBottom: 14, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>COMPANY</span>
          <select aria-label="Company" value={company} onChange={e => setCompany(e.target.value)} style={sel}>
            <option value="">All companies (view only)</option>
            {companies.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {!company && (
            <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
              Pick a company to add, upload or approve.
            </span>
          )}
        </div>
      )}
      {!canEdit && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginBottom: 12 }}>
          You can view your company&apos;s {L.many.toLowerCase()}. {kind === 'PO' ? 'Purchasing' : 'Sales'} and the
          Logistics Manager create and change them.
        </div>
      )}

      {!!company && <OrderEntryNote mode={entryMode.mode} kind={kind} />}

      {reading && (
        <div
          role="status"
          style={{
            background: 'rgba(56,189,248,0.08)',
            border: '1px solid rgba(56,189,248,0.35)',
            borderRadius: 10,
            padding: '10px 16px',
            marginBottom: 14,
            fontFamily: exo,
            fontSize: 14,
            color: C.blue,
          }}
        >
          {reading}
        </div>
      )}

      {/* Stakeholders with a temporary ID */}
      {temps.length > 0 && (
        <div
          style={{
            background: 'rgba(168,85,247,0.06)',
            border: '1px solid rgba(168,85,247,0.35)',
            borderRadius: 10,
            padding: '12px 16px',
            marginBottom: 14,
          }}
        >
          <div style={{ fontFamily: mono, fontSize: 12, color: C.purple, letterSpacing: '0.03em', marginBottom: 4 }}>
            TEMPORARY PARTNER IDS TO VERIFY
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginBottom: 8 }}>
            These came without a tax ID. Type the real one; their orders' keys update, and a tax ID already in the
            portal joins that partner.
          </div>
          {temps.map(p => (
            <div
              key={p.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 0',
                flexWrap: 'wrap',
                borderTop: '1px solid rgba(168,85,247,0.15)',
              }}
            >
              <span style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600, minWidth: 180 }}>
                {p.name}
              </span>
              <span style={{ fontFamily: mono, fontSize: 12, color: C.purple }}>{p.tax_id}</span>
              <span style={{ flex: 1 }} />
              {editable ? (
                <>
                  <input
                    aria-label={`Tax ID for ${p.name}`}
                    placeholder="Real tax ID"
                    value={verify[p.id]?.tax || ''}
                    onChange={e =>
                      setVerify(s => ({
                        ...s,
                        [p.id]: { tax: e.target.value, country: s[p.id]?.country ?? p.country_code },
                      }))
                    }
                    style={{ ...sel, width: 160 }}
                  />
                  <input
                    aria-label={`Country for ${p.name}`}
                    maxLength={2}
                    value={verify[p.id]?.country ?? p.country_code}
                    onChange={e =>
                      setVerify(s => ({
                        ...s,
                        [p.id]: { tax: s[p.id]?.tax || '', country: e.target.value.toUpperCase() },
                      }))
                    }
                    style={{ ...sel, width: 52 }}
                  />
                  <Btn small color={C.purple} disabled={busy} onClick={() => verifyParty(p)}>
                    VERIFY
                  </Btn>
                </>
              ) : (
                <span style={{ fontFamily: mono, fontSize: 12, color: C.purple }}>NOT VERIFIED</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Stakeholders waiting for the Logistics Manager */}
      {pending.length > 0 && (
        <div
          style={{
            background: 'rgba(251,191,36,0.06)',
            border: '1px solid rgba(251,191,36,0.35)',
            borderRadius: 10,
            padding: '12px 16px',
            marginBottom: 14,
          }}
        >
          <div style={{ fontFamily: mono, fontSize: 12, color: C.amber, letterSpacing: '0.03em', marginBottom: 8 }}>
            NEW PARTNERS AWAITING THE LOGISTICS MANAGER
          </div>
          {pending.map(p => (
            <div
              key={p.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '6px 0',
                flexWrap: 'wrap',
                borderTop: '1px solid rgba(251,191,36,0.15)',
              }}
            >
              <span style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600 }}>{p.name}</span>
              <span style={{ fontFamily: mono, fontSize: 12, color: C.sec }}>
                TAX {p.tax_id} · {p.country_code} · {p.category}
              </span>
              {p.requested_by && (
                <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>asked by {p.requested_by}</span>
              )}
              <span style={{ flex: 1 }} />
              {isManager && company ? (
                <>
                  <Btn small color={C.green} disabled={busy} onClick={() => decide(p, true)}>
                    APPROVE
                  </Btn>
                  <Btn small variant="ghost" color={C.red} disabled={busy} onClick={() => decide(p, false)}>
                    REJECT
                  </Btn>
                </>
              ) : (
                <span style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>WAITING</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Filter by order number, partner, tax ID, item code, description or HS code"
          aria-label="Filter orders"
          style={{ ...sel, flex: '1 1 320px' }}
        />
        <select
          aria-label="Status"
          value={status}
          onChange={e => setStatus(e.target.value as '' | Order['status'])}
          style={sel}
        >
          <option value="">All statuses</option>
          {(Object.keys(STATUS) as Order['status'][]).map(s => (
            <option key={s} value={s}>
              {STATUS[s].label}
            </option>
          ))}
        </select>
        <select aria-label="Origin" value={originFilter} onChange={e => setOriginFilter(e.target.value)} style={sel}>
          <option value="">All origins</option>
          <option value="MANUAL">Manual entry</option>
          <option value="SOURCE">From a source</option>
          <option value="NONE">Not marked</option>
        </select>
        {shared.length > 0 && (
          <select
            aria-label="Whose orders"
            value={src}
            onChange={e => setSrc(e.target.value as 'all' | 'ours' | 'shared')}
            style={sel}
          >
            <option value="all">Ours and {T.who.toLowerCase()}s&apos;</option>
            <option value="ours">Ours only</option>
            <option value="shared">
              From {T.who.toLowerCase()}s only ({shared.length})
            </option>
          </select>
        )}
      </div>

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
                    'PARTNER',
                    'TAX ID',
                    ...(company ? [] : ['PORTAL COMPANY']),
                    'INCOTERM',
                    'ITEMS',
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
                            <Btn small variant="ghost" color={C.blue} onClick={() => startEdit(o)}>
                              EDIT
                            </Btn>
                          )}
                          {editable && (
                            <span style={{ marginLeft: 6 }}>
                              <Btn
                                small
                                variant="ghost"
                                color={o.status === 'cancelled' ? C.green : C.red}
                                disabled={busy}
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
                                    'ITEM NO',
                                    'ITEM CODE',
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
                              {o.company}&apos;s {T.docLong} made with your company. It is theirs, so it is read-only
                              here; only the companies in it can see it.
                            </div>
                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                              <thead>
                                <tr>
                                  {[
                                    'ITEM NO',
                                    'THEIR ITEM CODE',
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

      <LinkPicker
        supabase={supabase}
        order={linking}
        myKind={kind}
        flash={flash}
        onClose={() => setLinking(null)}
        onLinked={loadLinks}
        myOrders={orders.map(o => ({
          id: o.id,
          order_no: o.order_no,
          order_date: o.order_date,
          partner: o.stakeholders?.name || '',
          status: o.status,
        }))}
      />

      <Drawer
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        width={460}
        kicker="REJECT LINK"
        title={
          rejecting
            ? `${rejecting.k.company.toUpperCase()} · ${rejecting.k.their_kind} ${rejecting.k.their_order_no}`
            : ''
        }
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setRejecting(null)}>
              KEEP THE LINK
            </Btn>
            <Btn color={C.red} disabled={busy} onClick={confirmReject}>
              {busy ? 'SAVING…' : 'NOT THIS ORDER'}
            </Btn>
          </>
        }
      >
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
          {rejecting?.k.company} linked their {rejecting?.k.their_kind} {rejecting?.k.their_order_no} to this order. If
          that is wrong, say so and they can link the right one.
        </div>
        <Field label="WHY (OPTIONAL)">
          <Input
            value={rejecting?.note || ''}
            onChange={e => setRejecting(r => r && { ...r, note: e.target.value })}
            placeholder="It belongs to our PO-1022"
          />
        </Field>
      </Drawer>

      {/* New / edit order */}
      <Drawer
        open={!!draft}
        onClose={() => setDraft(null)}
        kicker={draft?.id ? `EDIT ${kind}` : `NEW ${kind}`}
        title={(draft?.order_no || L.one).toUpperCase()}
        footer={
          <>
            <span style={{ marginRight: 'auto', fontFamily: mono, fontSize: 13, color: C.text, alignSelf: 'center' }}>
              TOTAL {money(draftTotal)}
              {draft?.currency ? ` ${draft.currency}` : ''}
            </span>
            <Btn variant="ghost" color={C.muted} onClick={() => setDraft(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy} onClick={saveDraft}>
              {busy ? 'SAVING…' : `SAVE ${kind}`}
            </Btn>
          </>
        }
      >
        {draft && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>HEADER</div>
              <CompanyColumnsButton code={kind} small onChanged={reloadHead} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              <Field label="PARTNER" required>
                {newParty ? (
                  <Btn small variant="ghost" color={C.sec} onClick={() => setNewParty(null)}>
                    CHOOSE AN EXISTING ONE INSTEAD
                  </Btn>
                ) : (
                  <>
                    <input
                      aria-label="Partner"
                      list="partner-list"
                      value={partyText}
                      style={cellIn}
                      placeholder={`Search ${approvedParties.length.toLocaleString()} partners by name, tax ID or code…`}
                      onChange={e => pickParty(e.target.value)}
                    />
                    <datalist id="partner-list">
                      {approvedParties.map(p => (
                        <option key={p.key} value={partyLabel(p)}>
                          {p.approval === 'pending' ? 'Awaiting approval' : p.category}
                        </option>
                      ))}
                    </datalist>
                    <button
                      type="button"
                      onClick={() =>
                        setNewParty({
                          name: partyText.split(' · ')[0] || '',
                          tax_id: '',
                          country: 'EG',
                          category: kind === 'PO' ? 'VENDOR' : 'CLIENT',
                        })
                      }
                      style={{
                        marginTop: 6,
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: C.amber,
                        fontFamily: mono,
                        fontSize: 12,
                        letterSpacing: '0.03em',
                        cursor: 'pointer',
                      }}
                    >
                      NOT IN THE LIST? + CREATE A NEW PARTNER
                    </button>
                  </>
                )}
              </Field>
              <Field label={L.no.toUpperCase()} required>
                <Input value={draft.order_no} onChange={e => setDraft({ ...draft, order_no: e.target.value })} />
              </Field>
              <Field label={L.date.toUpperCase()} required>
                <Input
                  type="date"
                  value={draft.order_date}
                  onChange={e => setDraft({ ...draft, order_date: e.target.value })}
                />
              </Field>
              <Field label="INCOTERM">
                <select
                  aria-label="Incoterm"
                  value={draft.incoterm}
                  onChange={e => setDraft({ ...draft, incoterm: e.target.value })}
                  style={cellIn}
                >
                  <option value="">Select…</option>
                  {incoterms.map(i => (
                    <option key={i.code} value={i.code}>
                      {i.code} · {i.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="CURRENCY">
                <CurrencySelect
                  value={draft.currency}
                  onChange={v => setDraft({ ...draft, currency: v })}
                  style={cellIn}
                />
              </Field>
            </div>

            {newParty && (
              <div
                style={{
                  border: `1px dashed ${C.amber}`,
                  borderRadius: 8,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
                  {isManager
                    ? 'New partner. It is added to your company when you save.'
                    : 'New partner. The Logistics Manager has to approve it; the order shows as awaiting approval until then.'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                  <Field label="NAME" required>
                    <Input value={newParty.name} onChange={e => setNewParty({ ...newParty, name: e.target.value })} />
                  </Field>
                  <Field label="TAX ID" required>
                    <Input
                      value={newParty.tax_id}
                      onChange={e => setNewParty({ ...newParty, tax_id: e.target.value })}
                    />
                  </Field>
                  <Field label="COUNTRY">
                    <Input
                      value={newParty.country}
                      maxLength={2}
                      onChange={e => setNewParty({ ...newParty, country: e.target.value.toUpperCase() })}
                    />
                  </Field>
                  <Field label="CATEGORY">
                    <select
                      aria-label="Category"
                      value={newParty.category}
                      onChange={e => setNewParty({ ...newParty, category: e.target.value })}
                      style={cellIn}
                    >
                      {CATEGORIES.map(c => (
                        <option key={c} value={c}>
                          {c.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </div>
            )}

            <CompanyFields
              cols={headCols}
              values={draft.extra || {}}
              onChange={v => setDraft(d => d && { ...d, extra: v })}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
              <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>DETAIL</div>
              <CompanyColumnsButton code={kind + '_LINE'} small onChanged={reloadLine} />
            </div>
            <div style={{ overflowX: 'auto', border: '1px solid var(--byk-border)', borderRadius: 8 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1100 }}>
                <thead>
                  <tr>
                    {[
                      'NO',
                      'ITEM CODE *',
                      'DESCRIPTION (ARABIC)',
                      'DESCRIPTION (ENGLISH)',
                      'UOM *',
                      'QTY *',
                      'HS CODE',
                      'UNIT PRICE *',
                      'TOTAL',
                      ...lineCols.map(c => `${c.label.toUpperCase()}${c.is_required ? ' *' : ''}`),
                      '',
                    ].map((h, k) => (
                      <th key={k} style={th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {draft.lines.map((l, i) => (
                    <tr key={i}>
                      <td style={{ ...td, width: 60 }}>
                        <input
                          aria-label="Item number"
                          type="number"
                          min={1}
                          value={l.line_no}
                          onChange={e => setLine(i, { line_no: parseInt(e.target.value) || 0 })}
                          style={{ ...cellIn, width: 56 }}
                        />
                      </td>
                      <td style={td}>
                        <ItemCell
                          kind={kind}
                          company={company}
                          line={l}
                          uoms={uoms}
                          onPatch={p => setLine(i, p)}
                          style={cellIn}
                        />
                      </td>
                      <td style={td}>
                        <input
                          aria-label="Description Arabic"
                          dir="rtl"
                          lang="ar"
                          value={l.description_ar}
                          onChange={e => setLine(i, { description_ar: e.target.value })}
                          style={cellIn}
                        />
                      </td>
                      <td style={td}>
                        <input
                          aria-label="Description English"
                          value={l.description_en}
                          onChange={e => setLine(i, { description_en: e.target.value })}
                          style={cellIn}
                        />
                      </td>
                      <td style={{ ...td, width: 100 }}>
                        <select
                          aria-label="UOM"
                          value={l.uom}
                          onChange={e => setLine(i, { uom: e.target.value })}
                          style={cellIn}
                        >
                          <option value="">—</option>
                          {uoms.map(u => (
                            <option key={u.code} value={u.code}>
                              {u.code}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td style={{ ...td, width: 110 }}>
                        <input
                          aria-label="Quantity"
                          type="number"
                          min={0}
                          step="any"
                          value={l.qty || ''}
                          onChange={e => setLine(i, { qty: parseFloat(e.target.value) || 0 })}
                          style={{ ...cellIn, textAlign: 'right' }}
                        />
                      </td>
                      <td style={{ ...td, width: 120 }}>
                        <input
                          aria-label="HS code"
                          value={l.hs_code}
                          onChange={e => setLine(i, { hs_code: e.target.value })}
                          style={cellIn}
                        />
                      </td>
                      <td style={{ ...td, width: 130 }}>
                        <input
                          aria-label="Unit price"
                          type="number"
                          min={0}
                          step="any"
                          value={l.unit_price || ''}
                          onChange={e => setLine(i, { unit_price: parseFloat(e.target.value) || 0 })}
                          style={{ ...cellIn, textAlign: 'right' }}
                        />
                      </td>
                      <td style={{ ...td, ...num, width: 120, color: C.text }}>
                        {money(Math.round((l.qty || 0) * (l.unit_price || 0) * 100) / 100)}
                      </td>
                      {lineCols.map(c => (
                        <td key={c.col_key} style={{ ...td, minWidth: 130 }}>
                          <CompanyCellInput
                            col={c}
                            value={l.extra?.[c.col_key]}
                            style={cellIn}
                            onChange={v => setLine(i, { extra: { ...(l.extra || {}), [c.col_key]: v } })}
                          />
                        </td>
                      ))}
                      <td style={{ ...td, width: 40 }}>
                        {draft.lines.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove item ${l.line_no}`}
                            onClick={() => removeLine(i)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: C.red,
                              cursor: 'pointer',
                              fontSize: 14,
                            }}
                          >
                            ×
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <Btn small variant="ghost" color={C.blue} onClick={addLine}>
                + ADD ITEM
              </Btn>
            </div>
            <Field label="NOTES">
              <Input value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} />
            </Field>
          </>
        )}
      </Drawer>

      {/* Upload preview */}
      <Drawer
        open={!!preview}
        onClose={() => setPreview(null)}
        kicker="UPLOAD"
        title={(preview?.file || '').toUpperCase()}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setPreview(null)}>
              CLOSE
            </Btn>
            <Btn disabled={busy || !preview?.orders.some(o => !o.problems.length)} onClick={importPreview}>
              {busy
                ? reading || 'IMPORTING…'
                : `IMPORT ${(preview?.orders.filter(o => !o.problems.length).length || 0).toLocaleString()} ${kind === 'PO' ? 'POS' : 'SOS'}`}
            </Btn>
          </>
        }
      >
        {preview && (
          <>
            {preview.problems.map(p => (
              <div key={p} style={{ color: C.red, fontFamily: exo, fontSize: 13 }}>
                ✗ {p}
              </div>
            ))}
            {preview.ai && (
              <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.5 }}>
                AI organised this file into {preview.orders.length} {preview.orders.length === 1 ? 'order' : 'orders'}.
                Check it before importing: fix the header values here if needed. A partner without a tax ID gets a
                temporary ID (TMP-…) that you verify later.
              </div>
            )}
            {preview.notes.length > 0 && (
              <div
                style={{
                  border: `1px solid ${C.amber}55`,
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontFamily: exo,
                  fontSize: 13,
                  color: C.amber,
                }}
              >
                {preview.notes.map(n => (
                  <div key={n}>• {n}</div>
                ))}
              </div>
            )}
            {preview.stats && (
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontFamily: exo, fontSize: 13, color: C.sec }}>
                <span>
                  <b style={{ color: C.text }}>{preview.stats.rows.toLocaleString()}</b> rows read
                </span>
                <span>
                  <b style={{ color: C.text }}>{preview.orders.length.toLocaleString()}</b> orders,{' '}
                  <b style={{ color: C.text }}>{preview.stats.lines.toLocaleString()}</b> items
                </span>
                {preview.stats.noOrder > 0 && (
                  <span>{preview.stats.noOrder.toLocaleString()} rows without an order number left out</span>
                )}
                {preview.stats.noItem > 0 && (
                  <span>{preview.stats.noItem.toLocaleString()} lines without an item code skipped</span>
                )}
                {preview.stats.duplicates > 0 && (
                  <span>{preview.stats.duplicates.toLocaleString()} repeated rows counted once</span>
                )}
              </div>
            )}
            {preview.failures && preview.failures.length > 0 && (
              <div
                style={{
                  border: `1px solid ${C.red}55`,
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontFamily: exo,
                  fontSize: 13,
                  color: C.red,
                }}
              >
                <div style={{ marginBottom: 4 }}>
                  {preview.failures.length} {preview.failures.length === 1 ? 'order was' : 'orders were'} not imported:
                </div>
                {preview.failures.slice(0, 15).map((x, i) => (
                  <div key={i}>• {x}</div>
                ))}
                {preview.failures.length > 15 && <div>…and {preview.failures.length - 15} more</div>}
              </div>
            )}
            {preview.orders.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  gap: 16,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  fontFamily: exo,
                  fontSize: 13,
                  color: C.sec,
                }}
              >
                <span>
                  {preview.orders.filter(o => !o.problems.length).length.toLocaleString()} ready ·{' '}
                  {preview.orders.filter(o => o.problems.length).length.toLocaleString()} with a problem (skipped)
                </span>
                <span style={{ flex: 1 }} />
                <span>If an order is already in the portal:</span>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="onexisting"
                    checked={onExisting === 'skip'}
                    onChange={() => setOnExisting('skip')}
                  />{' '}
                  Skip it
                </label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="onexisting"
                    checked={onExisting === 'update'}
                    onChange={() => setOnExisting('update')}
                  />{' '}
                  Update it from the file
                </label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={onlyProblems} onChange={e => setOnlyProblems(e.target.checked)} />{' '}
                  Show only problems
                </label>
              </div>
            )}
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 980 }}>
                <thead>
                  <tr>
                    {['ORDER NO', 'DATE', 'PARTNER', 'TAX ID', 'INCOTERM', 'ITEMS', 'TOTAL', 'CHECK'].map(h => (
                      <th key={h} style={th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.orders
                    .filter(o => !onlyProblems || o.problems.length)
                    .slice(0, 200)
                    .map(o => {
                      const p = parties.find(
                        x =>
                          (o.partner_key && x.key === o.partner_key) ||
                          (!!o.stakeholder_id && x.id === o.stakeholder_id),
                      )
                      const ok = !o.problems.length
                      return (
                        <tr key={o.row} style={{ background: ok ? undefined : 'rgba(239,68,68,0.04)' }}>
                          <td style={td}>
                            <input
                              aria-label="Order number"
                              value={o.order_no}
                              onChange={e => editPreview(o.row, { order_no: e.target.value })}
                              style={{ ...cellIn, minWidth: 120 }}
                            />
                          </td>
                          <td style={td}>
                            <input
                              aria-label="Order date"
                              type="date"
                              value={o.order_date}
                              onChange={e => editPreview(o.row, { order_date: e.target.value })}
                              style={{ ...cellIn, minWidth: 130 }}
                            />
                          </td>
                          <td style={td}>
                            {p ? (
                              <span style={{ color: C.text }}>{p.name}</span>
                            ) : (
                              <input
                                aria-label="Partner name"
                                value={o.stakeholder?.name || ''}
                                onChange={e =>
                                  editPreview(o.row, x => ({
                                    stakeholder: {
                                      ...(x.stakeholder || { tax_id: '', country: 'EG' }),
                                      name: e.target.value,
                                    },
                                  }))
                                }
                                style={{ ...cellIn, minWidth: 160 }}
                              />
                            )}
                            {!p && (
                              <div style={{ fontFamily: mono, fontSize: 11, color: C.amber, marginTop: 3 }}>
                                NEW{isManager ? '' : ' · NEEDS APPROVAL'}
                              </div>
                            )}
                          </td>
                          <td style={td}>
                            {p ? (
                              <span style={{ fontFamily: mono, fontSize: 13 }}>{p.tax_id}</span>
                            ) : (
                              <input
                                aria-label="Partner tax ID"
                                placeholder="Empty = temporary ID"
                                value={o.stakeholder?.tax_id || ''}
                                onChange={e =>
                                  editPreview(o.row, x => ({
                                    stakeholder: {
                                      ...(x.stakeholder || { name: '', country: 'EG' }),
                                      tax_id: e.target.value,
                                    },
                                  }))
                                }
                                style={{ ...cellIn, minWidth: 140 }}
                              />
                            )}
                            {!p && !o.stakeholder?.tax_id && (
                              <div style={{ fontFamily: mono, fontSize: 11, color: C.purple, marginTop: 3 }}>
                                TEMP ID UNTIL VERIFIED
                              </div>
                            )}
                          </td>
                          <td style={td}>
                            <select
                              aria-label="Incoterm"
                              value={o.incoterm}
                              onChange={e => editPreview(o.row, { incoterm: e.target.value })}
                              style={{ ...cellIn, minWidth: 80 }}
                            >
                              <option value="">—</option>
                              {incoterms.map(i => (
                                <option key={i.code} value={i.code}>
                                  {i.code}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td style={{ ...td, ...num }}>{o.lines.length}</td>
                          <td style={{ ...td, ...num }}>
                            {money(
                              o.lines.reduce(
                                (s, l) => s + Math.round((l.qty || 0) * (l.unit_price || 0) * 100) / 100,
                                0,
                              ),
                            )}
                            {o.currency ? ` ${o.currency}` : ''}
                          </td>
                          <td style={{ ...td, color: ok ? C.green : C.red, fontSize: 13, maxWidth: 260 }}>
                            {ok ? 'Ready' : o.problems.map(x => <div key={x}>{x}</div>)}
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
            {preview.orders.filter(o => !onlyProblems || o.problems.length).length > 200 && (
              <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
                Showing the first 200 orders. All{' '}
                {preview.orders.filter(o => !onlyProblems || o.problems.length).length.toLocaleString()} are included
                when you import.
              </div>
            )}
          </>
        )}
      </Drawer>
      {mapper && (
        <ImportMapper
          open
          rows={mapper.rows}
          fileName={mapper.fileName}
          note={mapper.note}
          kind={kind}
          company={company}
          uomCodes={uoms.map(u => u.code)}
          onClose={() => setMapper(null)}
          onApply={mapperDone}
          onAi={mapper.rows.length <= 600 ? mapperAi : undefined}
          flash={flash}
        />
      )}
      {node}
    </div>
  )
}
