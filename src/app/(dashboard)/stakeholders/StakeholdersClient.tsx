'use client'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { PlusBox } from '@/components/ui/Collapse'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import CompanyPeople from '@/components/portal/CompanyPeople'
import CompanyColumnsButton, { withCompanyCols, keepCompanyVals } from '@/components/master/CompanyColumns'
import { RowDrawer, blank, keyOf, type Row as MdRow2, type Tbl } from '@/app/(dashboard)/admin/master-data/MasterTables'
import { Badge, Btn, C, Drawer, Empty, Field, Input, PageHeader, Panel, Select, Td, Th, errMsg, exo, mono, useToast } from '@/components/ui/kit'

type Role = 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'
interface Stk { id: string; tax_id: string; name: string; category: string; country_code: string | null; company_id: string | null; is_active: boolean }
interface Local { alias: string | null; category: string | null; contact_email: string | null; contact_phone: string | null; notes: string | null; is_active: boolean }
/** One Master Data partner. id is its stakeholder link (empty until the partner is first used). */
interface Row extends Stk { key: string; name_ar: string; type: string; city: string; approval: string | null; local: Local | null }
type Conn = { id: string; status: 'pending' | 'approved' | 'rejected'; relation: string | null; direction: 'outgoing' | 'incoming'; company_id: string; company: string; tax_id: string; country: string; requested_at: string; note: string | null; can_decide: boolean }
type Lookup = { match: 'internal' | 'external' | 'none' | 'partner' | 'portal'; stakeholder_id: string | null; company_id: string | null; name: string | null; linked: boolean; key?: string }
const REL_LABEL: Record<string, string> = { CLIENT: 'customer', VENDOR: 'supplier', FREIGHT_3PL: 'logistics provider', FREIGHT_2PL: 'logistics provider', BROKER: 'broker', OTHER: 'partner' }
const relLabel = (r: string) => REL_LABEL[r] || r.toLowerCase().replace('_', ' ')
const TYPE_LABEL: Record<string, string> = { VND: 'VENDOR', CUS: 'CUSTOMER', LSP: 'LSP', GOV: 'GOVERNMENT', NGO: 'NGO', EMB: 'EMBASSY', BNK: 'BANK', OTH: 'OTHER' }
const PAGE = 200

const meta: React.CSSProperties = { fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }
const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 'S'}`
const TYPE_ORDER = ['VND', 'CUS', 'LSP', 'BNK', 'GOV', 'NGO', 'EMB', 'OTH']
let regionNames: Intl.DisplayNames | null = null
try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }) } catch {}
const countryName = (c: string) => { if (c === '—') return 'No country'; try { return regionNames?.of(c) || c } catch { return c } }
type MdRow = { key: string; tenant: string; data: Record<string, any>; updated_at: string }
type PTree = { partner: MdRow | null; type_code: string | null; type_rows: MdRow[]; countries: MdRow[]; branches: MdRow[]; depts: MdRow[]; users: MdRow[] }

function Toggle({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`} title={open ? 'Collapse' : 'Expand'}
      style={{ background: 'none', border: 'none', color: C.sec, cursor: 'pointer', padding: 0, lineHeight: 0, display: 'inline-flex', flexShrink: 0 }}>
      <PlusBox open={open} />
    </button>
  )
}

const TREE_CSS = `
.byk-tree{overflow:auto;padding:8px 4px 16px}
.byk-tree ul{position:relative;display:flex;justify-content:center;margin:0;padding:18px 0 0}
.byk-tree li{list-style:none;position:relative;padding:18px 6px 0;display:flex;flex-direction:column;align-items:center}
.byk-tree li::before,.byk-tree li::after{content:'';position:absolute;top:0;right:50%;width:50%;height:18px;border-top:1px solid var(--byk-line)}
.byk-tree li::after{right:auto;left:50%;border-left:1px solid var(--byk-line)}
.byk-tree li:only-child::before,.byk-tree li:only-child::after{display:none}
.byk-tree li:only-child{padding-top:0}
.byk-tree li:first-child::before,.byk-tree li:last-child::after{border:0 none}
.byk-tree li:last-child::before{border-right:1px solid var(--byk-line);border-radius:0 5px 0 0}
.byk-tree li:first-child::after{border-radius:5px 0 0 0}
.byk-tree ul ul::before{content:'';position:absolute;top:0;left:50%;height:18px;border-left:1px solid var(--byk-line)}
.byk-tree>ul{padding-top:0}
.byk-node{border:1px solid var(--byk-line);border-radius:6px;padding:7px 10px;background:var(--byk-surface);min-width:120px;max-width:230px;text-align:left}
.byk-stack{display:flex;flex-direction:column;gap:8px;margin-top:0;padding-top:14px;border-left:0;position:relative;align-items:stretch}
.byk-stack::before{content:'';position:absolute;top:0;left:50%;height:14px;border-left:1px solid var(--byk-line)}
`

/** Opens the row drawer for one partner record: code = Master Data table, row = the record (null = new), seed = starting values */
type OpenRec = (code: string, row: MdRow | null, seed?: Record<string, string>) => void
const TYPE_TABLE_LABEL: Record<string, string> = { VND: 'Vendor record', CUS: 'Customer record', LSP: 'Logistics provider record', BNK: 'Bank record', GOV: 'Government record', NGO: 'NGO record', EMB: 'Embassy record' }
const HIDE_FIELDS = new Set(['PRT_CODE', 'PRT_NAME', 'PRT_TYPE'])

function Fields({ d, skip }: { d: Record<string, any>; skip?: string[] }) {
  const items = Object.entries(d).filter(([k, v]) => v !== '' && v !== null && v !== undefined && !HIDE_FIELDS.has(k) && !(skip || []).includes(k))
  if (!items.length) return <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>Nothing filled in yet.</div>
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '6px 16px' }}>
      {items.map(([k, v]) => (
        <div key={k} style={{ minWidth: 0 }}>
          <div style={{ ...meta, fontSize: 11 }}>{k.replace(/_/g, ' ')}</div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.text, overflowWrap: 'anywhere' }}>{String(v)}</div>
        </div>
      ))}
    </div>
  )
}

