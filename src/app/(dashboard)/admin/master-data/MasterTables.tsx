'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  C,
  mono,
  orb,
  exo,
  Btn,
  Badge,
  Input,
  Select,
  Field,
  Th,
  Td,
  Empty,
  Drawer,
  useToast,
  errMsg,
} from '@/components/ui/kit'
import { Chevron } from '@/components/ui/Collapse'
import CompanyColumnsButton, { withCompanyCols, keepCompanyVals } from '@/components/master/CompanyColumns'
import { companyRows } from '@/lib/companies'

// ─── Types ──────────────────────────────────────────────────────────────────
type ColType = 'text' | 'number' | 'date' | 'yesno' | 'list'
interface Col {
  n: string
  t: ColType
  ref?: string
  list?: string[]
  req?: boolean
  cx?: boolean
  label?: string
}
interface Tbl {
  id: string
  code: string
  title: string
  grp: string
  kind: string
  descr: string | null
  cols: Col[]
  key_cols: string[]
  scope: 'portal' | 'company'
  tenant_id: string | null
  position: number
  source: string
  access: Access
}
type Level = 'F' | 'R' | 'O' | 'RO' | 'A' | 'N'
interface Access {
  lm: Level
  int: Level
  ext: Level
}
interface Row {
  tenant_id: string
  row_key: string
  data: Record<string, any>
  updated_at: string
  assigned_tenants: string[]
  assigned_departments: string[]
}
interface Me {
  tenant_id: string
  company_name: string
  role: string | null
  isSuperAdmin: boolean
  isPlatformAdmin: boolean
}

const PLATFORM = 'a1000000-0000-0000-0000-000000000001'
const PAGE = 100
const TYPE_LABEL: Record<ColType, string> = {
  text: 'Text',
  number: 'Number',
  date: 'Date',
  yesno: 'Yes / No',
  list: 'List',
}
const GROUP_COLOR: Record<string, string> = {
  General: '#FBBF24',
  Trade: '#38BDF8',
  Transport: '#22C55E',
  Organisation: '#A855F7',
  Partners: '#F97316',
  Sites: '#60A5FA',
  Material: '#34D399',
  Finance: '#FB7185',
  Budget: '#C084FC',
  Transactions: '#94A3B8',
  Custom: '#6366F1',
}
const gc = (g: string) => GROUP_COLOR[g] || '#6366F1'
// Section 6 of the Portal brief — access levels
const LEVELS: { v: Level; label: string; color: string }[] = [
  { v: 'R', label: 'Read', color: '#94A3B8' },
  { v: 'O', label: 'Own company (full)', color: '#22C55E' },
  { v: 'RO', label: 'Read own company', color: '#60A5FA' },
  { v: 'A', label: 'Assigned records only', color: '#FBBF24' },
  { v: 'N', label: 'None', color: '#EF4444' },
]
const LV_SHORT: Record<string, string> = {
  F: 'FULL',
  R: 'READ',
  O: 'OWN CO.',
  RO: 'READ OWN',
  A: 'ASSIGNED',
  N: 'NONE',
}
const LV_COLOR: Record<string, string> = {
  F: '#A855F7',
  R: '#94A3B8',
  O: '#22C55E',
  RO: '#60A5FA',
  A: '#FBBF24',
  N: '#EF4444',
}
const ROLE_COLS: { k: keyof Access; label: string }[] = [
  { k: 'lm', label: 'Logistics Manager' },
  { k: 'int', label: 'Portal Client Internal User' },
  { k: 'ext', label: 'External User' },
]
const isCompanyAccess = (a: Access) => Object.values(a || {}).some(v => v === 'O' || v === 'RO' || v === 'A')
const blank = (v: any) => v === null || v === undefined || v === ''
const keyOf = (t: Tbl, d: Record<string, any>) => {
  const k = (t.key_cols.length ? t.key_cols : [t.cols[0]?.n]).filter(Boolean)
  return k.map(c => String(d[c] ?? '').trim()).join('|')
}

// SheetJS is only needed for imports: load it on demand from the CDN
let xlsxPromise: Promise<any> | null = null
function loadXLSX(): Promise<any> {
  if ((window as any).XLSX) return Promise.resolve((window as any).XLSX)
  if (!xlsxPromise)
    xlsxPromise = new Promise((ok, bad) => {
      const s = document.createElement('script')
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
      s.onload = () => ok((window as any).XLSX)
      s.onerror = () => {
        xlsxPromise = null
        bad(new Error('Could not load the Excel reader'))
      }
      document.head.appendChild(s)
    })
  return xlsxPromise
}

