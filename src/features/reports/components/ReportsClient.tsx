'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/infra/supabase/client'
import { getReport, REGISTER_PAGE } from '../data/reports'
import { Badge, Btn, C, Empty, Input, PageHeader, Panel, Select, Td, Th, errMsg, mono } from '@/shared/ui/kit'
import { PageIcon } from '@/shared/ui/PageIcon'
import { REPORT_VIEWS } from '../lib/reports'
import { useT } from '@/infra/i18n/client'

type Rep = {
  summary: { total: number; open: number; completed: number; cancelled: number; avg_days: number | null; late: number }
  by_module: { module: string; total: number; open: number; completed: number; avg_days: number | null }[]
  by_month: { month: string; created: number; completed: number }[]
  steps: {
    module: string
    phase: string
    step: string
    party: string | null
    sla_hours: number | null
    done: number
    open: number
    skipped: number
    avg_hours: number | null
    late: number
    overdue_now: number
  }[]
  overdue: {
    shipment_id: string
    reference: string | null
    module: string
    step: string
    party: string | null
    due_at: string
    hours_late: number
  }[]
  forwarders: {
    lsp: string
    quotes: number
    selected: number
    shipments: number
    currency: string | null
    avg_rate: number | null
    min_rate: number | null
    avg_transit: number | null
  }[]
  tools: { tool: string; code: string; runs: number; pass: number; fail: number; review: number }[]
  shipments_total?: number | null
  shipments: {
    id: string
    reference: string | null
    module: string
    status: string
    is_test: boolean
    created_at: string
    completed_at: string | null
    due_at: string | null
    days: number | null
    pol: string | null
    pod: string | null
    incoterm: string | null
    steps_done: number
    steps_total: number
  }[]
}

