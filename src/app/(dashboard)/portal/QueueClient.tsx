'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import NotificationsPanel from '@/components/portal/NotificationsPanel'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import {
  Badge,
  C,
  Empty,
  Input,
  PageHeader,
  Panel,
  STATUS_COLORS,
  Select,
  Td,
  Th,
  errMsg,
  mono,
  orb,
  useToast,
} from '@/components/ui/kit'
import { companyMap } from '@/lib/companies'

type Role = 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'
interface QueueRow {
  shipment_step_id: string
  status: string
  due_at: string | null
  started_at: string | null
  completed_at: string | null
  step_id: string
  step_name: string
  step_description: string | null
  phase_name: string
  process_name: string
  shipment_id: string
  shipment_reference: string
  client_company_id: string
  client_company: string
  department_id: string
  department_name: string
  record_count: number
  has_form: boolean
  function_id: string | null
  function_name: string | null
}
interface Dept {
  id: string
  name: string
}

const ALL = 'all'
const DAY = 86400000
const isOpen = (r: QueueRow) => !['COMPLETED', 'SKIPPED'].includes(r.status)
const isLate = (r: QueueRow) => !!r.due_at && new Date(r.due_at).getTime() < Date.now() && isOpen(r)
const dueSoon = (r: QueueRow) =>
  !!r.due_at && isOpen(r) && !isLate(r) && new Date(r.due_at).getTime() - Date.now() <= 7 * DAY
const doneRecently = (r: QueueRow) =>
  r.status === 'COMPLETED' && !!r.completed_at && Date.now() - new Date(r.completed_at).getTime() <= 30 * DAY

/** The figures every department dashboard (and the consolidated one) shows. */
function stats(rows: QueueRow[]) {
  return {
    open: rows.filter(isOpen).length,
    inProgress: rows.filter(r => r.status === 'IN_PROGRESS').length,
    overdue: rows.filter(isLate).length,
    dueSoon: rows.filter(dueSoon).length,
    done30: rows.filter(doneRecently).length,
    shipments: new Set(rows.filter(isOpen).map(r => r.shipment_id)).size,
  }
}

/**
 * Department portals. Every department a person belongs to has its own portal: a dashboard and its own list of steps.
 * Someone in more than one department also gets a consolidated portal that adds them all together.
 * Logistics Managers and Stakeholder Admins see a portal for each department of their company.
 */