/** only: show just these Master Data table codes (in this order). initial / initialQ: table code and row search to open with. */
export default function MasterTables({
  me,
  only,
  initial,
  initialQ,
}: {
  me: Me
  only?: string[]
  initial?: string
  initialQ?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node: toast } = useToast()
  const flashRef = useRef(flash)
  flashRef.current = flash
  const [tables, setTables] = useState<Tbl[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [levels, setLevels] = useState<Record<string, Level>>({})
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([])
  const [selId, setSelId] = useState<string | null>(null)
  const [listQ, setListQ] = useState('')
  const [closedGroups, setClosedGroups] = useState<Set<string>>(new Set())
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState(0)
  const [q, setQ] = useState('')
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(false)
  const [editRow, setEditRow] = useState<{
    row: Row | null
    data: Record<string, any>
    tenant: string
    at?: string[]
    ad?: string[]
  } | null>(null)
  const [editTbl, setEditTbl] = useState<Tbl | null>(null)
  const [importOpen, setImportOpen] = useState(false)

  const sel = tables.find(t => t.id === selId) || null
  const companyName = useCallback(
    (id: string) =>
      id === PLATFORM
        ? 'Portal'
        : companies.find(c => c.id === id)?.name || (id === me.tenant_id ? me.company_name : '—'),
    [companies, me],
  )

  const loadTables = useCallback(async () => {
    const [{ data: t }, { data: c }, { data: l }] = await Promise.all([
      supabase.from('mdx_tables').select('*').order('position').order('code'),
      supabase.rpc('mdx_counts'),
      supabase.rpc('mdx_my_levels'),
    ])
    let list = (await withCompanyCols(supabase, (t || []) as unknown as Tbl[], me.tenant_id)) as Tbl[]
    if (only?.length)
      list = list.filter(x => only.includes(x.code)).sort((a, b) => only.indexOf(a.code) - only.indexOf(b.code))
    setTables(list)
    setLevels(Object.fromEntries(((l || []) as any[]).map(r => [r.table_id, r.lvl])))
    setCounts(Object.fromEntries(((c || []) as any[]).map(r => [r.table_id, Number(r.n)])))
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase])

  useEffect(() => {
    loadTables().then(t => {
      if (!t.length || selId) return
      const start = (initial && t.find(x => x.code === initial.toUpperCase())) || t[0]
      setSelId(start.id)
      if (initialQ) setTimeout(() => setQ(initialQ), 0)
    })
    if (me.isPlatformAdmin)
      companyRows(supabase)
        .select('id, name')
        .neq('account_type', 'none')
        .order('is_platform', { ascending: false })
        .order('name', { ascending: true })
        .then(({ data }: any) => setCompanies((data || []) as any))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadRows = useCallback(async () => {
    if (!selId) {
      setRows([])
      setTotal(0)
      return
    }
    setLoading(true)
    const { data, error } = await supabase.rpc('mdx_page', {
      p_table: selId,
      p_q: q.trim(),
      p_offset: offset,
      p_limit: PAGE,
    })
    setLoading(false)
    if (error) {
      flashRef.current(errMsg(error), false)
      return
    }
    const r = (data || []) as any[]
    setRows(
      r.map(x => ({
        tenant_id: x.tenant_id,
        row_key: x.row_key,
        data: x.data || {},
        updated_at: x.updated_at,
        assigned_tenants: x.assigned_tenants || [],
        assigned_departments: x.assigned_departments || [],
      })),
    )
    setTotal(r.length ? Number(r[0].total) : 0)
  }, [supabase, selId, q, offset])

  useEffect(() => {
    const h = setTimeout(loadRows, q ? 300 : 0)
    return () => clearTimeout(h)
  }, [loadRows, q])
  useEffect(() => {
    setOffset(0)
  }, [selId, q])

  // ─── Permissions ──
  const canWrite = (t: Tbl | null) =>
    !!t &&
    (me.isPlatformAdmin ||
      (t.scope === 'company' && levels[t.id] === 'O' && (!t.tenant_id || t.tenant_id === me.tenant_id)))
  const writeTenant = (t: Tbl) =>
    t.scope === 'portal' ? PLATFORM : t.tenant_id || (me.isPlatformAdmin ? '' : me.tenant_id)

  // ─── Table list ──
  const visible = tables.filter(
    t => !listQ || (t.code + ' ' + t.title + ' ' + t.grp).toLowerCase().includes(listQ.toLowerCase()),
  )
  const groups = Array.from(new Set(visible.map(t => (t.scope === 'company' ? 'Company · ' : '') + t.grp)))

  // ─── Row save / delete ──
  async function saveRow() {
    if (!sel || !editRow) return
    const d: Record<string, any> = keepCompanyVals(editRow.row?.data, sel.cols)
    for (const c of sel.cols) {
      let v = editRow.data[c.n]
      if (typeof v === 'string') v = v.trim()
      if (c.t === 'number' && !blank(v)) {
        const n = Number(v)
        if (isNaN(n)) return flash(`${c.n} must be a number`, false)
        v = n
      }
      if (!blank(v)) d[c.n] = v
      else if (c.req || sel.key_cols.includes(c.n)) return flash(`${c.n} is required`, false)
    }
    const key = keyOf(sel, d)
    if (!key) return flash('The key is empty', false)
    const tenant = editRow.tenant
    if (!tenant) return flash('Choose the company this row belongs to', false)
    if (editRow.row && editRow.row.row_key !== key) {
      const { error } = await supabase
        .from('mdx_rows')
        .delete()
        .eq('table_id', sel.id)
        .eq('tenant_id', editRow.row.tenant_id)
        .eq('row_key', editRow.row.row_key)
      if (error) return flash(errMsg(error), false)
    } else if (!editRow.row) {
      const { data: exists } = await supabase
        .from('mdx_rows')
        .select('row_key')
        .eq('table_id', sel.id)
        .eq('tenant_id', tenant)
        .eq('row_key', key)
        .maybeSingle()
      if (exists) return flash(`${key} already exists`, false)
    }
    const { error } = await supabase.rpc('mdx_upsert_row', {
      p_row: {
        table_id: sel.id,
        tenant_id: tenant,
        row_key: key,
        data: d,
        updated_at: new Date().toISOString(),
        assigned_tenants: editRow.at || [],
        assigned_departments: editRow.ad || [],
      },
    })
    if (error) return flash(errMsg(error), false)
    flash(editRow.row ? `Saved ${key}` : `Added ${key}`)
    setEditRow(null)
    loadRows()
    loadTables()
  }
  async function deleteRow() {
    if (!sel || !editRow?.row) return
    if (!window.confirm(`Delete ${editRow.row.row_key} from ${sel.title}?`)) return
    const { error } = await supabase
      .from('mdx_rows')
      .delete()
      .eq('table_id', sel.id)
      .eq('tenant_id', editRow.row.tenant_id)
      .eq('row_key', editRow.row.row_key)
    if (error) return flash(errMsg(error), false)
    flash('Deleted')
    setEditRow(null)
    loadRows()
    loadTables()
  }

  const showCompanyCol = !!sel && sel.scope === 'company' && me.isPlatformAdmin && !sel.tenant_id

  return (
    <div className="byk-split" style={{ flex: 1, display: 'flex', minHeight: 0 }}>
      {toast}
      {/* ── Table list ── */}
      <aside
        style={{
          width: 270,
          flexShrink: 0,
          borderRight: `1px solid ${C.border}`,
          background: C.surface,
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
        }}
      >
        <div
          style={{
            padding: 12,
            borderBottom: `1px solid ${C.border}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <Input
            value={listQ}
            onChange={e => setListQ(e.target.value)}
            placeholder={`Search ${tables.length} tables…`}
          />
          {me.isSuperAdmin && !only && (
            <div style={{ display: 'flex', gap: 6 }}>
              <Btn
                small
                onClick={() =>
                  setEditTbl({
                    id: '',
                    code: '',
                    title: '',
                    grp: 'Custom',
                    kind: 'Lookup',
                    descr: '',
                    cols: [
                      { n: 'CODE', t: 'text', req: true },
                      { n: 'NAME', t: 'text' },
                    ],
                    key_cols: ['CODE'],
                    scope: 'portal',
                    tenant_id: null,
                    position: 999,
                    source: 'custom',
                    access: { lm: 'R', int: 'R', ext: 'R' },
                  })
                }
              >
                + NEW TABLE
              </Btn>
              <Btn small variant="ghost" color="#A855F7" onClick={() => setImportOpen(true)}>
                ⇪ IMPORT EXCEL
              </Btn>
            </div>
          )}
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 0' }}>
          {tables.length === 0 && (
            <Empty>NO TABLES YET{me.isSuperAdmin ? ' — IMPORT THE MASTER DATA EXCEL OR CREATE ONE' : ''}</Empty>
          )}
          {groups.map(g => {
            const closed = !closedGroups.has(g)
            const items = visible.filter(t => (t.scope === 'company' ? 'Company · ' : '') + t.grp === g)
            const color = gc(items[0]?.grp || 'Custom')
            return (
              <div key={g}>
                <div
                  onClick={() => {
                    const n = new Set(closedGroups)
                    if (closed) n.add(g)
                    else n.delete(g)
                    setClosedGroups(n)
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 12px 4px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <Chevron
                    collapsed={closed}
                    color={color}
                    size={9}
                    onClick={() => {
                      const n = new Set(closedGroups)
                      if (closed) n.add(g)
                      else n.delete(g)
                      setClosedGroups(n)
                    }}
                  />
                  <span style={{ fontFamily: mono, fontSize: 11, color, letterSpacing: '0.03em' }}>
                    {g.toUpperCase()}
                  </span>
                  <span style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginLeft: 'auto' }}>
                    {items.length}
                  </span>
                </div>
                {!closed &&
                  items.map(t => {
                    const on = t.id === selId
                    return (
                      <button
                        key={t.id}
                        onClick={() => {
                          setSelId(t.id)
                          setQ('')
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          width: '100%',
                          textAlign: 'left',
                          padding: '6px 12px 6px 28px',
                          border: 'none',
                          borderLeft: `2px solid ${on ? color : 'transparent'}`,
                          background: on ? `${color}14` : 'transparent',
                          cursor: 'pointer',
                        }}
                      >
                        <span
                          style={{
                            fontFamily: mono,
                            fontSize: 12,
                            color: on ? color : C.sec,
                            width: 34,
                            flexShrink: 0,
                          }}
                        >
                          {t.code}
                        </span>
                        <span
                          style={{
                            fontFamily: exo,
                            fontSize: 13,
                            color: on ? C.text : C.sec,
                            flex: 1,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t.title}
                        </span>
                        <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
                          {(counts[t.id] || 0).toLocaleString()}
                        </span>
                      </button>
                    )
                  })}
              </div>
            )
          })}
        </div>
      </aside>

      {/* ── Selected table ── */}
      <section style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {!sel ? (
          <Empty>SELECT A TABLE</Empty>
        ) : (
          <>
            <div
              style={{
                padding: '16px 24px',
                borderBottom: `1px solid ${C.border}`,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 16,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ flex: 1, minWidth: 240 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Badge color={gc(sel.grp)}>{sel.code}</Badge>
                  <span
                    style={{ fontFamily: orb, fontWeight: 700, fontSize: 15, color: C.text, letterSpacing: '0.01em' }}
                  >
                    {sel.title}
                  </span>
                  <Badge color={sel.scope === 'portal' ? '#38BDF8' : '#22C55E'}>
                    {sel.scope === 'portal'
                      ? 'PORTAL REFERENCE'
                      : sel.tenant_id
                        ? `COMPANY · ${companyName(sel.tenant_id).toUpperCase()}`
                        : 'PER COMPANY'}
                  </Badge>
                  <Badge>{sel.kind.toUpperCase()}</Badge>
                  {levels[sel.id] && <Badge color={LV_COLOR[levels[sel.id]]}>YOU: {LV_SHORT[levels[sel.id]]}</Badge>}
                </div>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 6, letterSpacing: '0.03em' }}>
                  KEY {sel.key_cols.join(' + ') || sel.cols[0]?.n} · {total.toLocaleString()} ROW
                  {total === 1 ? '' : 'S'}
                  {q ? ' MATCHING' : ''} · {sel.cols.length} COLUMNS
                </div>
                {me.isPlatformAdmin && sel.access && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                    {ROLE_COLS.map(r => (
                      <Badge key={r.k} color={LV_COLOR[sel.access[r.k]] || C.sec}>
                        {r.label.toUpperCase()}: {LV_SHORT[sel.access[r.k]] || '—'}
                      </Badge>
                    ))}
                  </div>
                )}
                {sel.descr && (
                  <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, maxWidth: 900 }}>
                    {sel.descr}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Input
                  value={q}
                  onChange={e => setQ(e.target.value)}
                  placeholder="Search rows…"
                  style={{ width: 220 }}
                />
                {canWrite(sel) && (
                  <Btn onClick={() => setEditRow({ row: null, data: {}, tenant: writeTenant(sel), at: [], ad: [] })}>
                    + ROW
                  </Btn>
                )}
                <CompanyColumnsButton
                  code={sel.code}
                  onChanged={() => {
                    loadTables()
                  }}
                />
                {me.isSuperAdmin && (
                  <Btn
                    variant="ghost"
                    onClick={() =>
                      setEditTbl({ ...JSON.parse(JSON.stringify(sel)), cols: sel.cols.filter(c => !c.cx) })
                    }
                  >
                    ✎ TABLE
                  </Btn>
                )}
              </div>
            </div>

            <div style={{ flex: 1, overflow: 'auto' }}>
              {rows.length === 0 ? (
                <Empty>{loading ? 'LOADING…' : q ? 'NO ROWS MATCH' : 'NO ROWS YET'}</Empty>
              ) : (
                <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
                  <thead style={{ position: 'sticky', top: 0, background: C.surface, zIndex: 1 }}>
                    <tr>
                      {showCompanyCol && <Th>COMPANY</Th>}
                      {sel.cols.map(c => (
                        <Th key={c.n}>
                          {c.cx ? (
                            <span title={`${c.n} · your company's column`} style={{ color: '#6366F1' }}>
                              {(c.label || c.n).toUpperCase()}
                            </span>
                          ) : (
                            c.n
                          )}
                          {sel.key_cols.includes(c.n) ? ' 🔑' : ''}
                        </Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr
                        key={r.tenant_id + r.row_key}
                        onClick={() =>
                          setEditRow({
                            row: r,
                            data: { ...r.data },
                            tenant: r.tenant_id,
                            at: r.assigned_tenants,
                            ad: r.assigned_departments,
                          })
                        }
                        style={{ cursor: 'pointer' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'rgba(56,189,248,0.05)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                      >
                        {showCompanyCol && <Td style={{ whiteSpace: 'nowrap' }}>{companyName(r.tenant_id)}</Td>}
                        {sel.cols.map(c => {
                          const v = r.data[c.n]
                          return (
                            <Td
                              key={c.n}
                              style={{
                                whiteSpace: 'nowrap',
                                maxWidth: 360,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                fontFamily: sel.key_cols.includes(c.n) || c.ref ? mono : exo,
                                color: sel.key_cols.includes(c.n) ? C.text : C.sec,
                                textAlign: c.t === 'number' ? 'right' : 'left',
                              }}
                            >
                              {blank(v) ? '' : String(v)}
                            </Td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {total > PAGE && (
              <div
                style={{
                  padding: '10px 24px',
                  borderTop: `1px solid ${C.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  justifyContent: 'flex-end',
                }}
              >
                <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
                  {offset + 1}–{Math.min(offset + PAGE, total)} OF {total.toLocaleString()}
                </span>
                <Btn
                  small
                  variant="ghost"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE))}
                >
                  ← PREV
                </Btn>
                <Btn small variant="ghost" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
                  NEXT →
                </Btn>
              </div>
            )}
          </>
        )}
      </section>

      {/* ── Row editor ── */}
      {sel && editRow && (
        <RowDrawer
          t={sel}
          tables={tables}
          supabase={supabase}
          editRow={editRow}
          setEditRow={setEditRow}
          canWrite={canWrite(sel)}
          companies={companies}
          showCompany={sel.scope === 'company' && me.isPlatformAdmin && !sel.tenant_id && !editRow.row}
          assignable={sel.access && Object.values(sel.access).includes('A') && canWrite(sel)}
          myTenant={me.tenant_id}
          isAdmin={me.isPlatformAdmin}
          onSave={saveRow}
          onDelete={deleteRow}
        />
      )}

      {/* ── Table designer ── */}
      {editTbl && (
        <TableDesigner
          initial={editTbl}
          tables={tables}
          companies={companies}
          supabase={supabase}
          flash={flash}
          onClose={() => setEditTbl(null)}
          onSaved={async id => {
            setEditTbl(null)
            await loadTables()
            if (id) setSelId(id)
            loadRows()
          }}
        />
      )}

      {importOpen && (
        <ImportDrawer
          supabase={supabase}
          flash={flash}
          companies={companies.filter(c => c.id !== PLATFORM)}
          onClose={() => setImportOpen(false)}
          onDone={async () => {
            const t = await loadTables()
            if (!selId && t.length) setSelId(t[0].id)
            loadRows()
          }}
        />
      )}
    </div>
  )
}

// ─── Row drawer ─────────────────────────────────────────────────────────────
function RowDrawer({
  t,
  tables,
  supabase,
  editRow,
  setEditRow,
  canWrite,
  companies,
  showCompany,
  assignable,
  myTenant,
  isAdmin,
  onSave,
  onDelete,
}: {
  t: Tbl
  tables: Tbl[]
  supabase: any
  editRow: { row: Row | null; data: Record<string, any>; tenant: string; at?: string[]; ad?: string[] }
  setEditRow: (v: any) => void
  canWrite: boolean
  companies: { id: string; name: string }[]
  showCompany: boolean
  assignable: boolean
  myTenant: string
  isAdmin: boolean
  onSave: () => void
  onDelete: () => void
}) {
  const [refKeys, setRefKeys] = useState<Record<string, string[]>>({})
  const [extCos, setExtCos] = useState<{ id: string; name: string }[]>([])
  const [depts, setDepts] = useState<{ id: string; name: string }[]>([])
  const owner = editRow.tenant || (isAdmin ? '' : myTenant)
  useEffect(() => {
    if (!assignable || !owner) return
    // external companies linked to the row's company by Tax ID, and its departments (internal stakeholders)
    supabase
      .rpc('fn_my_partner_companies_j', { p_company: owner, p_with_users: true })
      .then(({ data }: any) =>
        setExtCos(((data || []) as any[]).map((r: any) => ({ id: r.company_id as string, name: r.name as string }))),
      )
    supabase
      .from('departments')
      .select('id, name')
      .eq('company_id', owner)
      .order('name')
      .then(({ data }: any) => setDepts((data || []) as any))
  }, [assignable, owner, supabase])
  const toggle = (k: 'at' | 'ad', id: string) => {
    const cur = new Set(editRow[k] || [])
    if (cur.has(id)) cur.delete(id)
    else cur.add(id)
    setEditRow({ ...editRow, [k]: Array.from(cur) })
  }
  useEffect(() => {
    // offer the referenced table's keys as suggestions
    const refs = Array.from(new Set(t.cols.map(c => c.ref).filter(Boolean))) as string[]
    refs.forEach(async code => {
      const rt = tables.find(x => x.code === code)
      if (!rt) return
      const { data } = await supabase.rpc('mdx_page', { p_table: rt.id, p_q: '', p_offset: 0, p_limit: 500 })
      setRefKeys(k => ({ ...k, [code]: ((data || []) as any[]).map(r => r.row_key) }))
    })
  }, [t, tables, supabase])
  const set = (n: string, v: any) => setEditRow({ ...editRow, data: { ...editRow.data, [n]: v } })
  return (
    <Drawer
      open
      onClose={() => setEditRow(null)}
      width={520}
      kicker={`${t.code} · ${t.title.toUpperCase()}`}
      title={editRow.row ? editRow.row.row_key : 'New row'}
      footer={
        <>
          {editRow.row && canWrite && (
            <Btn variant="ghost" color={C.red} onClick={onDelete}>
              DELETE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={() => setEditRow(null)}>
            {canWrite ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {canWrite && <Btn onClick={onSave}>SAVE</Btn>}
        </>
      }
    >
      {showCompany && (
        <Field label="COMPANY" required>
          <Select
            value={editRow.tenant}
            onChange={v => setEditRow({ ...editRow, tenant: v })}
            options={companies.map(c => ({ value: c.id, label: c.name }))}
          />
        </Field>
      )}
      {t.cols.map(c => {
        const v = editRow.data[c.n] ?? ''
        const isKey = t.key_cols.includes(c.n)
        return (
          <Field
            key={c.n}
            label={c.cx ? `${(c.label || c.n).toUpperCase()} · YOUR COLUMN` : `${c.n}${c.ref ? ` → ${c.ref}` : ''}`}
            required={c.req || isKey}
          >
            {c.t === 'yesno' ? (
              <Select
                value={String(v)}
                onChange={x => set(c.n, x)}
                placeholder="—"
                options={[
                  { value: 'Y', label: 'Yes (Y)' },
                  { value: 'N', label: 'No (N)' },
                ]}
              />
            ) : c.t === 'list' && c.list?.length ? (
              <Select
                value={String(v)}
                onChange={x => set(c.n, x)}
                placeholder="—"
                options={c.list.map(o => ({ value: o, label: o }))}
              />
            ) : (
              <>
                <Input
                  value={String(v)}
                  disabled={!canWrite}
                  type={c.t === 'date' ? 'date' : 'text'}
                  inputMode={c.t === 'number' ? 'decimal' : undefined}
                  list={c.ref ? `ref-${c.n}` : undefined}
                  onChange={e => set(c.n, e.target.value)}
                />
                {c.ref && (
                  <datalist id={`ref-${c.n}`}>
                    {(refKeys[c.ref] || []).map(k => (
                      <option key={k} value={k} />
                    ))}
                  </datalist>
                )}
              </>
            )}
          </Field>
        )
      })}
      {assignable && (
        <div
          style={{
            borderTop: `1px solid ${C.border}`,
            paddingTop: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ fontFamily: mono, fontSize: 12, color: '#FBBF24', letterSpacing: '0.03em' }}>
            ASSIGNED TO · PARTNERS SEE ONLY RECORDS ASSIGNED TO THEM
          </div>
          {!owner ? (
            <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>Choose the company first.</div>
          ) : (
            <>
              <Field label="INTERNAL · DEPARTMENTS">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {depts.length === 0 && (
                    <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No departments yet</span>
                  )}
                  {depts.map(d => (
                    <Chip
                      key={d.id}
                      on={(editRow.ad || []).includes(d.id)}
                      onClick={() => canWrite && toggle('ad', d.id)}
                    >
                      {d.name}
                    </Chip>
                  ))}
                </div>
              </Field>
              <Field label="EXTERNAL · LINKED COMPANIES">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {extCos.length === 0 && (
                    <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
                      No linked partner companies yet
                    </span>
                  )}
                  {extCos.map(c => (
                    <Chip
                      key={c.id}
                      on={(editRow.at || []).includes(c.id)}
                      onClick={() => canWrite && toggle('at', c.id)}
                    >
                      {c.name}
                    </Chip>
                  ))}
                </div>
              </Field>
            </>
          )}
        </div>
      )}
      {editRow.row && (
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
          LAST CHANGED {new Date(editRow.row.updated_at).toLocaleString()}
        </div>
      )}
    </Drawer>
  )
}

// ─── Table designer (Portal Super Admin) ────────────────────────────────────
function TableDesigner({
  initial,
  tables,
  companies,
  supabase,
  flash,
  onClose,
  onSaved,
}: {
  initial: Tbl
  tables: Tbl[]
  companies: { id: string; name: string }[]
  supabase: any
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: (id: string | null) => void
}) {
  const [t, setT] = useState<Tbl>(initial)
  const isNew = !initial.id
  const up = (p: Partial<Tbl>) => setT({ ...t, ...p })
  const setCol = (i: number, p: Partial<Col>) => up({ cols: t.cols.map((c, j) => (j === i ? { ...c, ...p } : c)) })
  const move = (i: number, d: number) => {
    const c = [...t.cols]
    const j = i + d
    if (j < 0 || j >= c.length) return
    ;[c[i], c[j]] = [c[j], c[i]]
    up({ cols: c })
  }
  const groupsList = Array.from(new Set(['Custom', ...tables.map(x => x.grp)]))

  async function save() {
    const code = t.code.trim().toUpperCase()
    if (!/^[A-Z0-9_]{2,12}$/.test(code)) return flash('Code: 2–12 capital letters, digits or _', false)
    if (!t.title.trim()) return flash('Title is required', false)
    const cols = t.cols.map(c => ({ ...c, n: c.n.trim().toUpperCase().replace(/\s+/g, '_') })).filter(c => c.n)
    if (!cols.length) return flash('Add at least one column', false)
    if (new Set(cols.map(c => c.n)).size !== cols.length) return flash('Column names must be unique', false)
    const key_cols = t.key_cols.filter(k => cols.some(c => c.n === k))
    if (!key_cols.length) return flash('Tick at least one key column', false)
    const rec = {
      code,
      title: t.title.trim(),
      grp: t.grp.trim() || 'Custom',
      kind: t.kind,
      descr: t.descr?.trim() || null,
      cols: cols.map(c => ({
        n: c.n,
        t: c.t,
        ...(c.ref ? { ref: c.ref } : {}),
        ...(c.t === 'list' && c.list?.length ? { list: c.list } : {}),
        ...(c.req ? { req: true } : {}),
      })),
      key_cols,
      access: t.access || { lm: 'R', int: 'R', ext: 'R' },
      tenant_id: isCompanyAccess(t.access) ? t.tenant_id || null : null,
      position: t.position,
      updated_at: new Date().toISOString(),
    }
    const res = isNew
      ? await supabase
          .from('mdx_tables')
          .insert({ ...rec, source: 'custom' })
          .select('id')
          .single()
      : await supabase.from('mdx_tables').update(rec).eq('id', t.id).select('id').single()
    if (res.error) return flash(errMsg(res.error), false)
    flash(isNew ? `Table ${code} created` : `Table ${code} saved`)
    onSaved(res.data.id)
  }
  async function remove() {
    if (!window.confirm(`Delete table ${t.code} and ALL its rows? This cannot be undone.`)) return
    const { error } = await supabase.from('mdx_tables').delete().eq('id', t.id)
    if (error) return flash(errMsg(error), false)
    flash(`Table ${t.code} deleted`)
    onSaved(null)
  }

  return (
    <Drawer
      open
      onClose={onClose}
      width={640}
      kicker={isNew ? 'PORTAL SUPER ADMIN' : `${initial.code} · TABLE DESIGN`}
      title={isNew ? 'New table' : t.title}
      footer={
        <>
          {!isNew && (
            <Btn variant="ghost" color={C.red} onClick={remove}>
              DELETE TABLE
            </Btn>
          )}
          <Btn variant="ghost" color={C.sec} onClick={onClose}>
            CANCEL
          </Btn>
          <Btn onClick={save}>{isNew ? 'CREATE TABLE' : 'SAVE TABLE'}</Btn>
        </>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 12 }}>
        <Field label="CODE" required>
          <Input
            value={t.code}
            disabled={!isNew}
            onChange={e => up({ code: e.target.value.toUpperCase() })}
            placeholder="e.g. VSL"
          />
        </Field>
        <Field label="TITLE" required>
          <Input value={t.title} onChange={e => up({ title: e.target.value })} placeholder="e.g. VESSELS" />
        </Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="GROUP">
          <Input value={t.grp} list="grp-list" onChange={e => up({ grp: e.target.value })} />
          <datalist id="grp-list">
            {groupsList.map(g => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </Field>
        <Field label="TYPE">
          <Select
            value={t.kind}
            onChange={v => up({ kind: v })}
            options={['Lookup', 'Master', 'Bridge', 'Transaction'].map(x => ({ value: x, label: x }))}
          />
        </Field>
      </div>
      <Field label="DESCRIPTION">
        <Input value={t.descr || ''} onChange={e => up({ descr: e.target.value })} />
      </Field>

      <Field label="ACCESS · SECTION 6 OWNERSHIP MATRIX">
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 200px',
              gap: 8,
              alignItems: 'center',
              padding: '8px 12px',
              background: C.bg,
              borderBottom: `1px solid ${C.border}`,
            }}
          >
            <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>Super Admin · Portal Admin</span>
            <span style={{ fontFamily: mono, fontSize: 12, color: LV_COLOR.F }}>FULL (always)</span>
          </div>
          {ROLE_COLS.map(r => (
            <div
              key={r.k}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 200px',
                gap: 8,
                alignItems: 'center',
                padding: '6px 12px',
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              <span style={{ fontFamily: exo, fontSize: 13, color: C.text }}>{r.label}</span>
              <Select
                value={t.access?.[r.k] || 'R'}
                onChange={v => up({ access: { ...(t.access || { lm: 'R', int: 'R', ext: 'R' }), [r.k]: v as Level } })}
                options={LEVELS.map(l => ({ value: l.v, label: l.label }))}
                style={{ padding: '6px 8px', fontSize: 13, color: LV_COLOR[t.access?.[r.k] || 'R'] }}
              />
            </div>
          ))}
          <div style={{ padding: '8px 12px', fontFamily: exo, fontSize: 13, color: C.sec, background: C.bg }}>
            {isCompanyAccess(t.access)
              ? 'Per company: each company keeps its own rows (Own company, Read own and Assigned work on those rows).'
              : 'Portal reference: one shared list for every company; only portal admins edit it.'}
          </div>
        </div>
      </Field>
      {isCompanyAccess(t.access) && (
        <Field label="COMPANY">
          <Select
            value={t.tenant_id || ''}
            onChange={v => up({ tenant_id: v || null })}
            placeholder="Every company (each keeps its own rows)"
            options={companies.filter(c => c.id !== PLATFORM).map(c => ({ value: c.id, label: c.name }))}
          />
        </Field>
      )}

      <div>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em' }}>
            COLUMNS · TICK 🔑 FOR THE KEY
          </span>
          <span style={{ marginLeft: 'auto' }}>
            <Btn small variant="ghost" onClick={() => up({ cols: [...t.cols, { n: '', t: 'text' }] })}>
              + COLUMN
            </Btn>
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {t.cols.map((c, i) => (
            <div
              key={i}
              style={{
                display: 'grid',
                gridTemplateColumns: '26px 1fr 96px 110px auto',
                gap: 6,
                alignItems: 'center',
                background: C.bg,
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: 6,
              }}
            >
              <label title="Key column" style={{ cursor: 'pointer', textAlign: 'center' }}>
                <input
                  type="checkbox"
                  checked={t.key_cols.includes(c.n)}
                  disabled={!c.n}
                  onChange={e =>
                    up({ key_cols: e.target.checked ? [...t.key_cols, c.n] : t.key_cols.filter(k => k !== c.n) })
                  }
                />
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <Input
                  value={c.n}
                  placeholder="COLUMN_NAME"
                  onChange={e => {
                    const n = e.target.value.toUpperCase().replace(/\s+/g, '_')
                    up({
                      cols: t.cols.map((x, j) => (j === i ? { ...x, n } : x)),
                      key_cols: t.key_cols.map(k => (k === c.n ? n : k)),
                    })
                  }}
                  style={{ padding: '6px 8px', fontSize: 13 }}
                />
                {c.t === 'list' && (
                  <Input
                    value={(c.list || []).join(', ')}
                    placeholder="Choices, comma separated"
                    onChange={e =>
                      setCol(i, {
                        list: e.target.value
                          .split(',')
                          .map(s => s.trim())
                          .filter(Boolean),
                      })
                    }
                    style={{ padding: '6px 8px', fontSize: 13 }}
                  />
                )}
              </div>
              <Select
                value={c.t}
                onChange={v => setCol(i, { t: v as ColType })}
                options={(Object.keys(TYPE_LABEL) as ColType[]).map(k => ({ value: k, label: TYPE_LABEL[k] }))}
                style={{ padding: '6px 8px', fontSize: 13 }}
              />
              <Select
                value={c.ref || ''}
                onChange={v => setCol(i, { ref: v || undefined })}
                placeholder="No link"
                options={tables.filter(x => x.code !== t.code).map(x => ({ value: x.code, label: `→ ${x.code}` }))}
                style={{ padding: '6px 8px', fontSize: 13 }}
              />
              <div style={{ display: 'flex', gap: 2 }}>
                <button
                  type="button"
                  title="Required"
                  onClick={() => setCol(i, { req: !c.req })}
                  style={{ ...miniBtn, color: c.req ? '#F97316' : C.faint }}
                >
                  *
                </button>
                <button type="button" title="Move up" onClick={() => move(i, -1)} style={miniBtn}>
                  ↑
                </button>
                <button type="button" title="Move down" onClick={() => move(i, 1)} style={miniBtn}>
                  ↓
                </button>
                <button
                  type="button"
                  title="Remove column"
                  onClick={() =>
                    up({ cols: t.cols.filter((_, j) => j !== i), key_cols: t.key_cols.filter(k => k !== c.n) })
                  }
                  style={{ ...miniBtn, color: C.red }}
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
        {!isNew && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginTop: 8 }}>
            Renaming or removing a column does not change values already stored in rows; changing the key does not
            re-key existing rows.
          </div>
        )}
      </div>
    </Drawer>
  )
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        fontFamily: exo,
        fontSize: 13,
        padding: '4px 10px',
        borderRadius: 999,
        cursor: 'pointer',
        border: `1px solid ${on ? '#FBBF24' : 'var(--byk-border)'}`,
        background: on ? 'rgba(251,191,36,0.12)' : 'transparent',
        color: on ? '#FBBF24' : 'var(--byk-sub)',
      }}
    >
      {on ? '✓ ' : ''}
      {children}
    </button>
  )
}
const miniBtn: React.CSSProperties = {
  background: 'transparent',
  border: `1px solid var(--byk-border)`,
  borderRadius: 4,
  color: 'var(--byk-sub)',
  cursor: 'pointer',
  width: 22,
  height: 22,
  fontSize: 13,
  padding: 0,
}

// ─── Import from the MyLogistics Master Data Excel (or any workbook) ────────
interface Plan {
  code: string
  title: string
  grp: string
  kind: string
  key: string[]
  cols: Col[]
  rows: any[][]
  header: string[]
  pick: boolean
  position: number
  perCo: boolean
}

function ImportDrawer({
  supabase,
  flash,
  companies,
  onClose,
  onDone,
}: {
  supabase: any
  flash: (m: string, ok?: boolean) => void
  companies: { id: string; name: string }[]
  onClose: () => void
  onDone: () => void
}) {
  const [plans, setPlans] = useState<Plan[]>([])
  const [owner, setOwner] = useState('')
  const [matrix, setMatrix] = useState<Record<string, Access>>({})
  useEffect(() => {
    supabase
      .rpc('mdx_access_defaults')
      .then(({ data }: any) =>
        setMatrix(Object.fromEntries(((data || []) as any[]).map(m => [m.code, { lm: m.lm, int: m.int, ext: m.ext }]))),
      )
  }, [supabase])
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState('')
  const [fileName, setFileName] = useState('')

  async function readFile(f: File) {
    setProg('Reading the workbook…')
    setFileName(f.name)
    try {
      const XLSX = await loadXLSX()
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' })
      // IDX sheet (MyLogistics export): CODE, TABLE, GROUP, TYPE, KEY, RECORDS …
      const meta: Record<string, { title: string; grp: string; kind: string; key: string[]; pos: number }> = {}
      if (wb.Sheets.IDX) {
        const aoa: any[][] = XLSX.utils.sheet_to_json(wb.Sheets.IDX, { header: 1, defval: '' })
        const h = aoa.findIndex(r => String(r[0]).trim() === 'CODE')
        aoa.slice(h + 1).forEach((r, i) => {
          const code = String(r[0] || '').trim()
          if (!code) return
          meta[code] = {
            title: String(r[1] || code),
            grp: String(r[2] || 'Custom'),
            kind: String(r[3] || 'Lookup'),
            key: String(r[4] || '')
              .split('+')
              .map(s => s.trim())
              .filter(Boolean),
            pos: i,
          }
        })
      }
      const codes = wb.SheetNames.filter((n: string) => n !== 'IDX' && n !== 'REL' && /^[A-Z0-9_]{2,12}$/.test(n))
      const out: Plan[] = []
      for (const code of codes) {
        const aoa: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[code], { header: 1, defval: '', raw: true })
        if (!aoa.length) continue
        const header = aoa[0].map((x: any) => String(x).trim()).filter(Boolean)
        if (!header.length) continue
        const rows = aoa.slice(1).filter(r => r.some((v: any) => v !== '' && v !== null))
        const m = meta[code] || { title: code, grp: 'Custom', kind: 'Lookup', key: [header[0]], pos: 900 + out.length }
        const cols: Col[] = header.map((n: string, ci: number) => {
          const vals = rows.map(r => r[ci]).filter(v => v !== '' && v !== null && v !== undefined)
          const num = vals.length > 0 && vals.every(v => typeof v === 'number')
          const yn = vals.length > 0 && vals.every(v => v === 'Y' || v === 'N')
          const pref = n.endsWith('_CODE') ? n.slice(0, -5) : ''
          const ref = pref && pref !== code && (meta[pref] || codes.includes(pref)) ? pref : undefined
          return { n, t: num ? 'number' : yn ? 'yesno' : 'text', ...(ref ? { ref } : {}) } as Col
        })
        const key = m.key.length && m.key.every(k => header.includes(k)) ? m.key : [header[0]]
        out.push({
          code,
          title: m.title,
          grp: m.grp,
          kind: m.kind,
          key,
          cols,
          rows,
          header,
          pick: m.kind !== 'Transaction',
          position: m.pos,
          perCo: false,
        })
      }
      setPlans(out.sort((a, b) => a.position - b.position))
      setProg(out.length ? '' : 'No table sheets found in this workbook.')
    } catch (e: any) {
      setProg(e?.message || 'Could not read the file')
    }
  }

  const perCo = (p: Plan) => !!matrix[p.code] && isCompanyAccess(matrix[p.code])
  async function run() {
    const todo = plans.filter(p => p.pick)
    if (!todo.length) return
    if (todo.some(perCo) && !owner) return flash('Choose the company that owns the per-company tables', false)
    setBusy(true)
    let done = 0,
      tablesDone = 0
    const totalRows = todo.reduce((s, p) => s + p.rows.length, 0)
    try {
      for (const p of todo) {
        const def = {
          code: p.code,
          title: p.title,
          grp: p.grp,
          kind: p.kind,
          cols: p.cols,
          key_cols: p.key,
          position: p.position,
          source: 'mdm',
        }
        const recs = p.rows
          .map(r => {
            const d: Record<string, any> = {}
            p.header.forEach((h, i) => {
              const v = r[i]
              if (v !== '' && v !== null && v !== undefined) d[h] = v
            })
            return { k: p.key.map(k => String(d[k] ?? '').trim()).join('|'), d }
          })
          .filter(x => x.k.replace(/\|/g, ''))
        const p_tenant = perCo(p) ? owner : null
        if (!recs.length) {
          const { error } = await supabase.rpc('mdx_import', { p_def: def, p_rows: [], p_tenant })
          if (error) throw error
        }
        for (let i = 0; i < recs.length; i += 500) {
          const { error } = await supabase.rpc('mdx_import', { p_def: def, p_rows: recs.slice(i, i + 500), p_tenant })
          if (error) throw new Error(`${p.code}: ${error.message}`)
          done += Math.min(500, recs.length - i)
          setProg(
            `Importing ${p.code} (${tablesDone + 1} of ${todo.length}) · ${done.toLocaleString()} of ${totalRows.toLocaleString()} rows…`,
          )
        }
        tablesDone++
      }
      setProg(`Done: ${tablesDone} tables, ${done.toLocaleString()} rows imported.`)
      flash(`Imported ${tablesDone} tables`)
      onDone()
    } catch (e: any) {
      setProg(e?.message || 'Import failed')
      flash(e?.message || 'Import failed', false)
    }
    setBusy(false)
  }

  const picked = plans.filter(p => p.pick)
  return (
    <Drawer
      open
      onClose={() => !busy && onClose()}
      width={620}
      kicker="PORTAL SUPER ADMIN"
      title="Import master data"
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CLOSE
          </Btn>
          <Btn onClick={run} disabled={busy || !picked.length}>
            {busy ? 'IMPORTING…' : `IMPORT ${picked.length} TABLE${picked.length === 1 ? '' : 'S'}`}
          </Btn>
        </>
      }
    >
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
        Choose the workbook from <b>MyLogistics Master Data → Export Excel</b> (or any workbook with one sheet per
        table, first row = column names). Access follows Section 6: reference tables go into the shared Portal library;
        tables marked <b>PER COMPANY</b> (partners, items, locations, budget, orders…) are loaded as the chosen
        company&apos;s own rows. Rows with the same key are updated; nothing is deleted.
      </div>
      <Field label="COMPANY THAT OWNS THE PER-COMPANY TABLES">
        <Select
          value={owner}
          onChange={setOwner}
          placeholder="Choose a company…"
          options={companies.map(c => ({ value: c.id, label: c.name }))}
        />
      </Field>
      <input
        type="file"
        accept=".xlsx,.xls,.xlsm,.csv"
        disabled={busy}
        onChange={e => e.target.files?.[0] && readFile(e.target.files[0])}
        style={{ fontFamily: exo, fontSize: 13, color: C.sec }}
      />
      {fileName && <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{fileName}</div>}
      {prog && <div style={{ fontFamily: mono, fontSize: 12, color: '#38BDF8', letterSpacing: '0.01em' }}>{prog}</div>}
      {plans.length > 0 && (
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
          <div style={{ display: 'flex', gap: 8, padding: 8, borderBottom: `1px solid ${C.border}`, background: C.bg }}>
            <Btn small variant="ghost" onClick={() => setPlans(plans.map(p => ({ ...p, pick: true })))}>
              ALL
            </Btn>
            <Btn
              small
              variant="ghost"
              onClick={() => setPlans(plans.map(p => ({ ...p, pick: p.kind !== 'Transaction' })))}
            >
              MASTER DATA ONLY
            </Btn>
            <Btn small variant="ghost" onClick={() => setPlans(plans.map(p => ({ ...p, pick: false })))}>
              NONE
            </Btn>
          </div>
          <div style={{ maxHeight: 420, overflowY: 'auto' }}>
            {plans.map((p, i) => (
              <label
                key={p.code}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 10px',
                  borderBottom: `1px solid ${C.border}`,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={p.pick}
                  disabled={busy}
                  onChange={e => setPlans(plans.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)))}
                />
                <span style={{ fontFamily: mono, fontSize: 12, color: gc(p.grp), width: 36 }}>{p.code}</span>
                <span style={{ fontFamily: exo, fontSize: 13, color: C.text, flex: 1 }}>{p.title}</span>
                {perCo(p) && <Badge color="#22C55E">PER COMPANY</Badge>}
                <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
                  {p.grp.toUpperCase()} · {p.kind.toUpperCase()}
                </span>
                <span style={{ fontFamily: mono, fontSize: 12, color: C.sec, width: 64, textAlign: 'right' }}>
                  {p.rows.length.toLocaleString()}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </Drawer>
  )
}