/** A partner's full record (Master Data PRT, its classification table, PRC, PRB, PDP, PUS), loaded when the partner is opened */
function PartnerTree({ company, prt, version, canW, openRec }: { company: string; prt: string; version: number; canW: (code: string) => boolean; openRec: OpenRec }) {
  const supabase = useMemo(() => createClient(), [])
  const [t, setT] = useState<PTree | null>(null)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const flip = (k: string) => setOpen(o => ({ ...o, [k]: !o[k] }))
  useEffect(() => {
    supabase.rpc('fn_partner_tree', { p_company: company, p_prt: prt }).then(({ data, error }) => {
      if (error) setErr(errMsg(error)); else setT(data as PTree)
    })
  }, [supabase, company, prt, version])
  if (err) return <div style={{ fontFamily: exo, fontSize: 13, color: C.red, paddingTop: 6 }}>{err}</div>
  if (!t) return <div style={{ ...meta, paddingTop: 6 }}>LOADING…</div>
  const P = t.partner?.data || {}
  const base = { PRT_CODE: prt, PRT_NAME: P.PRT_NAME || '' }
  const edit = (code: string, r: MdRow) => <Btn small variant="ghost" color={C.sec} onClick={() => openRec(code, r)}>{canW(code) ? 'EDIT' : 'VIEW'}</Btn>
  const add = (code: string, label: string, seed: Record<string, string>) => canW(code) ? <Btn small variant="ghost" color={C.blue} onClick={() => openRec(code, null, seed)}>{label}</Btn> : null
  const box = (k: string, head: ReactNode, body: ReactNode, dashed = false) => (
    <div key={k} style={{ border: `1px ${dashed ? 'dashed' : 'solid'} ${C.border}`, borderRadius: 6, padding: '8px 10px', marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Toggle open={!!open[k]} onClick={() => flip(k)} label={k} />
        {head}
      </div>
      {open[k] && <div style={{ margin: '6px 0 0 22px' }}>{body}</div>}
    </div>
  )
  const title = (txt: string, faint = false) => <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: faint ? C.faint : C.text }}>{txt}</span>
  const person = (u: MdRow) => {
    const d = u.data
    return (
      <div key={u.key} style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', borderTop: `1px solid ${C.border}`, padding: '6px 0' }}>
        <span style={{ fontFamily: exo, fontSize: 13, fontWeight: 600, color: d.ACTIVE === 'N' ? C.faint : C.text }}>{d.FULL_NAME || u.key}</span>
        {d.JOB_TITLE && <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>{d.JOB_TITLE}</span>}
        {d.TOP_MGMT === 'Y' && <Badge color={C.blue}>TOP MANAGEMENT</Badge>}
        {d.MAIN_CONTACT === 'Y' && <Badge color={C.green}>MAIN CONTACT</Badge>}
        {d.PORTAL_USER === 'Y' && <Badge color={C.purple}>PORTAL USER</Badge>}
        {d.ACTIVE === 'N' && <Badge color={C.muted}>INACTIVE</Badge>}
        <span style={meta}>{[d.EMAIL, d.MOBILE || d.PHONE].filter(Boolean).join(' · ')}</span>
        <span style={{ flex: 1 }} />
        {edit('PUS', u)}
      </div>
    )
  }
  const typeCode = t.type_code || ''
  const noBranch: MdRow = { key: '__nb__', tenant: company, data: { BRN_NAME: 'Not in a branch' }, updated_at: '' }
  const branches = [...t.branches]
  if (t.depts.some(d => !t.branches.find(b => b.key === d.data.BRN_CODE)) || t.users.some(u => !t.branches.find(b => b.key === u.data.BRN_CODE))) branches.push(noBranch)
  const inBranch = (x: MdRow, b: MdRow) => b.key === '__nb__' ? !t.branches.find(bb => bb.key === x.data.BRN_CODE) : x.data.BRN_CODE === b.key
  return (
    <div>
      {/* Company record (PRT) */}
      {t.partner && box('rec', <>
        {title('Company record')}<span style={meta}>PRT · {prt}</span><span style={{ flex: 1 }} />{edit('PRT', t.partner)}
      </>, <Fields d={P} skip={['NAME_AR']} />)}

      {/* Classification record (VND / CUS / LSP / BNK / GOV / NGO / EMB) */}
      {TYPE_TABLE_LABEL[typeCode] && (t.type_rows.length ? t.type_rows.map(r => box(`type/${r.key}`, <>
        {title(TYPE_TABLE_LABEL[typeCode])}<span style={meta}>{typeCode} · {r.key}</span><span style={{ flex: 1 }} />{edit(typeCode, r)}
      </>, <Fields d={r.data} />)) : canW(typeCode) && (
        <div style={{ border: `1px dashed ${C.border}`, borderRadius: 6, padding: '8px 10px', marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>No {TYPE_TABLE_LABEL[typeCode].toLowerCase()} yet</span>
          {add(typeCode, `+ ${TYPE_TABLE_LABEL[typeCode].toUpperCase()}`, { ...base, PRT_TYPE: typeCode, [`${typeCode}_CODE`]: prt, [`${typeCode}_NAME`]: P.PRT_NAME || '', CNT_CODE: P.CNT_CODE || '', ACTIVE: 'Y' })}
        </div>
      ))}

      {/* Countries (PRC) */}
      {box('countries', <>
        {title('Countries')}<span style={meta}>{plural(t.countries.length, 'COUNTRY').replace('COUNTRYS', 'COUNTRIES')}</span><span style={{ flex: 1 }} />
        {add('PRC', '+ COUNTRY', { ...base, PRT_TYPE: P.PRT_TYPE || '', ACTIVE: 'Y' })}
      </>, t.countries.length === 0 ? <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No countries recorded yet.</div> : t.countries.map(c => (
        <div key={c.key} style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', borderTop: `1px solid ${C.border}`, padding: '6px 0' }}>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.orange }}>{c.data.CNT_CODE}</span>
          <span style={{ fontFamily: exo, fontSize: 13, fontWeight: 600, color: C.text }}>{c.data.LEGAL_NAME || c.data.CNT_NAME || c.key}</span>
          <span style={meta}>{[c.data.TAX_ID && `TAX ${c.data.TAX_ID}`, c.data.CR_NO && `CR ${c.data.CR_NO}`, c.data.CUR_CODE].filter(Boolean).join(' · ')}</span>
          {c.data.ACTIVE === 'N' && <Badge color={C.muted}>INACTIVE</Badge>}
          <span style={{ flex: 1 }} />{edit('PRC', c)}
        </div>
      )))}

      {/* Branches → departments → people (PRB / PDP / PUS) */}
      {box('branches', <>
        {title('Branches, departments and people')}
        <span style={meta}>{plural(t.branches.length, 'BRANCH').replace('BRANCHS', 'BRANCHES')} · {plural(t.depts.length, 'DEPARTMENT')} · {plural(t.users.length, 'PERSON')}</span>
        <span style={{ flex: 1 }} />
        {add('PRB', '+ BRANCH', { ...base, CNT_CODE: P.CNT_CODE || '', PRC_CODE: t.countries[0]?.key || '', ACTIVE: 'Y' })}
      </>, branches.length === 0 ? <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No branches, departments or people recorded yet.</div> : branches.map(b => {
        const deps = t.depts.filter(d => inBranch(d, b))
        const ppl = t.users.filter(u => inBranch(u, b))
        const loose = ppl.filter(u => !deps.find(d => d.key === u.data.PDP_CODE))
        const nb = b.key === '__nb__'
        return box(`b/${b.key}`, <>
          {title(b.data.BRN_NAME || b.key, b.data.ACTIVE === 'N')}
          {b.data.BTY_CODE && <Badge color={b.data.BTY_CODE === 'HQ' ? C.blue : C.muted}>{b.data.BTY_NAME || b.data.BTY_CODE}</Badge>}
          <span style={meta}>{[nb ? '' : b.key, b.data.CITY].filter(Boolean).join(' · ')}{nb ? '' : ' · '}{plural(deps.length, 'DEPARTMENT')} · {plural(ppl.length, 'PERSON')}</span>
          <span style={{ flex: 1 }} />
          {!nb && edit('PRB', b)}
          {!nb && add('PDP', '+ DEPARTMENT', { ...base, BRN_CODE: b.key, BRN_NAME: b.data.BRN_NAME || '', CNT_CODE: b.data.CNT_CODE || '', ACTIVE: 'Y' })}
        </>, <>
          {!nb && <div style={{ paddingBottom: 6 }}><Fields d={b.data} skip={['BRN_CODE', 'BRN_NAME', 'BTY_CODE', 'BTY_NAME', 'CITY', 'ACTIVE']} /></div>}
          {deps.length === 0 && loose.length === 0 && <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, paddingTop: 4 }}>No departments or people yet.</div>}
          {deps.map(d => {
            const mem = ppl.filter(u => u.data.PDP_CODE === d.key)
            return box(`d/${b.key}/${d.key}`, <>
              {title(d.data.PDP_NAME || d.key, d.data.ACTIVE === 'N')}
              {d.data.PDT_NAME && <Badge color={C.muted}>{d.data.PDT_NAME}</Badge>}
              <span style={meta}>{[d.data.EMAIL, d.data.PHONE].filter(Boolean).join(' · ')}{d.data.EMAIL || d.data.PHONE ? ' · ' : ''}{plural(mem.length, 'PERSON')}</span>
              <span style={{ flex: 1 }} />
              {edit('PDP', d)}
              {add('PUS', '+ PERSON', { ...base, BRN_CODE: d.data.BRN_CODE || '', PDP_CODE: d.key, PDT_CODE: d.data.PDT_CODE || '', CNT_CODE: d.data.CNT_CODE || '', ACTIVE: 'Y' })}
            </>, mem.length === 0 ? <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No people yet.</div> : <>{mem.map(person)}</>)
          })}
          {loose.length > 0 && box(`n/${b.key}`, <>
            <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.sec }}>{nb ? 'No branch, no department' : 'In this branch, no department'}</span>
            <span style={meta}>{plural(loose.length, 'PERSON')}</span>
          </>, <>{loose.map(person)}</>, true)}
        </>, nb)
      }))}
    </div>
  )
}

