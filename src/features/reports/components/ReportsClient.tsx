'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from '@/shared/lib/nav'
import { useModulesOff } from '@/features/company/features'
import { createClient } from '@/infra/supabase/client'
import { getReport, REGISTER_PAGE, type Rep } from '../data/reports'
import { Btn, C, Empty, Input, PageHeader, Select, errMsg, mono } from '@/shared/ui/kit'
import { PageIcon } from '@/shared/ui/PageIcon'
import { REPORT_VIEWS } from '../lib/reports'
import { useLatest } from '@/shared/lib/useLatest'
import { MODULES } from '../lib/format'
import Overview from './Overview'
import ShipmentRegister from './ShipmentRegister'
import { Forwarders, Overdue, Steps, Tools } from './ReportTables'

const iso = (d: Date) => d.toISOString().slice(0, 10)

/** What the reports are about; kept in this browser */
function useFilters() {
  const [range, setRange] = useState('90')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [mod, setMod] = useState('')
  const [test, setTest] = useState(false)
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

  return { range, setRange, from, setFrom, to, setTo, mod, setMod, test, setTest, args }
}
type Filters = ReturnType<typeof useFilters>

function Tabs({ view }: { view: string }) {
  return (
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
            <PageIcon href={`/reports/${r.key}`} />
            {r.label}
          </Link>
        )
      })}
    </nav>
  )
}

type BarProps = Omit<Filters, 'args'> & { loading: boolean; load: () => void }
function FilterBar({ range, setRange, from, setFrom, to, setTo, mod, setMod, test, setTest, loading, load }: BarProps) {
  const off = useModulesOff()
  return (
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
          options={MODULES.filter(m => !off.includes(m.code)).map(m => ({
            value: m.code,
            label: `${m.code} · ${m.label}`,
          }))}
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
  )
}

function Report({ view, rep, args, test }: { view: string; rep: Rep } & Pick<Filters, 'args' | 'test'>) {
  if (view === 'overview') return <Overview rep={rep} test={test} />
  if (view === 'shipments') return <ShipmentRegister rep={rep} args={args} />
  if (view === 'steps') return <Steps rep={rep} />
  if (view === 'overdue') return <Overdue rep={rep} />
  return view === 'forwarders' ? <Forwarders rep={rep} /> : <Tools rep={rep} />
}

export default function ReportsClient({ view }: { view: string }) {
  const supabase = createClient()
  const v = REPORT_VIEWS.find(x => x.key === view)!
  const [rep, setRep] = useState<Rep | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)

  const filters = useFilters()
  const { args, test } = filters
  const ask = useLatest()
  const load = useCallback(async () => {
    const newest = ask()
    setLoading(true)
    setErr('')
    const { data, error } = await getReport(supabase, {
      ...args,
      p_section: view,
      p_limit: REGISTER_PAGE,
    })
    if (!newest()) return
    if (error) setErr(errMsg(error))
    else setRep(data as Rep)
    setLoading(false)
  }, [args, supabase, view, ask])
  useEffect(() => {
    load()
  }, [load])

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader kicker="REPORTS" title={v.title.toUpperCase()} sub={v.hint} />

      <Tabs view={view} />

      <FilterBar {...filters} {...{ loading, load }} />

      {err ? (
        <div style={{ color: C.red, fontSize: 14 }}>{err}</div>
      ) : !rep ? (
        <Empty>LOADING…</Empty>
      ) : (
        <Report {...{ view, rep, args, test }} />
      )}
    </div>
  )
}