const MODULES = [
  { code: 'FOU', label: 'Foreign Outbound', color: '#38BDF8' },
  { code: 'FIN', label: 'Foreign Inbound', color: '#A855F7' },
  { code: 'LOU', label: 'Local Outbound', color: '#22C55E' },
  { code: 'LIN', label: 'Local Inbound', color: '#F97316' },
]
const modColor = (m: string) => MODULES.find(x => x.code === m)?.color || C.blue
const PARTY: Record<string, string> = {
  SAL: 'Sales',
  LOG: 'Logistics',
  DIR: 'Director',
  WHS: 'Warehouse',
  FIN: 'Finance',
  LSP: 'Service provider',
  CNE: 'Consignee',
  EDF: 'Export subsidy',
  PUR: 'Purchasing',
  VND: 'Supplier',
  CMP: 'Compliance',
}
const STATUS_COLOR: Record<string, string> = {
  COMPLETED: C.green,
  CANCELLED: C.faint,
  PENDING: C.sec,
  IN_PROGRESS: C.blue,
  ON_HOLD: C.amber,
}
const fmtDate = (s: string | null) =>
  s
    ? new Date(s).toLocaleDateString('en-GB', {
        timeZone: 'Africa/Cairo',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—'
const n = (v: number | null | undefined, d = '—') => (v === null || v === undefined ? d : String(v))
const iso = (d: Date) => d.toISOString().slice(0, 10)

function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return
  const cols = Object.keys(rows[0])
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
  a.download = `${name}-${iso(new Date())}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

export default function ReportsClient({ view }: { view: string }) {
  const supabase = createClient()
  const v = REPORT_VIEWS.find(x => x.key === view)!
  const [range, setRange] = useState('90')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [mod, setMod] = useState('')
  const [test, setTest] = useState(false)
  const [rep, setRep] = useState<Rep | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)

  // remember filters between report pages
  useEffect(() => {
    try {
      const f = JSON.parse(localStorage.getItem('byk-report-filters') || '{}')
      if (f.range) setRange(f.range)
      if (f.from) setFrom(f.from)
      if (f.to) setTo(f.to)
      if (f.mod !== undefined) setMod(f.mod)
      if (f.test !== undefined) setTest(!!f.test)
    } catch {}
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem('byk-report-filters', JSON.stringify({ range, from, to, mod, test }))
    } catch {}
  }, [range, from, to, mod, test])

  const dates = useMemo(() => {
    if (range === 'custom') return { from: from || null, to: to || null }
    if (range === 'all') return { from: null, to: null }
    const d = new Date()
    d.setDate(d.getDate() - Number(range))
    return { from: iso(d), to: null }
  }, [range, from, to])

  const args = useMemo(
    () => ({ p_from: dates.from, p_to: dates.to, p_module: mod || null, p_test: test }),
    [dates.from, dates.to, mod, test],
  )

  const load = useCallback(async () => {
    setLoading(true)
    setErr('')
    const { data, error } = await getReport(supabase, {
      ...args,
      p_section: view,
      p_limit: REGISTER_PAGE,
    })
    if (error) setErr(errMsg(error))
    else setRep(data as Rep)
    setLoading(false)
  }, [args, supabase, view])
  useEffect(() => {
    load()
  }, [load])

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader kicker="REPORTS" title={v.title.toUpperCase()} sub={v.hint} />

      <nav aria-label="Reports" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {REPORT_VIEWS.map(r => {
          const on = r.key === view
          return (
            <Link
              key={r.key}
              href={`/reports/${r.key}`}
              aria-current={on ? 'page' : undefined}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontFamily: mono,
                fontSize: 12,
                letterSpacing: '0.03em',
                textDecoration: 'none',
                padding: '6px 12px',
                borderRadius: 6,
                border: `1px solid ${on ? C.blue : C.border}`,
                background: on ? `${C.blue}18` : 'transparent',
                color: on ? C.text : C.sec,
              }}
            >
              <PageIcon href={`/reports/${r.key}`} active={on} />
              {r.label}
            </Link>
          )
        })}
      </nav>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 18 }}>
        <div style={{ width: 170 }}>
          <Select
            aria-label="Period"
            value={range}
            onChange={setRange}
            options={[
              { value: '30', label: 'Last 30 days' },
              { value: '90', label: 'Last 90 days' },
              { value: '365', label: 'Last 12 months' },
              { value: 'all', label: 'All time' },
              { value: 'custom', label: 'Choose dates…' },
            ]}
          />
        </div>
        {range === 'custom' && (
          <>
            <div style={{ width: 160 }}>
              <Input type="date" value={from} onChange={e => setFrom(e.target.value)} aria-label="From" />
            </div>
            <span style={{ color: C.faint, fontSize: 13 }}>to</span>
            <div style={{ width: 160 }}>
              <Input type="date" value={to} onChange={e => setTo(e.target.value)} aria-label="To" />
            </div>
          </>
        )}
        <div style={{ width: 190 }}>
          <Select
            value={mod}
            onChange={setMod}
            placeholder="All shipment types"
            options={MODULES.map(m => ({ value: m.code, label: `${m.code} · ${m.label}` }))}
          />
        </div>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: C.sec }}>
          <input type="checkbox" checked={test} onChange={e => setTest(e.target.checked)} />
          Include test runs
        </label>
        <span style={{ flex: 1 }} />
        <Btn small variant="ghost" onClick={load}>
          {loading ? 'LOADING…' : 'REFRESH'}
        </Btn>
      </div>

      {err ? (
        <div style={{ color: C.red, fontSize: 14 }}>{err}</div>
      ) : !rep ? (
        <Empty>LOADING…</Empty>
      ) : view === 'overview' ? (
        <Overview rep={rep} test={test} />
      ) : view === 'shipments' ? (
        <Register rep={rep} args={args} />
      ) : view === 'steps' ? (
        <Steps rep={rep} />
      ) : view === 'overdue' ? (
        <Overdue rep={rep} />
      ) : view === 'forwarders' ? (
        <Forwarders rep={rep} />
      ) : (
        <Tools rep={rep} />
      )}
    </div>
  )
}

function Tile({ label, value, sub, color = C.text }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        padding: '14px 18px',
        minWidth: 150,
        flex: 1,
      }}
    >
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 6 }}>{label}</div>
      <div style={{ fontFamily: mono, fontWeight: 700, fontSize: 26, color }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: C.faint, marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

function TableCard({
  title,
  csvName,
  rows,
  children,
  empty,
}: {
  title: string
  csvName: string
  rows: Record<string, unknown>[]
  children: React.ReactNode
  empty: string
}) {
  return (
    <Panel
      title={title}
      right={
        rows.length ? (
          <Btn small variant="ghost" onClick={() => downloadCsv(csvName, rows)}>
            DOWNLOAD CSV
          </Btn>
        ) : undefined
      }
    >
      {rows.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>{children}</table>
        </div>
      ) : (
        <Empty>{empty}</Empty>
      )}
    </Panel>
  )
}

function Overview({ rep, test }: { rep: Rep; test: boolean }) {
  const s = rep.summary
  const maxMonth = Math.max(1, ...rep.by_month.map(m => m.created))
  const maxMod = Math.max(1, ...rep.by_module.map(m => m.total))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {s.total === 0 && (
        <div style={{ fontSize: 14, color: C.sec }}>
          No shipments in this period.{!test && ' Tick “Include test runs” to see the test shipments.'}
        </div>
      )}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Tile label="SHIPMENTS" value={String(s.total)} />
        <Tile label="OPEN" value={String(s.open)} color={C.blue} />
        <Tile label="COMPLETED" value={String(s.completed)} color={C.green} />
        <Tile
          label="AVERAGE LEAD TIME"
          value={s.avg_days === null ? '—' : `${s.avg_days} d`}
          sub="start to completion"
        />
        <Tile label="LATE" value={String(s.late)} color={s.late ? C.red : C.text} sub="past the shipment due date" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 16 }}>
        <Panel title="BY SHIPMENT TYPE">
          <div style={{ padding: 16, display: 'grid', gap: 10 }}>
            {MODULES.map(m => {
              const r = rep.by_module.find(x => x.module === m.code)
              const tot = r?.total || 0
              return (
                <div
                  key={m.code}
                  title={`${m.label}: ${tot} shipments, ${r?.open || 0} open, ${r?.completed || 0} completed`}
                  style={{ display: 'grid', gridTemplateColumns: '150px 1fr 120px', gap: 10, alignItems: 'center' }}
                >
                  <span style={{ fontSize: 13, color: C.sec }}>
                    <span
                      style={{
                        display: 'inline-block',
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        background: m.color,
                        marginRight: 6,
                      }}
                    />
                    {m.code} · {m.label}
                  </span>
                  <div style={{ height: 14, background: C.bg, borderRadius: 4 }}>
                    <div
                      style={{
                        width: `${(tot / maxMod) * 100}%`,
                        height: '100%',
                        background: m.color,
                        borderRadius: 4,
                        minWidth: tot ? 4 : 0,
                      }}
                    />
                  </div>
                  <span style={{ fontSize: 13, color: C.text, textAlign: 'right' }}>
                    {tot} · {r?.avg_days ?? '—'} d avg
                  </span>
                </div>
              )
            })}
          </div>
        </Panel>

        <Panel title="SHIPMENTS STARTED PER MONTH">
          {rep.by_month.length === 0 ? (
            <Empty>NO DATA</Empty>
          ) : (
            <div style={{ padding: 16 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: 6,
                  height: 140,
                  borderBottom: `1px solid ${C.border}`,
                }}
              >
                {rep.by_month.map(m => (
                  <div
                    key={m.month}
                    title={`${m.month}: ${m.created} started, ${m.completed} completed`}
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      height: '100%',
                    }}
                  >
                    <span style={{ fontSize: 11, color: C.sec, marginBottom: 3 }}>{m.created}</span>
                    <div
                      style={{
                        width: '70%',
                        maxWidth: 36,
                        height: `${(m.created / maxMonth) * 100}%`,
                        background: C.blue,
                        borderRadius: '4px 4px 0 0',
                        minHeight: 2,
                      }}
                    />
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                {rep.by_month.map(m => (
                  <span key={m.month} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: C.faint }}>
                    {m.month}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}

type ReportArgs = { p_from: string | null; p_to: string | null; p_module: string | null; p_test: boolean }

/** Shipment register: searched and paged in the database (public.fn_reports, section 'shipments'). */
function Register({ rep, args }: { rep: Rep; args: ReportArgs }) {
  const supabase = createClient()
  const t = useT()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState(rep.shipments)
  const [total, setTotal] = useState(rep.shipments_total ?? rep.shipments.length)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setRows(rep.shipments)
    setTotal(rep.shipments_total ?? rep.shipments.length)
  }, [rep])
  const fetchPage = useCallback(
    async (offset: number, search: string) => {
      setBusy(true)
      const { data } = await getReport(supabase, {
        ...args,
        p_section: 'shipments',
        p_q: search.trim() || null,
        p_limit: REGISTER_PAGE,
        p_offset: offset,
      })
      setBusy(false)
      return data as Rep | null
    },
    [args, supabase],
  )
  // search in the database, a moment after typing stops
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const h = setTimeout(async () => {
      const d = await fetchPage(0, q)
      if (d) {
        setRows(d.shipments)
        setTotal(d.shipments_total ?? d.shipments.length)
      }
    }, 300)
    return () => clearTimeout(h)
  }, [q, fetchPage])
  const more = async () => {
    const d = await fetchPage(rows.length, q)
    if (d) setRows(r => [...r, ...d.shipments])
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ maxWidth: 320 }}>
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search reference, port or status" />
      </div>
      <TableCard
        title={`SHIPMENTS (${total})`}
        csvName="shipment-register"
        rows={rows.map(({ id, ...r }) => r)}
        empty="NO SHIPMENTS IN THIS PERIOD"
      >
        <thead>
          <tr>
            <Th>REFERENCE</Th>
            <Th>TYPE</Th>
            <Th>STATUS</Th>
            <Th>ROUTE</Th>
            <Th>INCOTERM</Th>
            <Th>STARTED</Th>
            <Th>COMPLETED</Th>
            <Th>DAYS</Th>
            <Th>PROGRESS</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(s => (
            <tr key={s.id}>
              <Td>
                <Link href={`/shipments/${s.id}`} style={{ color: C.text, textDecoration: 'none', fontWeight: 600 }}>
                  {s.reference || s.id.slice(0, 8)}
                </Link>
                {s.is_test && (
                  <span style={{ marginLeft: 6 }}>
                    <Badge color={C.amber}>TEST</Badge>
                  </span>
                )}
              </Td>
              <Td>
                <Badge color={modColor(s.module)}>{s.module}</Badge>
              </Td>
              <Td>
                <Badge color={STATUS_COLOR[s.status] || C.sec}>{s.status.replace('_', ' ')}</Badge>
              </Td>
              <Td>{[s.pol, s.pod].filter(Boolean).join(' → ') || '—'}</Td>
              <Td>{s.incoterm || '—'}</Td>
              <Td>{fmtDate(s.created_at)}</Td>
              <Td>{fmtDate(s.completed_at)}</Td>
              <Td>{n(s.days)}</Td>
              <Td>
                <div
                  title={`${s.steps_done} of ${s.steps_total} steps done`}
                  style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                >
                  <div style={{ width: 80, height: 6, background: C.bg, borderRadius: 3 }}>
                    <div
                      style={{
                        width: `${s.steps_total ? (s.steps_done / s.steps_total) * 100 : 0}%`,
                        height: '100%',
                        background: C.green,
                        borderRadius: 3,
                      }}
                    />
                  </div>
                  <span style={{ fontSize: 12 }}>
                    {s.steps_done}/{s.steps_total}
                  </span>
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      {rows.length < total && (
        <div>
          <Btn onClick={more} disabled={busy}>
            {busy ? t('Loading…') : t('Load more')}
          </Btn>
        </div>
      )}
    </div>
  )
}

function Steps({ rep }: { rep: Rep }) {
  const rows = rep.steps
  return (
    <TableCard
      title="TIME PER STEP AGAINST ITS SLA"
      csvName="step-performance"
      rows={rows}
      empty="NO STEPS IN THIS PERIOD"
    >
      <thead>
        <tr>
          <Th>TYPE</Th>
          <Th>PHASE</Th>
          <Th>STEP</Th>
          <Th>WHO</Th>
          <Th>SLA (H)</Th>
          <Th>AVG (H)</Th>
          <Th>DONE</Th>
          <Th>OPEN</Th>
          <Th>SKIPPED</Th>
          <Th>LATE</Th>
          <Th>OVERDUE NOW</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const slow = r.sla_hours !== null && r.avg_hours !== null && r.avg_hours > r.sla_hours
          return (
            <tr key={i}>
              <Td>
                <Badge color={modColor(r.module)}>{r.module}</Badge>
              </Td>
              <Td>{r.phase}</Td>
              <Td style={{ color: C.text }}>{r.step}</Td>
              <Td>{r.party ? PARTY[r.party] || r.party : '—'}</Td>
              <Td>{n(r.sla_hours)}</Td>
              <Td style={{ color: slow ? C.red : undefined }}>
                {n(r.avg_hours)}
                {slow ? ' ▲' : ''}
              </Td>
              <Td>{r.done}</Td>
              <Td>{r.open}</Td>
              <Td>{r.skipped}</Td>
              <Td style={{ color: r.late ? C.red : undefined }}>{r.late}</Td>
              <Td style={{ color: r.overdue_now ? C.red : undefined }}>{r.overdue_now}</Td>
            </tr>
          )
        })}
      </tbody>
    </TableCard>
  )
}

function Overdue({ rep }: { rep: Rep }) {
  const rows = rep.overdue
  return (
    <TableCard
      title={`OPEN STEPS PAST THEIR DUE TIME (${rows.length})`}
      csvName="overdue-steps"
      rows={rows.map(({ shipment_id, ...r }) => r)}
      empty="NOTHING IS OVERDUE"
    >
      <thead>
        <tr>
          <Th>SHIPMENT</Th>
          <Th>TYPE</Th>
          <Th>STEP</Th>
          <Th>WHO</Th>
          <Th>WAS DUE</Th>
          <Th>HOURS LATE</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <Td>
              <Link
                href={`/shipments/${r.shipment_id}`}
                style={{ color: C.text, textDecoration: 'none', fontWeight: 600 }}
              >
                {r.reference || r.shipment_id.slice(0, 8)}
              </Link>
            </Td>
            <Td>
              <Badge color={modColor(r.module)}>{r.module}</Badge>
            </Td>
            <Td style={{ color: C.text }}>{r.step}</Td>
            <Td>{r.party ? PARTY[r.party] || r.party : '—'}</Td>
            <Td>
              {new Date(r.due_at).toLocaleString('en-GB', {
                timeZone: 'Africa/Cairo',
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </Td>
            <Td style={{ color: C.red, fontWeight: 600 }}>{r.hours_late}</Td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  )
}

function Forwarders({ rep }: { rep: Rep }) {
  const rows = rep.forwarders
  return (
    <TableCard
      title="QUOTATIONS BY SERVICE PROVIDER"
      csvName="forwarders-rates"
      rows={rows}
      empty="NO QUOTATIONS IN THIS PERIOD"
    >
      <thead>
        <tr>
          <Th>PROVIDER</Th>
          <Th>QUOTES</Th>
          <Th>SHIPMENTS</Th>
          <Th>CHOSEN</Th>
          <Th>WIN RATE</Th>
          <Th>AVG RATE</Th>
          <Th>LOWEST</Th>
          <Th>AVG TRANSIT (D)</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <Td style={{ color: C.text, fontWeight: 600 }}>{r.lsp}</Td>
            <Td>{r.quotes}</Td>
            <Td>{r.shipments}</Td>
            <Td>{r.selected}</Td>
            <Td>{r.quotes ? `${Math.round((r.selected / r.quotes) * 100)}%` : '—'}</Td>
            <Td>{r.avg_rate === null ? '—' : `${r.avg_rate.toLocaleString()} ${r.currency || ''}`}</Td>
            <Td>{r.min_rate === null ? '—' : `${Number(r.min_rate).toLocaleString()} ${r.currency || ''}`}</Td>
            <Td>{n(r.avg_transit)}</Td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  )
}

function Tools({ rep }: { rep: Rep }) {
  const rows = rep.tools
  return (
    <TableCard
      title="SYSTEM TOOL CHECKS"
      csvName="tool-results"
      rows={rows}
      empty="NO TOOL HAS BEEN USED ON A SHIPMENT IN THIS PERIOD"
    >
      <thead>
        <tr>
          <Th>TOOL</Th>
          <Th>USED</Th>
          <Th>PASS</Th>
          <Th>FAIL</Th>
          <Th>REVIEW</Th>
          <Th>PASS RATE</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <Td style={{ color: C.text, fontWeight: 600 }}>
              {r.tool} <code style={{ fontSize: 11, color: C.faint }}>{r.code}</code>
            </Td>
            <Td>{r.runs}</Td>
            <Td style={{ color: C.green }}>{r.pass}</Td>
            <Td style={{ color: r.fail ? C.red : undefined }}>{r.fail}</Td>
            <Td style={{ color: r.review ? C.amber : undefined }}>{r.review}</Td>
            <Td>{r.runs ? `${Math.round((r.pass / r.runs) * 100)}%` : '—'}</Td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  )
}