const ALL_CATEGORIES = ['VENDOR', 'CLIENT', 'BROKER', 'FREIGHT_2PL', 'FREIGHT_3PL', 'PORT_AUTHORITY', 'GOVERNMENT', 'OTHER']
/** Outside the Portal Team, partners are vendors, customers and logistics service providers only */
const LM_CATEGORIES = ['VENDOR', 'CLIENT', 'BROKER', 'FREIGHT_2PL', 'FREIGHT_3PL']

export default function StakeholdersClient({ companyName: myCompanyName, viewerRole, viewerId, tenantId, isSuperAdmin, canManage, initialQ, initialCompany, initialTab }: {
  companyName: string; viewerRole: Role | null; viewerId: string; tenantId: string; isSuperAdmin: boolean; canManage: boolean; initialQ?: string; initialCompany?: string; initialTab?: string
}) {
  const isPlatform = viewerRole === 'super_admin' || viewerRole === 'portal_admin'
  const CATEGORIES = isPlatform ? ALL_CATEGORIES : LM_CATEGORIES
  const supabase = useMemo(() => createClient(), [])
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([])
  const [company, setCompany] = useState<string>(initialCompany || (isPlatform ? '' : tenantId))
  const companyName = company === tenantId ? myCompanyName : companies.find(c => c.id === company)?.name || ''
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({})
  const [limit, setLimit] = useState<Record<string, number>>({})
  const [diagramOpen, setDiagramOpen] = useState(false)
  const [type, setType] = useState('')
  // Requests by Sales (customers), Purchasing (vendors) and Logistics (LSPs); the Logistics Manager approves them
  const [allowed, setAllowed] = useState<string[]>([])
  const [req, setReq] = useState<{ name: string; tax: string; country: string; category: string } | null>(null)
  useEffect(() => { if (!canManage) supabase.rpc('fn_my_partner_types').then(({ data }) => setAllowed(((data || []) as string[]))) }, [canManage, supabase])
  const REQ_LABEL: Record<string, string> = { CLIENT: 'Customer (CUS)', VENDOR: 'Vendor (VND)', FREIGHT_3PL: 'Logistics service provider (LSP)' }
  async function sendRequest() {
    if (!req) return
    if (!req.name.trim()) { flash('Type the company name', false); return }
    if (!/^[A-Za-z]{2}$/.test(req.country.trim())) { flash('Type the 2-letter country', false); return }
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_request_stakeholder', { p_name: req.name.trim(), p_tax_id: req.tax.trim() || null, p_country: req.country.trim().toUpperCase(), p_category: req.category, p_email: null, p_phone: null, p_company: company })
    setBusy(false)
    if (error) { flash(errMsg(error), false); return }
    const d = (data || {}) as any
    flash(d.partner ? `${req.name} is already a partner (${d.partner}); you can use it now` : d.status === 'approved' ? `${req.name} added` : `${req.name} sent to the Logistics Manager for approval`)
    setReq(null); load()
  }
  async function decide(r: Row, approve: boolean) {
    setBusy(true)
    const { error } = await supabase.rpc('fn_decide_stakeholder', { p_stakeholder: r.id, p_approve: approve, p_note: null, p_company: company })
    setBusy(false)
    if (error) { flash(errMsg(error), false); return }
    flash(approve ? `${r.name} approved` : `${r.name} rejected`); load()
  }
  // Master Data tables behind each partner, and what this viewer may change in them
  const [mdTables, setMdTables] = useState<Tbl[]>([])
  const [levels, setLevels] = useState<Record<string, string>>({})
  const [ver, setVer] = useState<Record<string, number>>({})
  const [rec, setRec] = useState<{ t: Tbl; prt: string; editRow: { row: MdRow2 | null; data: Record<string, any>; tenant: string } } | null>(null)
  useEffect(() => {
    Promise.all([
      supabase.from('mdx_tables').select('*').in('code', ['PRT', 'PRC', 'PRB', 'PDP', 'PUS', 'PTY', 'PCT', 'PDT', 'BTY', 'CUS', 'VND', 'LSP', 'BNK', 'GOV', 'NGO', 'EMB', 'CNT', 'CUR', 'LOC']),
      supabase.rpc('mdx_my_levels'),
    ]).then(([{ data: tb }, { data: lv }]) => {
      const list = (tb || []) as Tbl[]
      setMdTables(list)
      withCompanyCols(supabase, list, tenantId).then(l => setMdTables(l))
      const byId = new Map(list.map(x => [x.id, x.code]))
      setLevels(Object.fromEntries(((lv || []) as any[]).filter(l => byId.has(l.table_id)).map(l => [byId.get(l.table_id)!, l.lvl])))
    })
  }, [supabase])
  const canW = (code: string) => {
    const t = mdTables.find(x => x.code === code)
    if (!t) return false
    if (isSuperAdmin) return true
    if (isPlatform) return t.scope === 'company'
    return canManage && t.scope === 'company' && levels[code] === 'O'
  }
  const openRec: OpenRec = (code, row, seed) => {
    const t = mdTables.find(x => x.code === code); if (!t) return
    const prt = String(row?.data.PRT_CODE || seed?.PRT_CODE || '')
    setRec({ t, prt, editRow: { row: row ? { tenant_id: row.tenant, row_key: row.key, data: row.data, updated_at: row.updated_at, assigned_tenants: [], assigned_departments: [] } : null,
      data: { ...(row?.data || seed || {}) }, tenant: row?.tenant || (t.scope === 'portal' ? 'a1000000-0000-0000-0000-000000000001' : company) } })
  }
  const bump = (prt: string) => setVer(v => ({ ...v, [prt]: (v[prt] || 0) + 1 }))
  async function saveRec() {
    if (!rec) return
    const { t, editRow } = rec
    const d: Record<string, any> = keepCompanyVals(editRow.row?.data, t.cols)
    for (const c of t.cols) {
      let v = editRow.data[c.n]
      if (typeof v === 'string') v = v.trim()
      if (c.t === 'number' && !blank(v)) { const n = Number(v); if (isNaN(n)) return flash(`${c.n} must be a number`, false); v = n }
      if (!blank(v)) d[c.n] = v
      else if (c.req || t.key_cols.includes(c.n)) return flash(`${c.n.replace(/_/g, ' ')} is required`, false)
    }
    const key = keyOf(t, d)
    if (!key) return flash('The code is empty', false)
    setBusy(true)
    if (editRow.row && editRow.row.row_key !== key) {
      const { error } = await supabase.from('mdx_rows').delete().eq('table_id', t.id).eq('tenant_id', editRow.row.tenant_id).eq('row_key', editRow.row.row_key)
      if (error) { setBusy(false); return flash(errMsg(error), false) }
    } else if (!editRow.row) {
      const { data: exists } = await supabase.from('mdx_rows').select('row_key').eq('table_id', t.id).eq('tenant_id', editRow.tenant).eq('row_key', key).maybeSingle()
      if (exists) { setBusy(false); return flash(`${key} already exists`, false) }
    }
    const { error } = await supabase.rpc('mdx_upsert_row', { p_row: { table_id: t.id, tenant_id: editRow.tenant, row_key: key, data: d, updated_at: new Date().toISOString() }})
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(editRow.row ? `Saved ${key}` : `Added ${key}`)
    bump(rec.prt); if (t.code === 'PRT') load()
    setRec(null)
  }
  async function deleteRec() {
    if (!rec?.editRow.row) return
    const r = rec.editRow.row
    if (!window.confirm(`Delete ${r.row_key} from ${rec.t.title.toLowerCase()}? This cannot be undone.`)) return
    const { error } = await supabase.from('mdx_rows').delete().eq('table_id', rec.t.id).eq('tenant_id', r.tenant_id).eq('row_key', r.row_key)
    if (error) return flash(errMsg(error), false)
    flash('Deleted'); bump(rec.prt); if (rec.t.code === 'PRT') load(); setRec(null)
  }
  const { flash, node } = useToast()
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState(initialQ || '')
  const [open, setOpen] = useState<Row | null>(null)

  // Add flow
  const [adding, setAdding] = useState(false)
  const [tax, setTax] = useState('')
  const [look, setLook] = useState<Lookup | null>(null)
  const [f, setF] = useState<Record<string, string>>({ category: 'VENDOR', admin_id_type: 'NID' })
  const [country, setCountry] = useState('EG')
  const [busy, setBusy] = useState(false)
  const [conns, setConns] = useState<Conn[]>([])
  const connOf = useMemo(() => new Map(conns.map(c => [c.company_id, c])), [conns])

  // Edit / remove (my company's own view only)
  const [edit, setEdit] = useState<Row | null>(null)
  const [ef, setEf] = useState<Record<string, string>>({})
  const [removing, setRemoving] = useState<{ row: Row; assignments: number; open: number } | null>(null)

  useEffect(() => {
    if (isPlatform) supabase.from('companies').select('id,name').in('account_type', ['client', 'partner']).order('name').then(({ data }) => setCompanies((data || []) as any))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Every Master Data partner of the company, with its stakeholder link if it has one
  const load = useCallback(async () => {
    if (!company) { setRows([]); setLoading(false); return }
    setLoading(true)
    const [{ data, error }, { data: links }] = await Promise.all([
      supabase.rpc('fn_partner_list_v2', { p_company: company }),
      supabase.from('tenant_stakeholders').select('stakeholder_id,alias,category,contact_email,contact_phone,notes,is_active').eq('tenant_id', company),
    ])
    if (error) { flash(errMsg(error), false); setLoading(false); return }
    const localOf = new Map(((links || []) as any[]).map(l => [l.stakeholder_id, l as Local]))
    setRows(((data || []) as any[]).map(p => ({
      id: p.stakeholder_id || '', key: p.key, name: p.name, name_ar: p.name_ar || '', tax_id: p.tax_id || '', country_code: p.country || null,
      type: p.type || '', city: p.city || '', category: p.type || '', company_id: p.portal_company || null, is_active: p.active !== false,
      approval: p.stakeholder_id ? p.approval || null : null, local: p.stakeholder_id ? localOf.get(p.stakeholder_id) || null : null,
    })))
    setLoading(false)
    // Companies that run on the portal themselves are connected, not managed
    if (company === tenantId) {
      const { data: cn } = await supabase.rpc('fn_connections_mine')
      setConns(((cn || []) as any[]) as Conn[])
    } else setConns([])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company])
  useEffect(() => { load() }, [load])

  function reset() { setTax(''); setCountry('EG'); setLook(null); setF({ category: 'VENDOR', admin_id_type: 'NID' }); setBusy(false) }

  async function lookup() {
    if (!tax.trim() || !/^[A-Za-z]{2}$/.test(country.trim())) { flash('Enter the 2-letter country and the Tax ID', false); return }
    setBusy(true)
    const { data: key } = await supabase.rpc('fn_partner_find', { p_tax: tax.trim(), p_name: null, p_country: country.trim().toUpperCase(), p_company: company })
    if (key) {
      const r = rows.find(x => x.key === key)
      setBusy(false); setLook({ match: 'partner', stakeholder_id: r?.id || null, company_id: null, name: r?.name || String(key), linked: true, key: String(key) }); return
    }
    const { data, error } = await supabase.rpc('fn_stakeholder_lookup', { p_tax: tax.trim(), p_country: country.trim().toUpperCase() })
    setBusy(false)
    if (error) { flash(errMsg(error), false); return }
    setLook(((data as any[]) || [])[0] as Lookup)
  }

  async function connectPortal() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_stakeholder_create_or_link', { p_tax: tax.trim(), p_name: look?.name || '', p_category: f.category, p_country: country.trim().toUpperCase() })
    setBusy(false)
    if (error) { flash(errMsg(error), false); return }
    flash(`${look?.name} added. Their Logistics Manager has been asked to connect.`); setAdding(false); reset(); load()
  }

  async function decideConn(c: Conn, approve: boolean) {
    setBusy(true)
    const { error } = await supabase.rpc('fn_connection_decide', { p_id: c.id, p_approve: approve, p_note: null })
    setBusy(false)
    if (error) { flash(errMsg(error), false); return }
    flash(approve ? `Connected with ${c.company}` : `Declined ${c.company}`); load()
  }

  async function linkExisting() {
    setBusy(true)
    const { error } = await supabase.rpc('fn_stakeholder_create_or_link', { p_tax: tax.trim(), p_name: look?.name || '', p_country: country.trim().toUpperCase() })
    setBusy(false)
    if (error) { flash(errMsg(error), false); return }
    flash(`${look?.name} linked to ${companyName}`); setAdding(false); reset(); load()
  }

  async function createNew() {
    setBusy(true)
    const { data, error } = await supabase.rpc('fn_stakeholder_create_or_link', {
      p_tax: tax.trim(), p_name: f.name, p_category: f.category, p_country: country.trim().toUpperCase(),
    })
    if (error) { setBusy(false); flash(errMsg(error), false); return }
    const created = ((data as any[]) || [])[0]
    if (f.admin_name && f.admin_username && f.admin_password && created?.company_id) {
      const res = await fetch('/api/admin/logins', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company_id: created.company_id, full_name: f.admin_name, id_type: f.admin_id_type, id_country: f.admin_id_country || country.trim().toUpperCase(), id_number: f.admin_nid, portal_role: 'stakeholder_admin', username: f.admin_username, password: f.admin_password }),
      })
      const j = await res.json()
      if (!res.ok) { setBusy(false); flash(`Company created, but the admin login failed: ${j.error}`, false); load(); return }
    }
    flash(`${f.name} created with a default Sales department`); setAdding(false); reset(); load()
  }

  function openEdit(r: Row) {
    setEf({ alias: r.local?.alias || '', category: r.local?.category || '', contact_email: r.local?.contact_email || '',
      contact_phone: r.local?.contact_phone || '', notes: r.local?.notes || '', active: r.local?.is_active === false ? 'N' : 'Y' })
    setEdit(r)
  }
  async function saveEdit() {
    if (!edit) return
    setBusy(true)
    const { error } = await supabase.rpc('fn_stakeholder_update_local', {
      p_stakeholder: edit.id, p_alias: ef.alias, p_category: ef.category, p_contact_email: ef.contact_email,
      p_contact_phone: ef.contact_phone, p_notes: ef.notes, p_active: ef.active !== 'N' })
    setBusy(false)
    if (error) { flash(errMsg(error), false); return }
    flash('Saved. Only your company sees these changes.'); setEdit(null); load()
  }
  async function askRemove(r: Row) {
    const { data, error } = await supabase.rpc('fn_stakeholder_unlink', { p_stakeholder: r.id, p_dry_run: true })
    if (error) { flash(errMsg(error), false); return }
    const c = ((data as any[]) || [])[0] || {}
    setRemoving({ row: r, assignments: Number(c.assignments || 0), open: Number(c.open_work || 0) })
  }
  async function confirmRemove() {
    if (!removing) return
    setBusy(true)
    const { error } = await supabase.rpc('fn_stakeholder_unlink', { p_stakeholder: removing.row.id, p_dry_run: false })
    setBusy(false)
    if (error) { flash(errMsg(error), false); return }
    flash(`${removing.row.local?.alias || removing.row.name} removed from your list`); setRemoving(null); setEdit(null); load()
  }

  const display = (r: Row) => r.local?.alias || r.name
  const needle = q.trim().toLowerCase()
  const filtered = rows.filter(r => (isPlatform || ['VND', 'CUS', 'LSP'].includes(r.type)) && (!type || (r.type || 'OTH') === type) && (!needle
    || [r.key, display(r), r.name, r.name_ar, r.tax_id, r.city, r.country_code].join(' ').toLowerCase().includes(needle)))
  const statusOf = (r: Row) => !r.is_active || r.local?.is_active === false ? { t: 'INACTIVE', c: C.faint }
    : r.approval === 'pending' ? { t: 'AWAITING APPROVAL', c: C.amber } : r.approval === 'rejected' ? { t: 'REJECTED', c: C.red }
    : r.id && /^TMP-/i.test(r.tax_id || '') ? { t: 'TEMP ID', c: C.purple } : null
  const types = Array.from(new Set(rows.filter(r => isPlatform || ['VND', 'CUS', 'LSP'].includes(r.type)).map(r => r.type || 'OTH'))).sort((a, b) => (TYPE_ORDER.indexOf(a) + 1 || 99) - (TYPE_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b))
  // Classification → country → company
  const tree = useMemo(() => {
    const byType = new Map<string, Map<string, Row[]>>()
    for (const r of filtered) {
      const t = r.type || 'OTH', c = (r.country_code || '—').toUpperCase()
      if (!byType.has(t)) byType.set(t, new Map())
      const m = byType.get(t)!
      if (!m.has(c)) m.set(c, [])
      m.get(c)!.push(r)
    }
    return types.filter(t => byType.has(t)).map(t => {
      const countries = Array.from(byType.get(t)!.entries()).map(([code, rs]) => ({ code, rows: rs }))
        .sort((a, b) => b.rows.length - a.rows.length || countryName(a.code).localeCompare(countryName(b.code)))
      return { type: t, countries, rows: countries.flatMap(c => c.rows), count: countries.reduce((n, c) => n + c.rows.length, 0) }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, type, needle])
  // Everything starts closed; a narrow search opens the groups that hold the matches
  const autoOpen = !!needle && filtered.length <= 60
  const isOpen = (k: string) => openMap[k] ?? (autoOpen && (!k.startsWith('p:') || filtered.length === 1))
  const flip = (k: string) => setOpenMap(o => ({ ...o, [k]: !isOpen(k) }))

  function partnerBlock(r: Row) {
    const k = `p:${r.key}`
    const o = isOpen(k)
    const st = statusOf(r)
    const cn = r.company_id ? connOf.get(r.company_id) : undefined
    return (
      <div key={r.key} style={{ border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 10px', marginTop: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Toggle open={o} onClick={() => flip(k)} label={display(r)} />
          <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: st?.t === 'INACTIVE' ? C.faint : C.text }}>{display(r)}</span>
          {st && <Badge color={st.c}>{st.t}</Badge>}
          {cn && <Badge color={cn.status === 'approved' ? C.green : cn.status === 'rejected' ? C.red : C.amber}>{cn.status === 'approved' ? 'ON PORTAL · CONNECTED' : cn.status === 'rejected' ? 'ON PORTAL · DECLINED' : 'ON PORTAL · WAITING'}</Badge>}
          <span style={meta}>{[r.key, r.tax_id && `TAX ${r.tax_id}`, r.city].filter(Boolean).join(' · ')}</span>
          <span style={{ flex: 1 }} />
          {o && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {canManage && r.approval === 'pending' && <Btn small color={C.green} disabled={busy} onClick={() => decide(r, true)}>APPROVE</Btn>}
            {canManage && r.approval === 'pending' && <Btn small variant="ghost" color={C.red} disabled={busy} onClick={() => decide(r, false)}>REJECT</Btn>}
            {canManage && r.company_id && !cn && <Btn small variant="ghost" color={C.blue} onClick={() => setOpen(r)}>PEOPLE</Btn>}
            {canManage && r.local && <Btn small variant="ghost" color={C.sec} onClick={() => openEdit(r)}>EDIT</Btn>}
            {canManage && r.local && <Btn small variant="ghost" color={C.red} onClick={() => askRemove(r)}>REMOVE</Btn>}
          </div>}
        </div>
        {o && (
          <div style={{ margin: '6px 0 0 22px' }}>
            {(r.local?.alias || r.name_ar) && <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, paddingBottom: 2 }}>{[r.local?.alias ? r.name : '', r.name_ar].filter(Boolean).join(' · ')}</div>}
            {(r.local?.contact_email || r.local?.contact_phone || r.local?.notes) && (
              <div style={{ ...meta, paddingBottom: 2 }}>{[r.local?.contact_email, r.local?.contact_phone, r.local?.notes].filter(Boolean).join(' · ')}</div>
            )}
            <PartnerTree company={company} prt={r.key} version={ver[r.key] || 0} canW={canW} openRec={openRec} />
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <style dangerouslySetInnerHTML={{ __html: TREE_CSS }} />
      <PageHeader kicker={(companyName || 'ALL COMPANIES').toUpperCase()} title="PARTNERS"
        sub="EXTERNAL COMPANIES — MASTER DATA PARTNERS. ORDERS, SHIPMENTS AND STEPS USE THIS LIST."
        right={!company ? undefined : <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {company === tenantId && <CompanyColumnsButton code="PRT" onChanged={() => { withCompanyCols(supabase, mdTables, tenantId).then(l => setMdTables(l)) }} />}
          {canManage ? <Btn onClick={() => { reset(); setAdding(true) }}>+ ADD PARTNER</Btn>
          : allowed.length ? <Btn onClick={() => setReq({ name: '', tax: '', country: 'EG', category: allowed[0] })}>+ REQUEST NEW PARTNER</Btn> : null}</div>} />

      {isPlatform && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
          <select aria-label="Company" value={company} onChange={e => { setCompany(e.target.value); setOpenMap({}); setLimit({}) }}
            style={{ background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, padding: '6px 10px', fontFamily: exo, fontSize: 13 }}>
            <option value="">Choose a company…</option>
            {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      {canManage && conns.length > 0 && (
        <Panel style={{ marginBottom: 14 }} title={`COMPANY CONNECTIONS · ${conns.filter(c => c.can_decide && c.status === 'pending').length} WAITING FOR YOU`} id="connections">
          <div style={{ padding: '8px 16px 4px', fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
            These companies run on the portal themselves. Once connected, each side sees the orders the other made with it, tagged with the company name, and can link them to its own orders. Neither side sees the other&apos;s own data or people.
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><Th>COMPANY</Th><Th>TAX ID</Th><Th>WHO ASKED</Th><Th>STATUS</Th><Th /></tr></thead>
            <tbody>{conns.map(c => (
              <tr key={c.id}>
                <Td style={{ color: C.text, fontWeight: 600 }}>{c.company}</Td>
                <Td style={{ fontFamily: mono, fontSize: 13 }}><span style={{ color: C.orange }}>{c.country}</span> {c.tax_id}</Td>
                <Td style={{ color: C.sec }}>{c.direction === 'outgoing' ? `You added them${c.relation ? ` as ${relLabel(c.relation)}` : ''}` : `They added you${c.relation ? ` as ${relLabel(c.relation)}` : ''}`}</Td>
                <Td>{c.status === 'approved' ? <Badge color={C.green}>CONNECTED</Badge> : c.status === 'rejected' ? <Badge color={C.red}>DECLINED</Badge>
                  : <Badge color={C.amber}>{c.direction === 'outgoing' ? 'WAITING FOR THEM' : 'WAITING FOR YOU'}</Badge>}</Td>
                <Td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {c.can_decide && <Btn small color={C.green} disabled={busy} onClick={() => decideConn(c, true)}>CONNECT</Btn>}
                  {c.can_decide && c.status === 'pending' && <span style={{ marginLeft: 6 }}><Btn small variant="ghost" color={C.red} disabled={busy} onClick={() => decideConn(c, false)}>DECLINE</Btn></span>}
                </Td>
              </tr>))}
            </tbody>
          </table>
        </Panel>
      )}
      {/* Diagram */}
      <Panel title="HIERARCHY" right={<Btn small variant="ghost" color={C.muted} onClick={() => setDiagramOpen(o => !o)}>{diagramOpen ? 'HIDE' : 'SHOW'}</Btn>}>
        {diagramOpen && (!company ? <Empty>CHOOSE A COMPANY</Empty> : loading ? <Empty>LOADING…</Empty> : (
          <div className="byk-tree"><ul><li>
            <div className="byk-node" style={{ borderColor: C.blue, textAlign: 'center' }}>
              <div style={{ fontFamily: exo, fontWeight: 700, fontSize: 13, color: C.text }}>Partners</div>
              <div style={meta}>{companyName} · {plural(filtered.length, 'COMPANY')}</div>
            </div>
            {tree.length > 0 && <ul>{tree.map(g => (
              <li key={g.type}>
                <div className="byk-node" style={{ borderColor: C.orange }}>
                  <div style={{ fontFamily: exo, fontWeight: 700, fontSize: 13, color: C.text }}>{TYPE_LABEL[g.type] || g.type}</div>
                  <div style={meta}>{plural(g.count, 'COMPANY')}</div>
                </div>
                <div className="byk-stack">
                  {g.countries.slice(0, 6).map(c => (
                    <div key={c.code} className="byk-node"><span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>{countryName(c.code)}</span> <span style={meta}>{c.rows.length.toLocaleString()}</span></div>
                  ))}
                  {g.countries.length > 6 && <div className="byk-node" style={meta}>+ {plural(g.countries.length - 6, 'MORE COUNTRY').replace('COUNTRYS', 'COUNTRIES')}</div>}
                </div>
              </li>))}</ul>}
          </li></ul></div>
        ))}
      </Panel>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', margin: '18px 0 8px' }}>
        <Input value={q} onChange={e => { setQ(e.target.value); setLimit({}) }} placeholder="Search name, Arabic name, tax ID, code or city…" style={{ maxWidth: 340 }} />
        <select aria-label="Type" value={type} onChange={e => { setType(e.target.value); setLimit({}) }}
          style={{ background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, padding: '7px 10px', fontFamily: exo, fontSize: 13 }}>
          <option value="">All classifications</option>
          {types.map(t => <option key={t} value={t}>{TYPE_LABEL[t] || t}</option>)}
        </select>
        <span style={meta}>{plural(tree.length, 'CLASSIFICATION')} · {tree.reduce((n, g) => n + g.countries.length, 0).toLocaleString()} COUNTRIES · {filtered.length.toLocaleString()} OF {rows.length.toLocaleString()} COMPANIES</span>
        <span style={{ flex: 1 }} />
        <Btn small variant="ghost" color={C.muted} title="Opens every classification and country; companies stay closed"
          onClick={() => setOpenMap(Object.fromEntries(tree.flatMap(g => [[g.type, true], ...g.countries.map(c => [`${g.type}/${c.code}`, true])])))}>EXPAND ALL</Btn>
        <Btn small variant="ghost" color={C.muted} onClick={() => setOpenMap(Object.fromEntries(tree.flatMap(g => [[g.type, false], ...g.countries.map(c => [`${g.type}/${c.code}`, false])])))}>COLLAPSE ALL</Btn>
      </div>

      {!company ? <Panel><Empty>CHOOSE A COMPANY</Empty></Panel> : loading ? <Panel><Empty>LOADING…</Empty></Panel> : tree.length === 0 ? (
        <Panel><Empty>{rows.length ? 'NO PARTNERS MATCH' : 'NO PARTNERS YET — ADD ONE BY TAX ID'}</Empty></Panel>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {tree.map(g => {
            const o = isOpen(g.type)
            const waiting = g.rows.filter(r => r.approval === 'pending').length
            return (
              <Panel key={g.type}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: o ? `1px solid ${C.border}` : 'none', flexWrap: 'wrap' }}>
                  <Toggle open={o} onClick={() => flip(g.type)} label={TYPE_LABEL[g.type] || g.type} />
                  <span style={{ fontFamily: exo, fontWeight: 700, fontSize: 15, color: C.text }}>{TYPE_LABEL[g.type] || g.type}</span>
                  <Badge color={C.orange}>{g.type}</Badge>
                  <span style={meta}>{plural(g.countries.length, 'COUNTRY').replace('COUNTRYS', 'COUNTRIES')} · {plural(g.count, 'COMPANY').replace('COMPANYS', 'COMPANIES')}
                    {waiting > 0 && <> · <span style={{ color: C.amber }}>{waiting} AWAITING APPROVAL</span></>}</span>
                </div>
                {o && (
                  <div style={{ padding: '4px 14px 14px 38px' }}>
                    {g.countries.map(c => {
                      const ck = `${g.type}/${c.code}`
                      const co = isOpen(ck)
                      const lim = limit[ck] || PAGE
                      return (
                        <div key={ck} style={{ border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 10px', marginTop: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <Toggle open={co} onClick={() => flip(ck)} label={countryName(c.code)} />
                            <span style={{ fontFamily: mono, fontSize: 12, color: C.orange }}>{c.code === '—' ? '' : c.code}</span>
                            <span style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.text }}>{countryName(c.code)}</span>
                            <span style={meta}>{plural(c.rows.length, 'COMPANY').replace('COMPANYS', 'COMPANIES')}</span>
                          </div>
                          {co && (
                            <div style={{ margin: '6px 0 0 22px' }}>
                              {c.rows.slice(0, lim).map(partnerBlock)}
                              {c.rows.length > lim && (
                                <div style={{ paddingTop: 8 }}><Btn small variant="ghost" onClick={() => setLimit(m => ({ ...m, [ck]: lim + PAGE * 5 }))}>SHOW MORE ({(c.rows.length - lim).toLocaleString()} LEFT)</Btn></div>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </Panel>
            )
          })}
        </div>
      )}

      {/* Request a new stakeholder (Sales, Purchasing, Logistics) */}
      <Drawer open={!!req} onClose={() => setReq(null)} kicker="REQUEST NEW PARTNER" title="NEW COMPANY" width={480}
        footer={<>
          <Btn variant="ghost" color={C.muted} onClick={() => setReq(null)}>CANCEL</Btn>
          <Btn disabled={busy} onClick={sendRequest}>{busy ? 'SENDING…' : 'SEND FOR APPROVAL'}</Btn>
        </>}>
        {req && <>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
            If the company is already a partner, it is used straight away. Otherwise it is added to the partners list and waits for the Logistics Manager's approval.
          </div>
          <Field label="COMPANY NAME" required><Input value={req.name} onChange={e => setReq({ ...req, name: e.target.value })} /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 10 }}>
            <Field label="COUNTRY" required><Input value={req.country} maxLength={2} onChange={e => setReq({ ...req, country: e.target.value.toUpperCase() })} /></Field>
            <Field label="TAX ID"><Input value={req.tax} onChange={e => setReq({ ...req, tax: e.target.value })} placeholder="Empty = temporary ID until verified" /></Field>
          </div>
          <Field label="TYPE"><Select value={req.category} onChange={v => setReq({ ...req, category: v })} options={allowed.map(a => ({ value: a, label: REQ_LABEL[a] || a }))} /></Field>
        </>}
      </Drawer>

      {/* People of a stakeholder company */}
      <Drawer open={!!open} onClose={() => setOpen(null)} width={860} kicker="PARTNER COMPANY" title={open?.name.toUpperCase() || ''}>
        {open?.company_id && <CompanyPeople companyId={open.company_id} companyType="stakeholder" viewerRole={viewerRole} viewerId={viewerId} />}
      </Drawer>

      {/* Edit my company's view of a stakeholder */}
      <Drawer open={!!edit} onClose={() => setEdit(null)} kicker="EDIT PARTNER" title={(edit?.name || '').toUpperCase()} width={480}
        footer={<>
          <Btn variant="ghost" color={C.red} onClick={() => edit && askRemove(edit)}>REMOVE FROM MY LIST</Btn>
          <span style={{ flex: 1 }} />
          <Btn variant="ghost" color={C.muted} onClick={() => setEdit(null)}>CANCEL</Btn>
          <Btn disabled={busy} onClick={saveEdit}>{busy ? 'SAVING…' : 'SAVE'}</Btn>
        </>}>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, padding: '10px 12px' }}>
          These changes apply to <b>{companyName}</b> only, and to its master-data party. Other companies that work with {edit?.name} keep their own settings. The company is identified by its country and Tax ID ({edit?.country_code} {edit?.tax_id}); that never changes.
        </div>
        <Field label="NAME IN YOUR LIST"><Input value={ef.alias || ''} onChange={e => setEf(x => ({ ...x, alias: e.target.value }))} placeholder={edit?.name} /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="CATEGORY FOR YOU"><Select value={ef.category || ''} onChange={v => setEf(x => ({ ...x, category: v }))} placeholder={`Same as theirs (${(edit?.category || '').replace('_', ' ')})`}
            options={CATEGORIES.map(c => ({ value: c, label: c.replace('_', ' ') }))} /></Field>
          <Field label="STATUS FOR YOU"><Select value={ef.active || 'Y'} onChange={v => setEf(x => ({ ...x, active: v }))} options={[{ value: 'Y', label: 'Active' }, { value: 'N', label: 'Inactive' }]} /></Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="CONTACT EMAIL"><Input value={ef.contact_email || ''} onChange={e => setEf(x => ({ ...x, contact_email: e.target.value }))} /></Field>
          <Field label="CONTACT PHONE"><Input value={ef.contact_phone || ''} onChange={e => setEf(x => ({ ...x, contact_phone: e.target.value }))} /></Field>
        </div>
        <Field label="NOTES"><Input value={ef.notes || ''} onChange={e => setEf(x => ({ ...x, notes: e.target.value }))} /></Field>
      </Drawer>

      {/* Remove from my list */}
      <Drawer open={!!removing} onClose={() => setRemoving(null)} kicker="REMOVE PARTNER" title={(removing ? display(removing.row) : '').toUpperCase()} width={460}
        footer={<>
          <Btn variant="ghost" color={C.muted} onClick={() => setRemoving(null)}>KEEP</Btn>
          <Btn color={C.red} disabled={busy || (removing?.open || 0) > 0} onClick={confirmRemove}>{busy ? 'REMOVING…' : 'REMOVE FROM MY LIST'}</Btn>
        </>}>
        <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, lineHeight: 1.7 }}>
          {removing && removing.open > 0 ? (
            <span style={{ color: C.amber }}>{removing.open} open shipment step{removing.open === 1 ? ' is' : 's are'} still with this partner. Finish them, or assign those steps to someone else under Step Assignment, then remove it.</span>
          ) : <>
            It disappears from <b>{companyName}</b>'s partner list and from your master-data parties. Nothing is deleted for anyone else:
            the company, its people and other companies' links to it stay as they are. You can add it back later by its Tax ID.
            {removing && removing.assignments > 0 && <div style={{ marginTop: 10, color: C.amber }}>{removing.assignments} step assignment{removing.assignments === 1 ? '' : 's'} in your processes point to its departments. They will be cleared, so those steps need a new owner.</div>}
          </>}
        </div>
      </Drawer>

      {/* Tax ID flow */}
      <Drawer open={adding} onClose={() => setAdding(false)} kicker="ADD PARTNER" title="FIND BY TAX ID" width={480}
        footer={!look ? <>
          <Btn variant="ghost" color={C.muted} onClick={() => setAdding(false)}>CANCEL</Btn>
          <Btn disabled={busy || !tax.trim()} onClick={lookup}>{busy ? 'CHECKING…' : 'CHECK TAX ID'}</Btn>
        </> : look.match === 'external' && !look.linked ? <>
          <Btn variant="ghost" color={C.muted} onClick={reset}>BACK</Btn>
          <Btn disabled={busy} onClick={linkExisting}>{busy ? 'LINKING…' : `YES, LINK ${look.name?.toUpperCase()}`}</Btn>
        </> : look.match === 'portal' && !look.linked ? <>
          <Btn variant="ghost" color={C.muted} onClick={reset}>BACK</Btn>
          <Btn disabled={busy} onClick={connectPortal}>{busy ? 'SENDING…' : 'ADD AND ASK TO CONNECT'}</Btn>
        </> : look.match === 'none' ? <>
          <Btn variant="ghost" color={C.muted} onClick={reset}>BACK</Btn>
          <Btn disabled={busy || !f.name} onClick={createNew}>{busy ? 'CREATING…' : 'CREATE PARTNER'}</Btn>
        </> : <Btn variant="ghost" color={C.muted} onClick={reset}>BACK</Btn>}>
        <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 10 }}>
          <Field label="COUNTRY" required>
            <Input value={country} disabled={!!look} maxLength={2} onChange={e => setCountry(e.target.value.toUpperCase())} placeholder="EG" />
          </Field>
          <Field label="TAX ID" required>
            <Input value={tax} disabled={!!look} onChange={e => setTax(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !look) lookup() }} placeholder="e.g. 100-261-175" />
          </Field>
        </div>
        {!look && <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, lineHeight: 1.5 }}>The same Tax ID can exist in two countries, so a company is found by its country and Tax ID together.</div>}

        {look?.match === 'partner' && (
          <div style={{ fontFamily: exo, fontSize: 14, color: C.green, lineHeight: 1.6 }}>
            {look.name} ({look.key}) is already in your Master Data partners, so it is already in this list. Orders and shipments can use it straight away.
          </div>
        )}
        {look?.match === 'internal' && (
          <div style={{ fontFamily: exo, fontSize: 14, color: C.amber, lineHeight: 1.6 }}>
            This Tax ID is your own company ({look.name}). People in your own company are Portal Client Internal Users — set them up under <Link href="/organisation" style={{ color: C.amber }}>Organisation</Link> and Users.
          </div>
        )}
        {look?.match === 'portal' && (
          <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, padding: 14 }}>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginBottom: 6 }}>THIS COMPANY ALREADY USES THE PORTAL</div>
            <div style={{ fontFamily: exo, fontSize: 15, fontWeight: 700, color: C.text }}>{look.name}</div>
            {look.linked ? (
              <div style={{ fontFamily: exo, fontSize: 13, color: C.green, marginTop: 6 }}>It is already in your list. See Company connections at the top of this page.</div>
            ) : <>
              <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6 }}>
                It runs its own account, so you can&apos;t add its people, branches or departments. Adding it puts it in your partners and asks its Logistics Manager to connect. Once they agree, each side sees the orders the other made with it.
              </div>
              <Field label="THEY ARE YOUR"><Select value={f.category} onChange={v => setF(x => ({ ...x, category: v }))} options={CATEGORIES.map(c => ({ value: c, label: c.replace('_', ' ') }))} /></Field>
            </>}
          </div>
        )}
        {look?.match === 'external' && look.linked && (
          <div style={{ fontFamily: exo, fontSize: 14, color: C.green }}>{look.name} is already in your partner list.</div>
        )}
        {look?.match === 'external' && !look.linked && (
          <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, padding: 14 }}>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginBottom: 6 }}>EXISTING COMPANY FOUND</div>
            <div style={{ fontFamily: exo, fontSize: 15, fontWeight: 700, color: C.text }}>{look.name}</div>
            <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6 }}>Is this the company you mean? Linking adds it to your list so you can assign steps to its departments. Its own admin keeps managing its people.</div>
          </div>
        )}
        {look?.match === 'none' && (
          <>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.green, letterSpacing: '0.03em' }}>NO COMPANY WITH THIS TAX ID — CREATE A NEW ACCOUNT</div>
            <Field label="COMPANY NAME" required><Input value={f.name || ''} onChange={e => setF(x => ({ ...x, name: e.target.value }))} /></Field>
            <Field label="CATEGORY"><Select value={f.category} onChange={v => setF(x => ({ ...x, category: v }))} options={CATEGORIES.map(c => ({ value: c, label: c.replace('_', ' ') }))} /></Field>
            <div style={{ height: 1, background: C.border, margin: '4px 0' }} />
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>DESIGNATED EXTERNAL ADMIN (OPTIONAL NOW)</div>
            <Field label="FULL NAME"><Input value={f.admin_name || ''} onChange={e => setF(x => ({ ...x, admin_name: e.target.value }))} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '130px 90px 1fr', gap: 10 }}>
              <Field label="ID TYPE"><Select value={f.admin_id_type || 'NID'} onChange={v => setF(x => ({ ...x, admin_id_type: v }))} options={[{ value: 'NID', label: 'National ID' }, { value: 'PASSPORT', label: 'Passport' }]} /></Field>
              <Field label="ISSUED IN"><Input maxLength={2} value={f.admin_id_country ?? country} onChange={e => setF(x => ({ ...x, admin_id_country: e.target.value.toUpperCase() }))} /></Field>
              <Field label="NUMBER"><Input value={f.admin_nid || ''} onChange={e => setF(x => ({ ...x, admin_nid: e.target.value }))} /></Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="USERNAME"><Input value={f.admin_username || ''} onChange={e => setF(x => ({ ...x, admin_username: e.target.value }))} placeholder="First.Last" /></Field>
              <Field label="TEMP PASSWORD"><Input type="password" autoComplete="new-password" value={f.admin_password || ''} onChange={e => setF(x => ({ ...x, admin_password: e.target.value }))} /></Field>
            </div>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>A DEFAULT “SALES” DEPARTMENT IS CREATED AUTOMATICALLY. THE ADMIN CAN RENAME IT AND ADD MORE.</div>
          </>
        )}
      </Drawer>
      {/* One partner record: company, classification, country, branch, department or person */}
      {rec && (
        <RowDrawer t={rec.t} tables={mdTables} supabase={supabase} editRow={rec.editRow as any}
          setEditRow={(v: any) => setRec(r => (v && r ? { ...r, editRow: v } : null))}
          canWrite={canW(rec.t.code)} companies={[]} showCompany={false} assignable={false} myTenant={tenantId} isAdmin={isPlatform}
          onSave={saveRec} onDelete={deleteRec} />
      )}
      {node}
    </div>
  )
}