export default function QueueClient({
  me,
}: {
  me: { id: string; portal_role: Role | null; company_name: string; isPlatformAdmin: boolean }
}) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [rows, setRows] = useState<QueueRow[]>([])
  const [myDepts, setMyDepts] = useState<Dept[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<string>('')
  const [company, setCompany] = useState('')
  const [status, setStatus] = useState('OPEN')
  const [q, setQ] = useState('')
  const [actingAs, setActingAs] = useState('')
  const [people, setPeople] = useState<{ id: string; full_name: string; portal_role: Role; company: string }[]>([])

  useEffect(() => {
    if (!me.isPlatformAdmin) return
    supabase
      .from('users')
      .select('id,full_name,portal_role,tenant_id')
      .in('portal_role', ['logistics_manager', 'stakeholder_admin', 'stakeholder_user'])
      .eq('is_active', true)
      .order('full_name')
      .then(async ({ data }) => {
        const rows = (data || []) as any[]
        const names = await companyMap(
          supabase,
          rows.map(u => u.tenant_id),
        )
        setPeople(
          rows.map(u => ({
            id: u.id,
            full_name: u.full_name,
            portal_role: u.portal_role,
            company: names.get(u.tenant_id)?.name || '',
          })),
        )
      })
  }, [me.isPlatformAdmin, supabase])

  const viewRole: Role | null = actingAs ? people.find(p => p.id === actingAs)?.portal_role || null : me.portal_role
  const isAdminView = viewRole === 'stakeholder_admin' || viewRole === 'logistics_manager'

  const load = useCallback(async () => {
    setLoading(true)
    const uid = actingAs || me.id
    const [{ data, error }, { data: u }] = await Promise.all([
      supabase.rpc('fn_queue', actingAs ? { p_user: actingAs } : {}),
      supabase.from('users').select('tenant_id,portal_role').eq('id', uid).maybeSingle(),
    ])
    if (error) flash(errMsg(error), false)
    setRows(
      ((data || []) as any[]).map(r => ({
        ...r,
        department_id: r.department_id || 'ME',
        department_name: r.department_name || 'Assigned to me',
        record_count: Number(r.record_count),
      })),
    )
    // The person's own departments; company admins get every department of their company
    const role = (u as any)?.portal_role as Role | undefined
    let list: Dept[] = []
    if (role === 'logistics_manager' || role === 'stakeholder_admin') {
      const { data: d } = await supabase
        .from('departments')
        .select('id,name')
        .eq('company_id', (u as any).tenant_id)
        .order('name')
      list = (d || []) as Dept[]
    } else {
      const { data: ud } = await supabase
        .from('user_departments')
        .select('department_id, departments(name)')
        .eq('user_id', uid)
      list = ((ud || []) as any[])
        .map(r => ({
          id: r.department_id,
          name: (Array.isArray(r.departments) ? r.departments[0] : r.departments)?.name || '?',
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
    }
    setMyDepts(list)
    setLoading(false)
  }, [actingAs, flash, me.id, supabase])
  useEffect(() => {
    load()
  }, [load])

  // Departments that have portals: the person's own, plus any that work arrives from
  const depts = useMemo(() => {
    const m = new Map(myDepts.map(d => [d.id, d.name]))
    rows.forEach(r => {
      if (!m.has(r.department_id)) m.set(r.department_id, r.department_name)
    })
    return Array.from(m.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [myDepts, rows])
  const consolidated = depts.length > 1

  // Open the portal named in the address (?d=…), otherwise the consolidated one (or the only department)
  useEffect(() => {
    if (loading) return
    const want = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('d') || '' : ''
    const ok = (t: string) => (t === ALL ? consolidated : depts.some(d => d.id === t))
    setTab(t => (ok(t) ? t : ok(want) ? want : consolidated ? ALL : depts[0]?.id || ''))
  }, [loading, depts, consolidated])
  function pick(t: string) {
    setTab(t)
    setCompany('')
    if (typeof window !== 'undefined') {
      const u = new URL(window.location.href)
      u.searchParams.set('d', t)
      window.history.replaceState(null, '', u.toString())
    }
  }

  const inTab = tab === ALL || !tab ? rows : rows.filter(r => r.department_id === tab)
  const s = stats(inTab)
  const tabName = tab === ALL ? 'ALL MY DEPARTMENTS' : depts.find(d => d.id === tab)?.name.toUpperCase() || 'MY STEPS'

  const companies = useMemo(
    () => Array.from(new Map(inTab.map(r => [r.client_company_id, r.client_company])).entries()),
    [inTab],
  )
  const shown = inTab.filter(
    r =>
      (!company || r.client_company_id === company) &&
      (status === 'ALL' || (status === 'OPEN' ? isOpen(r) : r.status === status)) &&
      (!q || `${r.step_name} ${r.shipment_reference} ${r.process_name}`.toLowerCase().includes(q.toLowerCase())),
  )
  const grouped = useMemo(() => {
    const m = new Map<string, { name: string; items: QueueRow[] }>()
    shown.forEach(r => {
      const g = m.get(r.client_company_id) || { name: r.client_company, items: [] }
      g.items.push(r)
      m.set(r.client_company_id, g)
    })
    return Array.from(m.values())
  }, [shown])

  // Breakdown table: by department on the consolidated portal, by process on a department portal
  const breakdown = useMemo(() => {
    const key = (r: QueueRow) => (tab === ALL ? r.department_id : r.process_name)
    const label = (r: QueueRow) => (tab === ALL ? r.department_name : r.process_name)
    const m = new Map<string, { id: string; name: string; rows: QueueRow[] }>()
    if (tab === ALL) depts.forEach(d => m.set(d.id, { id: d.id, name: d.name, rows: [] }))
    inTab.forEach(r => {
      const k = key(r)
      const g = m.get(k) || { id: k, name: label(r), rows: [] }
      g.rows.push(r)
      m.set(k, g)
    })
    return Array.from(m.values())
      .map(g => ({ ...g, s: stats(g.rows) }))
      .sort((a, b) => b.s.open - a.s.open || a.name.localeCompare(b.name))
  }, [inTab, tab, depts])

  const tabBtn = (id: string, label: string, count: number, lateN: number) => {
    const on = tab === id
    return (
      <button
        key={id}
        type="button"
        onClick={() => pick(id)}
        aria-pressed={on}
        style={{
          cursor: 'pointer',
          padding: '8px 14px',
          borderRadius: 8,
          border: `1px solid ${on ? C.blue : C.border}`,
          background: on ? `${C.blue}1f` : C.surface,
          color: on ? C.text : C.sec,
          fontFamily: mono,
          fontSize: 12,
          letterSpacing: '0.03em',
          display: 'inline-flex',
          gap: 8,
          alignItems: 'center',
        }}
      >
        {label}
        <span style={{ color: C.blue }}>{count}</span>
        {lateN > 0 && <span style={{ color: C.red }}>{lateN} LATE</span>}
      </button>
    )
  }

  const kpis = [
    { l: 'OPEN', v: s.open, c: C.blue },
    { l: 'IN PROGRESS', v: s.inProgress, c: C.indigo },
    { l: 'OVERDUE', v: s.overdue, c: C.red },
    { l: 'DUE IN 7 DAYS', v: s.dueSoon, c: C.amber },
    { l: 'COMPLETED · 30 DAYS', v: s.done30, c: C.green },
    { l: 'SHIPMENTS IN PROGRESS', v: s.shipments, c: C.purple },
  ]

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={`${me.company_name.toUpperCase()} · ${tab === ALL ? 'CONSOLIDATED PORTAL' : 'DEPARTMENT PORTAL'}`}
        title={tabName}
        sub={
          tab === ALL
            ? `EVERY STEP ACROSS ${depts.length} DEPARTMENTS, IN ONE VIEW`
            : 'STEPS ASSIGNED TO THIS DEPARTMENT — ANY MEMBER CAN ACTION THEM'
        }
        right={
          me.isPlatformAdmin ? (
            <div style={{ width: 320 }}>
              <div
                style={{ fontFamily: mono, fontSize: 11, color: C.purple, letterSpacing: '0.03em', marginBottom: 4 }}
              >
                ACTING AS
              </div>
              <Select
                value={actingAs}
                onChange={v => {
                  setActingAs(v)
                  setTab('')
                }}
                placeholder="— myself (Super Admin) —"
                options={people.map(p => ({
                  value: p.id,
                  label: `${p.full_name} · ${p.portal_role.replace('_', ' ')}`,
                  group: p.company,
                }))}
              />
            </div>
          ) : undefined
        }
      />
      {!actingAs && <NotificationsPanel />}

      {!loading && depts.length > 0 && (
        <div
          role="tablist"
          aria-label="Portals"
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}
        >
          {consolidated && tabBtn(ALL, 'ALL MY DEPARTMENTS', rows.filter(isOpen).length, rows.filter(isLate).length)}
          {depts.map(d => {
            const r = rows.filter(x => x.department_id === d.id)
            return tabBtn(d.id, d.name.toUpperCase(), r.filter(isOpen).length, r.filter(isLate).length)
          })}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))',
          gap: 12,
          marginBottom: 16,
        }}
      >
        {kpis.map(k => (
          <div
            key={k.l}
            style={{
              background: C.surface,
              border: `1px solid ${C.border}`,
              borderTop: `2px solid ${k.c}`,
              borderRadius: 10,
              padding: '14px 18px',
            }}
          >
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginBottom: 6 }}>
              {k.l}
            </div>
            <div style={{ fontFamily: orb, fontWeight: 900, fontSize: 24, color: k.v ? k.c : C.faint }}>
              {loading ? '…' : k.v}
            </div>
          </div>
        ))}
      </div>

      {!loading && breakdown.length > 0 && (
        <Panel title={tab === ALL ? 'BY DEPARTMENT' : 'BY PROCESS'} style={{ marginBottom: 16 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>{tab === ALL ? 'DEPARTMENT' : 'PROCESS'}</Th>
                <Th>OPEN</Th>
                <Th>IN PROGRESS</Th>
                <Th>OVERDUE</Th>
                <Th>DUE IN 7 DAYS</Th>
                <Th>COMPLETED · 30 DAYS</Th>
                <Th>SHIPMENTS</Th>
              </tr>
            </thead>
            <tbody>
              {breakdown.map(b => (
                <tr
                  key={b.id}
                  onClick={tab === ALL ? () => pick(b.id) : undefined}
                  style={{ cursor: tab === ALL ? 'pointer' : undefined }}
                >
                  <Td style={{ color: C.text, fontWeight: 600 }}>
                    {b.name}
                    {tab === ALL && (
                      <span style={{ fontFamily: mono, fontSize: 12, color: C.blue, marginLeft: 8 }}>
                        OPEN PORTAL →
                      </span>
                    )}
                  </Td>
                  <Td>{b.s.open}</Td>
                  <Td>{b.s.inProgress}</Td>
                  <Td style={{ color: b.s.overdue ? C.red : undefined }}>{b.s.overdue}</Td>
                  <Td style={{ color: b.s.dueSoon ? C.amber : undefined }}>{b.s.dueSoon}</Td>
                  <Td>{b.s.done30}</Td>
                  <Td>{b.s.shipments}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <Input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search step, shipment, process…"
          style={{ maxWidth: 280 }}
        />
        <Select
          value={company}
          onChange={setCompany}
          placeholder="All companies"
          options={companies.map(([id, n]) => ({ value: id, label: n }))}
          style={{ maxWidth: 220 }}
        />
        <Select
          value={status}
          onChange={setStatus}
          options={[
            { value: 'OPEN', label: 'Open' },
            { value: 'PENDING', label: 'Pending' },
            { value: 'IN_PROGRESS', label: 'In progress' },
            { value: 'COMPLETED', label: 'Completed' },
            { value: 'ALL', label: 'All statuses' },
          ]}
          style={{ maxWidth: 160 }}
        />
      </div>

      {loading ? (
        <Panel>
          <Empty>LOADING…</Empty>
        </Panel>
      ) : depts.length === 0 ? (
        <Panel>
          <Empty>YOU ARE NOT IN A DEPARTMENT YET — ASK YOUR LOGISTICS MANAGER TO ADD YOU TO ONE</Empty>
        </Panel>
      ) : grouped.length === 0 ? (
        <Panel>
          <Empty>
            {inTab.length === 0 ? 'NOTHING ASSIGNED TO THIS DEPARTMENT YET' : 'NO STEPS MATCH THESE FILTERS'}
          </Empty>
        </Panel>
      ) : (
        grouped.map(g => (
          <Panel key={g.name} title={`${g.name.toUpperCase()} · ${g.items.length}`} style={{ marginBottom: 12 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>STEP</Th>
                  <Th>PROCESS / PHASE</Th>
                  <Th>SHIPMENT</Th>
                  {(tab === ALL || isAdminView) && <Th>DEPARTMENT</Th>}
                  <Th>DUE</Th>
                  <Th>STATUS</Th>
                  <Th>RECORDS</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {g.items.map(r => (
                  <tr key={r.shipment_step_id + r.department_id}>
                    <Td style={{ color: C.text, fontWeight: 600 }}>
                      {r.step_name}
                      {r.function_name && (
                        <div style={{ fontFamily: mono, fontSize: 12, color: C.blue, fontWeight: 400 }}>
                          {r.function_name.toUpperCase()}
                        </div>
                      )}
                    </Td>
                    <Td>
                      <div>{r.process_name}</div>
                      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{r.phase_name}</div>
                    </Td>
                    <Td style={{ fontFamily: mono, fontSize: 13 }}>{r.shipment_reference}</Td>
                    {(tab === ALL || isAdminView) && <Td>{r.department_name}</Td>}
                    <Td style={{ fontFamily: mono, fontSize: 12, color: isLate(r) ? C.red : C.muted }}>
                      {r.due_at ? new Date(r.due_at).toLocaleDateString() : '—'}
                    </Td>
                    <Td>
                      <Badge color={STATUS_COLORS[r.status] || C.sec}>{r.status.replace('_', ' ')}</Badge>
                    </Td>
                    <Td>{r.has_form ? r.record_count : <span style={{ color: C.faint }}>—</span>}</Td>
                    <Td style={{ textAlign: 'right' }}>
                      <Link
                        href={`/portal/${r.shipment_step_id}${actingAs ? `?as=${actingAs}` : ''}`}
                        style={{
                          fontFamily: mono,
                          fontSize: 12,
                          color: C.blue,
                          textDecoration: 'none',
                          letterSpacing: '0.03em',
                        }}
                      >
                        OPEN →
                      </Link>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        ))
      )}
      {node}
    </div>
  )
}
