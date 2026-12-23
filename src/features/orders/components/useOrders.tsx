'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { lastGet, lastPut } from '@/infra/cache/lastSeen'
import { C, exo, mono, useToast } from '@/shared/ui/kit'
import { KIND_LABEL, type OrderKind } from '../lib/ordersExcel'
import { useOrderEntryMode } from './OrderEntry'
import { isMissingItem } from './ItemCell'
import { blankV, useCompanyCols } from '@/features/master-data/companyColumns'
import { theirLabel, type LinkInfo, type SharedOrder } from './OrderLinks'
import { companyMap } from '@/infra/session/companies'
import { Opt, Party, Line, Order, today, blankLine } from '../lib/ordersShared'
import { useOrderImport } from '../hooks/useOrderImport'
import { useOrderLock } from '../hooks/useOrderLock'
import {
  decideStakeholder,
  getOrder,
  listOrders,
  listPartners,
  saveOrders,
  setOrderCancelled,
  verifyStakeholder,
} from '../data/orders'
import { listMyLinks, listSharedOrders, rejectLink as rejectLinkRpc, unlinkOrder } from '../data/links'

/** A row of public.fn_partner_list_v2 (Master Data PARTNERS). */
type PartnerRow = {
  stakeholder_id?: string | null
  key: string
  active?: boolean | null
  name: string
  tax_id?: string | null
  country?: string | null
  type?: string | null
  verified?: boolean | null
  approval?: Party['approval'] | null
  requested_by?: Party['requested_by']
  requested_at?: Party['requested_at']
}

