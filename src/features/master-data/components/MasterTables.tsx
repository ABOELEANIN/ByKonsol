'use client'

import { useMemo, useRef, useState, useCallback, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useToast, errMsg, C, Input, Btn, Empty, mono, exo, Badge, orb, Th, Td } from '@/shared/ui/kit'
import { allMdxTables, deleteMdxRow, findMdxRow } from '../data/tables'
import { mdxCounts, mdxMyLevels, mdxPage, mdxUpsertRow } from '../data/masterData'
import CompanyColumnsButton, { withCompanyCols, keepCompanyVals } from './CompanyColumns'
import { companyRows } from '@/infra/session/companies'
import { Chevron } from '@/shared/ui/Collapse'
import { PLATFORM, PAGE, Picture, blank, keyOf, gc, LV_COLOR, LV_SHORT, ROLE_COLS } from './masterTablesShared'
import type { EditRow, Me, Tbl, Level, Row, RowData } from './masterTablesShared'
import { RowDrawer } from './RowDrawer'
import { TableDesigner } from './TableDesigner'
import { ImportDrawer } from './ImportDrawer'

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
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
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
  const [editRow, setEditRow] = useState<EditRow | null>(null)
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
    // counting every list takes seconds: the numbers fill in later, the lists do not wait for them
    mdxCounts(supabase).then(({ data: c }) => {
      if (c) setCounts(Object.fromEntries(c.map(r => [r.table_id, Number(r.n)])))
    })
    const [{ data: t }, { data: l }] = await Promise.all([allMdxTables(supabase), mdxMyLevels(supabase)])
    let list = (await withCompanyCols(supabase, (t || []) as unknown as Tbl[], me.tenant_id)) as Tbl[]
    if (only?.length)
      list = list.filter(x => only.includes(x.code)).sort((a, b) => only.indexOf(a.code) - only.indexOf(b.code))
    setTables(list)
    setLevels(Object.fromEntries((l || []).map(r => [r.table_id, r.lvl])))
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
        .select('id, name, is_platform')
        .neq('account_type', 'none')
        .order('is_platform', { ascending: false })
        .order('name', { ascending: true })
        .then(({ data }) => setCompanies((data || []) as typeof companies))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadRows = useCallback(async () => {
    if (!selId) {
      setRows([])
      setTotal(0)
      return
    }
    setLoading(true)
    const { data, error } = await mdxPage(supabase, {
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
    const r = (data || []) as (Row & { total: number | string })[]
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
  const groups = Array.from(new Set(visible.map(t => (t.scope === 'company' ? 'Organization · ' : '') + t.grp)))

  // ─── Row save / delete ──
  async function saveRow() {
    if (!sel || !editRow) return
    const d: RowData = keepCompanyVals(editRow.row?.data, sel.cols)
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
    if (!tenant) return flash('Choose the organization this row belongs to', false)
    if (editRow.row && editRow.row.row_key !== key) {
      const { error } = await deleteMdxRow(supabase, sel.id, editRow.row.tenant_id, editRow.row.row_key)
      if (error) return flash(errMsg(error), false)
    } else if (!editRow.row) {
      const { data: exists } = await findMdxRow(supabase, sel.id, tenant, key)
      if (exists) return flash(`${key} already exists`, false)
    }
    const { error } = await mdxUpsertRow(supabase, {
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
    const { error } = await deleteMdxRow(supabase, sel.id, editRow.row.tenant_id, editRow.row.row_key)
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
            const items = visible.filter(t => (t.scope === 'company' ? 'Organization · ' : '') + t.grp === g)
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
                          {counts ? (counts[t.id] || 0).toLocaleString() : '…'}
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
                        ? `ORGANIZATION · ${companyName(sel.tenant_id).toUpperCase()}`
                        : 'PER ORGANIZATION'}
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
                      {showCompanyCol && <Th>ORGANIZATION</Th>}
                      {sel.cols.map(c => (
                        <Th key={c.n}>
                          {c.cx ? (
                            <span title={`${c.n} · your organization's column`} style={{ color: '#6366F1' }}>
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
                              {c.t === 'image' ? <Picture src={v} alt={r.row_key} /> : blank(v) ? '' : String(v)}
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