export function useOrders({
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
    const [s, k] = await Promise.all([listSharedOrders(supabase, kind), listMyLinks(supabase, kind)])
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
    const [o, p] = await Promise.all([
      listOrders(supabase, kind, company),
      company ? listPartners(supabase, company) : Promise.resolve({ data: [] }),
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
    const partnerRows = (p.data || []) as unknown as PartnerRow[]
    const nextParties: Party[] = partnerRows.map(x => ({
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
    if (!o.error && !('error' in p && p.error)) lastPut(supabase, lk, { orders: nextOrders, parties: nextParties })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company, kind])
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
  // Who opens an order first edits it; the others read it until that person is done
  const lock = useOrderLock(supabase, kind, company, editable)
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
    extra?: Record<string, unknown>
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
  const closeDraft = () => {
    setDraft(null)
    lock.close()
  }
  const startEdit = async (row: Order) => {
    setBusy(true)
    const r = await lock.open(row.id)
    // the list can be older than the last change, so the editor starts from the order as it is now
    const fresh = r.error || r.heldBy !== undefined ? null : await getOrder(supabase, kind, row.id)
    setBusy(false)
    if (!fresh?.data) {
      if (fresh) lock.close()
      const held = r.heldBy !== undefined ? `${r.heldBy} · Editing this order right now, try again later` : ''
      flash(r.error || held || fresh?.error?.message || 'You cannot change this order', false)
      return
    }
    const now = fresh.data as unknown as Order
    const o: Order = { ...row, ...now, lines: [...now.lines].sort((a, b) => a.line_no - b.line_no) }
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
    if (!draft.stakeholder_id && !draft.partner_key && !newParty) problems.push('choose an external organization')
    if (newParty && (!newParty.name.trim() || !newParty.tax_id.trim()))
      problems.push('give the new external organization a name and tax ID')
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
        problems.push(`line ${l.line_no}`)
    })
    if (!draft.lines.length) problems.push('at least one goods/service line')
    headCols.filter(c => c.is_required && blankV(draft.extra?.[c.col_key])).forEach(c => problems.push(c.label))
    draft.lines.forEach(l =>
      lineCols
        .filter(c => c.is_required && blankV(l.extra?.[c.col_key]))
        .forEach(c => problems.push(`line ${l.line_no} ${c.label}`)),
    )
    if (problems.length) {
      flash(`Check: ${problems.join(', ')}`, false)
      return
    }
    if (draft.lines.some(l => l.item_code.trim() && isMissingItem(l.item_code))) {
      flash('Some codes are not in Goods & Services. Pick one from the list or use + NEW GOODS/SERVICE.', false)
      return
    }
    setBusy(true)
    if (!(await lock.keep())) {
      setBusy(false)
      return
    }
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
    const { error } = await saveOrders(supabase, { p_kind: kind, p_orders: payload, p_company: company })
    setBusy(false)
    if (error) {
      flash(error.message, false)
      return
    }
    flash(
      newParty && !isManager
        ? `${L.one} saved. The new external organization is waiting for the Logistics Manager's approval`
        : `${L.one} ${draft.order_no} saved`,
    )
    closeDraft()
    setNewParty(null)
    load()
  }

  async function unlink(id: string) {
    setBusy(true)
    const { error } = await unlinkOrder(supabase, id)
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
    const { error } = await rejectLinkRpc(supabase, { p_link: rejecting.k.id, p_note: rejecting.note })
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
    const { error } = await setOrderCancelled(supabase, { p_kind: kind, p_id: o.id, p_cancel: cancel })
    setBusy(false)
    if (error) flash(error.message, false)
    else {
      flash(cancel ? `${o.order_no} cancelled` : `${o.order_no} reopened`)
      load()
    }
  }

  async function decide(p: Party, approve: boolean) {
    setBusy(true)
    const { error } = await decideStakeholder(supabase, {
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
  const {
    downloadForm,
    editPreview,
    exportShown,
    fileRef,
    importPreview,
    mapper,
    mapperAi,
    mapperDone,
    onExisting,
    onlyProblems,
    preview,
    readFile,
    reading,
    setMapper,
    setOnExisting,
    setOnlyProblems,
    setPreview,
  } = useOrderImport({
    kind,
    L,
    bulk,
    company,
    companyLabel,
    flash,
    load,
    parties,
    incoterms,
    uoms,
    setBusy,
    shown,
    supabase,
  })

  // ---------- Temporary partner IDs ----------
  const [verify, setVerify] = useState<Record<string, { tax: string; country: string }>>({})
  async function verifyParty(p: Party) {
    const v = verify[p.id] || { tax: '', country: p.country_code }
    if (!v.tax.trim()) {
      flash('Type the real tax ID', false)
      return
    }
    setBusy(true)
    const { data, error } = await verifyStakeholder(supabase, {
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
        ? `${p.name} matched an existing external organization with that tax ID; its orders were moved there`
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

  return {
    kind,
    canEdit,
    isManager,
    isPlatform,
    companies,
    incoterms,
    uoms,
    supabase,
    flash,
    node,
    L,
    company,
    setCompany,
    headCols,
    reloadHead,
    lineCols,
    reloadLine,
    orders,
    parties,
    loading,
    q,
    setQ,
    status,
    setStatus,
    originFilter,
    setOriginFilter,
    openRow,
    setOpenRow,
    busy,
    shared,
    src,
    setSrc,
    linking,
    setLinking,
    T,
    loadLinks,
    companyLabel,
    totalOf,
    shown,
    shownShared,
    linksOf,
    pending,
    editable,
    lock,
    entryMode,
    bulk,
    temps,
    draft,
    setDraft,
    newParty,
    setNewParty,
    partyLabel,
    partyText,
    pickParty,
    startNew,
    closeDraft,
    startEdit,
    setLine,
    addLine,
    removeLine,
    saveDraft,
    unlink,
    rejecting,
    setRejecting,
    rejectLink,
    confirmReject,
    cancelOrder,
    decide,
    downloadForm,
    editPreview,
    exportShown,
    fileRef,
    importPreview,
    mapper,
    mapperAi,
    mapperDone,
    onExisting,
    onlyProblems,
    preview,
    readFile,
    reading,
    setMapper,
    setOnExisting,
    setOnlyProblems,
    setPreview,
    verify,
    setVerify,
    verifyParty,
    sel,
    cellIn,
    th,
    td,
    num,
    tag,
    draftTotal,
    approvedParties,
  }
}
export type OrdersM = ReturnType<typeof useOrders>
