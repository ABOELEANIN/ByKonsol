'use client'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { intelAllGet, intelMonitor, intelProvider, intelProviders, intelSearch } from '../data/admin'
import { Badge, Btn, C, Drawer, Empty, PageHeader, Panel, Td, Th, errMsg, exo, mono, useToast } from '@/shared/ui/kit'
import { recordOf, rowsOf } from '@/shared/lib/answers'

type Tab = 'REGISTRY' | 'CONNECTIONS' | 'DATA' | 'MONITORING'
type Kind = 'AVIATION' | 'MARITIME' | 'WEATHER' | 'AIRPORT'

const FREE_LABEL: Record<string, string> = {
  FREE: 'FREE',
  FREE_LIMITED: 'FREE · LIMITED',
  FREE_NONCOMMERCIAL: 'FREE · NON-COMMERCIAL',
  TRIAL: 'TRIAL',
  PAID: 'PAID',
  UNKNOWN: 'UNKNOWN',
}
const freeColor = (s: string) =>
  s === 'FREE' || s === 'FREE_LIMITED' ? C.green : s === 'FREE_NONCOMMERCIAL' ? C.amber : s === 'PAID' ? C.red : C.faint
const healthColor = (h: string) => (h === 'UP' ? C.green : h === 'DEGRADED' ? C.amber : h === 'DOWN' ? C.red : C.faint)
const when = (t?: string | null) => (t ? new Date(t).toLocaleString() : '—')
const mb = (b: number) => (b / 1048576).toFixed(1) + ' MB'

const ctl = {
  background: C.bg,
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '6px 10px',
  fontFamily: exo,
  fontSize: 13,
} as const

const DATA_COLS: Record<Kind, string[]> = {
  AVIATION: [
    'callsign',
    'flight_number',
    'aircraft_icao24',
    'aircraft_registration',
    'origin_country',
    'latitude',
    'longitude',
    'altitude_m',
    'speed_kmh',
    'heading_deg',
    'on_ground',
    'position_at',
  ],
  MARITIME: [
    'vessel_name',
    'imo',
    'mmsi',
    'flag',
    'vessel_type',
    'destination_port',
    'eta',
    'latitude',
    'longitude',
    'speed_knots',
    'navigation_status',
    'position_at',
  ],
  WEATHER: [
    'station_icao',
    'report_type',
    'observed_at',
    'flight_category',
    'temp_c',
    'wind_dir_deg',
    'wind_speed_kt',
    'visibility',
    'raw_text',
  ],
  AIRPORT: ['iata_code', 'icao_code', 'name', 'municipality', 'country_code', 'airport_type', 'latitude', 'longitude'],
}

function Switch({
  on,
  onClick,
  disabled,
  dim,
  big,
}: {
  on: boolean
  onClick: () => void
  disabled?: boolean
  dim?: boolean
  big?: boolean
}) {
  const w = big ? 46 : 36,
    h = big ? 24 : 20,
    k = h - 4
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={e => {
        e.stopPropagation()
        onClick()
      }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        background: 'none',
        border: 'none',
        padding: 0,
        cursor: disabled ? 'wait' : 'pointer',
        opacity: disabled || dim ? 0.5 : 1,
      }}
    >
      <span
        style={{
          position: 'relative',
          width: w,
          height: h,
          borderRadius: h / 2,
          background: on ? C.green : C.border,
          transition: 'background .15s',
          flexShrink: 0,
          direction: 'ltr',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: on ? w - k - 2 : 2,
            width: k,
            height: k,
            borderRadius: '50%',
            background: '#fff',
            transition: 'left .15s',
            boxShadow: '0 1px 2px rgba(0,0,0,.3)',
          }}
        />
      </span>
      <span
        style={{
          fontFamily: mono,
          fontSize: big ? 13 : 12,
          fontWeight: 600,
          color: on ? C.green : C.muted,
          minWidth: 28,
        }}
      >
        {on ? 'ON' : 'OFF'}
      </span>
    </button>
  )
}

/** One data source as public.fn_intel_providers lists it. */
type Provider = {
  code: string
  provider_name: string
  category: string
  industry?: string
  authentication_type?: string | null
  commercial_use_allowed?: string | null
  connector_key?: string | null
  credentials_missing?: number | null
  enabled?: boolean | null
  free_access_status: string
  health: string
  last_error_at?: string | null
  last_success_at?: string | null
  license?: string | null
  rate_limits?: string | null
  status?: string | null
  verification_status?: string | null
}
/** A sync job of a data source (public.fn_intel_provider, fn_intel_monitor). */
type Job = {
  id?: string
  job_key: string
  endpoint?: string | null
  enabled?: boolean | null
  status?: string | null
  sync_frequency?: string | null
  attempts?: number | null
  fetched?: number | null
  inserted?: number | null
  updated?: number | null
  error?: string | null
  last?: string | null
  next?: string | null
  [key: string]: unknown
}
/** One credential a data source needs. */
type Cred = { env: string; name?: string | null; status?: string | null; [key: string]: unknown }
/** One endpoint of a data source. */
type Endpoint = {
  id?: string
  key?: string
  endpoint_name?: string | null
  endpoint_url?: string | null
  endpoint_status?: string | null
  http_method?: string | null
  description?: string | null
  target?: string | null
  stop?: string | null
  [key: string]: unknown
}
/** One data source with its details (public.fn_intel_provider). */
type ProviderDetail = Provider & {
  description?: string | null
  geographic_coverage?: string | null
  github_repository_url?: string | null
  last_verified_at?: string | null
  official_documentation_url?: string | null
  openapi_documentation_url?: string | null
  provider_website?: string | null
  registration_url?: string | null
  status_note?: string | null
  verification_note?: string | null
  usage_7d?: { calls?: number; errors?: number; avg_ms?: number | null; quota_remaining?: number | null } | null
  credentials: Cred[]
  endpoints: Endpoint[]
  jobs: Job[]
}
/** Calls in the last 24 hours, per data source. */
type CallStat = {
  code: string
  calls?: number | null
  errors?: number | null
  avg_ms?: number | null
  consumed?: number | null
  [key: string]: unknown
}
/** The MONITORING tab (public.fn_intel_monitor). */
type Monitor = {
  rows?: Record<string, number> | null
  jobs?: Job[] | null
  calls_24h?: CallStat[] | null
  database_bytes: number
  schema_bytes: number
}
/** One stored record on the DATA tab (public.fn_intel_search). */
type DataRow = {
  id?: string
  record_key?: string | null
  ident?: string | null
  station_icao?: string | null
  report_type?: string | null
  json?: unknown
  [key: string]: unknown
}
/** What the intel API routes answer. */
type ApiAnswer = {
  ok?: boolean
  error?: string
  detail?: string
  checked?: number
  configured?: number
  results?: { ok: boolean; fetched?: number; inserted?: number; updated?: number; error?: string }[]
  [key: string]: unknown
}

export default function IntegrationsClient() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [tab, setTab] = useState<Tab>('REGISTRY')
  const [providers, setProviders] = useState<Provider[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [industry, setIndustry] = useState('')
  const [category, setCategory] = useState('')
  const [free, setFree] = useState('')
  const [open, setOpen] = useState<ProviderDetail | null>(null)
  const [busy, setBusy] = useState('')
  const [monitor, setMonitor] = useState<Monitor | null>(null)
  const [kind, setKind] = useState<Kind>('WEATHER')
  const [dq, setDq] = useState('')
  const [box, setBox] = useState('')
  const [since, setSince] = useState('')
  const [rows, setRows] = useState<DataRow[]>([])
  const [dataLoading, setDataLoading] = useState(false)
  const [allOn, setAllOn] = useState<boolean | null>(null)

  const loadProviders = useCallback(async () => {
    setLoading(true)
    const { data, error } = await intelProviders(supabase, {
      p_q: q || null,
      p_industry: industry || null,
      p_category: category || null,
      p_free: free || null,
    })
    if (error) flash(errMsg(error), false)
    setProviders(rowsOf<Provider>(data))
    setLoading(false)
  }, [supabase, q, industry, category, free, flash])

  const loadMonitor = useCallback(async () => {
    const { data, error } = await intelMonitor(supabase)
    if (error) flash(errMsg(error), false)
    setMonitor(recordOf<Monitor>(data))
  }, [supabase, flash])

  const openProvider = useCallback(
    async (code: string) => {
      const { data, error } = await intelProvider(supabase, { p_code: code })
      if (error) {
        flash(errMsg(error), false)
        return
      }
      setOpen(recordOf<ProviderDetail>(data))
    },
    [supabase, flash],
  )

  const loadData = useCallback(async () => {
    setDataLoading(true)
    const b = box
      .split(/[\s,]+/)
      .map(Number)
      .filter(n => Number.isFinite(n))
    const args: Parameters<typeof intelSearch>[1] = {
      p_kind: kind,
      p_q: dq || null,
      p_since: since ? new Date(since).toISOString() : null,
      p_limit: 500,
    }
    if (b.length === 4) Object.assign(args, { p_min_lat: b[0], p_min_lon: b[1], p_max_lat: b[2], p_max_lon: b[3] })
    const { data, error } = await intelSearch(supabase, args)
    if (error) flash(errMsg(error), false)
    setRows(rowsOf<DataRow>(data))
    setDataLoading(false)
  }, [supabase, kind, dq, box, since, flash])

  const loadAll = useCallback(async () => {
    const { data, error } = await intelAllGet(supabase)
    if (!error) setAllOn(data !== false)
  }, [supabase])
  useEffect(() => {
    loadAll()
  }, [loadAll])
  useEffect(() => {
    loadProviders()
  }, [loadProviders])
  useEffect(() => {
    if (tab === 'MONITORING' || tab === 'CONNECTIONS') loadMonitor()
  }, [tab, loadMonitor])
  useEffect(() => {
    if (tab === 'DATA') loadData()
  }, [tab, kind]) // eslint-disable-line react-hooks/exhaustive-deps -- the other filters wait for the Search button

  const post = async (url: string, body: Record<string, unknown>, label: string): Promise<ApiAnswer> => {
    setBusy(label)
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const j: ApiAnswer = await r.json().catch(() => ({}))
      if (!r.ok || j.error) {
        flash(j.error || j.detail || `Failed (${r.status})`, false)
        return j
      }
      return j
    } finally {
      setBusy('')
    }
  }

  const testConn = async (code: string) => {
    const j = await post('/api/intel/test', { code }, 'test:' + code)
    if (j && 'ok' in j) flash(`${code}: ${j.detail}`, !!j.ok)
    if (open?.code === code) openProvider(code)
    loadProviders()
  }
  const setEnabled = async (p: Provider, enabled: boolean) => {
    let override = false
    if (enabled && p.commercial_use_allowed !== 'YES') {
      override = window.confirm(
        `${p.provider_name}: commercial use is "${p.commercial_use_allowed || 'UNKNOWN'}". Licence: ${p.license || 'not stated'}.\n\nSwitch it on only if you have checked the licence covers ByKonsol. Continue?`,
      )
      if (!override) return
    }
    const j = await post('/api/intel/admin', { action: 'enable', code: p.code, enabled, override }, 'en:' + p.code)
    if (j?.ok) {
      flash(`${p.provider_name} ${enabled ? 'switched on' : 'switched off'}`, true)
      loadProviders()
      if (open?.code === p.code) openProvider(p.code)
    }
  }
  const setAll = async (on: boolean) => {
    const j = await post('/api/intel/admin', { action: 'all', enabled: on }, 'all')
    if (j?.ok) {
      setAllOn(on)
      flash(on ? 'All APIs switched on' : 'All APIs switched off', true)
      loadProviders()
      if (tab === 'MONITORING' || tab === 'CONNECTIONS') loadMonitor()
    }
  }
  const jobSet = async (job_key: string, patch: Record<string, unknown>) => {
    const j = await post('/api/intel/admin', { action: 'job', job_key, ...patch }, 'job:' + job_key)
    if (j?.ok) {
      loadMonitor()
      if (open) openProvider(open.code)
    }
  }
  const syncNow = async (job_key: string) => {
    const j = await post('/api/intel/sync', { job_key }, 'sync:' + job_key)
    const r = j?.results?.[0]
    if (r)
      flash(
        r.ok ? `${job_key}: ${r.fetched} fetched, ${r.inserted} new, ${r.updated} updated` : `${job_key}: ${r.error}`,
        r.ok,
      )
    loadMonitor()
    if (open) openProvider(open.code)
  }
  const checkCreds = async () => {
    const j = await post('/api/intel/admin', { action: 'check_credentials' }, 'creds')
    if (j?.ok) {
      flash(`${j.configured} of ${j.checked} credential variables are set on the server`, true)
      loadProviders()
    }
  }

  const categories = useMemo(() => Array.from(new Set(providers.map(p => p.category))).sort(), [providers])
  const exportUrl = (what: string, format: 'csv' | 'json') =>
    `/api/intel/export?what=${what}&format=${format}${tab === 'DATA' && dq ? '&q=' + encodeURIComponent(dq) : ''}`

  const tabBtn = (k: Tab) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      style={{
        background: 'none',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? C.blue : 'transparent'}`,
        padding: '6px 10px',
        color: tab === k ? C.text : C.muted,
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
      }}
    >
      {k}
    </button>
  )

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="ADMIN"
        title="API INTEGRATIONS"
        sub="AVIATION AND MARITIME DATA PROVIDERS, CONNECTIONS, SYNC AND DATA"
        right={
          <span style={{ display: 'flex', gap: 8 }}>
            <Btn
              variant="ghost"
              color={C.muted}
              onClick={() => window.open(exportUrl(tab === 'DATA' ? kind : 'providers', 'csv'))}
            >
              EXPORT CSV
            </Btn>
            <Btn
              variant="ghost"
              color={C.muted}
              onClick={() => window.open(exportUrl(tab === 'DATA' ? kind : 'providers', 'json'))}
            >
              EXPORT JSON
            </Btn>
          </span>
        }
      />

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          flexWrap: 'wrap',
          padding: '12px 16px',
          marginBottom: 16,
          borderRadius: 8,
          border: `1px solid ${allOn === false ? C.red : C.border}`,
          background: C.bg,
        }}
      >
        <span style={{ fontFamily: mono, fontSize: 13, fontWeight: 700, letterSpacing: '0.04em', color: C.text }}>
          ALL APIS
        </span>
        <Switch big on={!!allOn} disabled={allOn === null || busy === 'all'} onClick={() => setAll(!allOn)} />
        <span style={{ fontFamily: exo, fontSize: 13, color: allOn === false ? C.red : C.sec }}>
          {allOn === false
            ? 'All APIs are switched off. No provider is called, even if its own switch is on.'
            : 'Each API also has its own on/off switch in the list below.'}
        </span>
      </div>

      <Panel>
        <div
          style={{
            padding: 12,
            borderBottom: `1px solid ${C.border}`,
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          {(['REGISTRY', 'CONNECTIONS', 'DATA', 'MONITORING'] as Tab[]).map(tabBtn)}
          <span style={{ flex: 1 }} />
          {tab === 'REGISTRY' && (
            <>
              <input
                aria-label="Search providers"
                placeholder="Search providers…"
                value={q}
                onChange={e => setQ(e.target.value)}
                style={{ ...ctl, minWidth: 200 }}
              />
              <select aria-label="Industry" value={industry} onChange={e => setIndustry(e.target.value)} style={ctl}>
                <option value="">All industries</option>
                <option value="AVIATION">Aviation</option>
                <option value="MARITIME">Maritime</option>
                <option value="SHARED">Shared</option>
              </select>
              <select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)} style={ctl}>
                <option value="">All categories</option>
                {categories.map(c => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <select aria-label="Free or paid" value={free} onChange={e => setFree(e.target.value)} style={ctl}>
                <option value="">Free and paid</option>
                <option value="FREE">Free</option>
                <option value="PAID">Paid or non-commercial</option>
              </select>
            </>
          )}
          {tab === 'CONNECTIONS' && (
            <Btn variant="ghost" color={C.muted} disabled={busy === 'creds'} onClick={checkCreds}>
              CHECK CREDENTIALS
            </Btn>
          )}
        </div>

        {tab === 'REGISTRY' &&
          (loading ? (
            <Empty>LOADING…</Empty>
          ) : providers.length === 0 ? (
            <Empty>NO PROVIDERS MATCH</Empty>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <Th>PROVIDER</Th>
                    <Th>INDUSTRY</Th>
                    <Th>CATEGORY</Th>
                    <Th>ACCESS</Th>
                    <Th>COMMERCIAL USE</Th>
                    <Th>AUTH</Th>
                    <Th>QUOTA</Th>
                    <Th>ON / OFF</Th>
                    <Th>STATUS</Th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map(p => (
                    <tr key={p.code} onClick={() => openProvider(p.code)} style={{ cursor: 'pointer' }}>
                      <Td style={{ fontFamily: exo, fontSize: 13 }}>
                        <b>{p.provider_name}</b>
                        <div style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>{p.code}</div>
                      </Td>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>{p.industry}</Td>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>{String(p.category).replace(/_/g, ' ')}</Td>
                      <Td>
                        <Badge color={freeColor(p.free_access_status)}>
                          {FREE_LABEL[p.free_access_status] || p.free_access_status}
                        </Badge>
                      </Td>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>{p.commercial_use_allowed || '—'}</Td>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>{p.authentication_type || '—'}</Td>
                      <Td style={{ fontFamily: exo, fontSize: 12, color: C.sec, maxWidth: 280 }}>
                        {p.rate_limits || '—'}
                      </Td>
                      <Td>
                        <Switch
                          on={!!p.enabled}
                          dim={allOn === false}
                          disabled={busy === 'en:' + p.code}
                          onClick={() => setEnabled(p, !p.enabled)}
                        />
                      </Td>
                      <Td>
                        <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {p.status !== 'ACTIVE' && <Badge color={C.red}>{p.status}</Badge>}
                          <Badge color={p.verification_status === 'UNVERIFIED' ? C.amber : C.blue}>
                            {String(p.verification_status).replace('_', ' ')}
                          </Badge>
                        </span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {tab === 'CONNECTIONS' && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>PROVIDER</Th>
                  <Th>CONNECTOR</Th>
                  <Th>ON / OFF</Th>
                  <Th>HEALTH</Th>
                  <Th>LAST SUCCESS</Th>
                  <Th>LAST ERROR</Th>
                  <Th>KEYS</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {providers
                  .filter(p => p.connector_key)
                  .map(p => (
                    <tr key={p.code}>
                      <Td style={{ fontFamily: exo, fontSize: 13 }}>
                        <b>{p.provider_name}</b>
                      </Td>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>{p.connector_key}</Td>
                      <Td>
                        <Switch
                          on={!!p.enabled}
                          dim={allOn === false}
                          disabled={busy === 'en:' + p.code}
                          onClick={() => setEnabled(p, !p.enabled)}
                        />
                      </Td>
                      <Td>
                        <Badge color={healthColor(p.health)}>{p.health}</Badge>
                      </Td>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>{when(p.last_success_at)}</Td>
                      <Td style={{ fontFamily: exo, fontSize: 12, color: C.red, maxWidth: 320 }}>
                        {p.last_error_at ? `${when(p.last_error_at)}` : '—'}
                      </Td>
                      <Td style={{ fontFamily: mono, fontSize: 12 }}>
                        {Number(p.credentials_missing) > 0 ? (
                          <span style={{ color: C.amber }}>{p.credentials_missing} MISSING</span>
                        ) : (
                          'OK'
                        )}
                      </Td>
                      <Td>
                        <Btn
                          variant="ghost"
                          color={C.blue}
                          disabled={busy === 'test:' + p.code}
                          onClick={() => testConn(p.code)}
                        >
                          {busy === 'test:' + p.code ? 'TESTING…' : 'TEST'}
                        </Btn>
                      </Td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <div style={{ padding: 12, fontFamily: exo, fontSize: 12, color: C.sec, lineHeight: 1.6 }}>
              Keys are set as environment variables in the Vercel project (never typed here). After adding one,
              redeploy, then press CHECK CREDENTIALS. Providers whose free tier is non-commercial stay off unless you
              confirm their licence covers ByKonsol.
            </div>
          </div>
        )}

        {tab === 'DATA' && (
          <>
            <div
              style={{
                padding: 12,
                borderBottom: `1px solid ${C.border}`,
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              {(['WEATHER', 'AVIATION', 'MARITIME', 'AIRPORT'] as Kind[]).map(k => (
                <Btn key={k} variant="ghost" color={kind === k ? C.blue : C.muted} onClick={() => setKind(k)}>
                  {k === 'AVIATION'
                    ? 'AIRCRAFT & FLIGHTS'
                    : k === 'MARITIME'
                      ? 'VESSELS'
                      : k === 'AIRPORT'
                        ? 'AIRPORTS'
                        : 'AVIATION WEATHER'}
                </Btn>
              ))}
              <input
                aria-label="Search"
                placeholder={
                  kind === 'MARITIME'
                    ? 'Name, IMO, MMSI, port…'
                    : kind === 'AVIATION'
                      ? 'Flight, callsign, registration, airport…'
                      : kind === 'AIRPORT'
                        ? 'IATA, ICAO, name, city…'
                        : 'ICAO station…'
                }
                value={dq}
                onChange={e => setDq(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') loadData()
                }}
                style={{ ...ctl, minWidth: 220 }}
              />
              {kind !== 'WEATHER' && (
                <input
                  aria-label="Area"
                  placeholder="Area: min lat, min lon, max lat, max lon"
                  value={box}
                  onChange={e => setBox(e.target.value)}
                  style={{ ...ctl, minWidth: 260 }}
                />
              )}
              {kind !== 'AIRPORT' && (
                <input
                  aria-label="Updated since"
                  type="datetime-local"
                  value={since}
                  onChange={e => setSince(e.target.value)}
                  style={ctl}
                />
              )}
              <Btn onClick={loadData}>SEARCH</Btn>
            </div>
            {dataLoading ? (
              <Empty>LOADING…</Empty>
            ) : rows.length === 0 ? (
              <Empty>NO RECORDS YET. SWITCH A PROVIDER ON AND RUN ITS SYNC</Empty>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      {DATA_COLS[kind].map(c => (
                        <Th key={c}>{c.replace(/_/g, ' ').toUpperCase()}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={r.id || r.record_key || r.ident || `${r.station_icao}-${r.report_type}` || i}>
                        {DATA_COLS[kind].map(c => (
                          <Td
                            key={c}
                            style={{
                              fontFamily: c === 'raw_text' || c === 'name' ? exo : mono,
                              fontSize: 12,
                              whiteSpace: c === 'raw_text' ? 'normal' : 'nowrap',
                            }}
                          >
                            {r[c] == null
                              ? ''
                              : /_at$|^eta$/.test(c)
                                ? when(r[c] as string)
                                : typeof r[c] === 'number'
                                  ? Math.round(r[c] * 100) / 100
                                  : String(r[c])}
                          </Td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'MONITORING' &&
          (!monitor ? (
            <Empty>LOADING…</Empty>
          ) : (
            <>
              <div
                style={{
                  padding: 12,
                  display: 'flex',
                  gap: 24,
                  flexWrap: 'wrap',
                  borderBottom: `1px solid ${C.border}`,
                  fontFamily: mono,
                  fontSize: 12,
                  color: C.sec,
                }}
              >
                <span>
                  INTEL DATA <b style={{ color: C.text }}>{mb(monitor.schema_bytes)}</b>
                </span>
                <span>
                  WHOLE DATABASE{' '}
                  <b style={{ color: monitor.database_bytes > 450 * 1048576 ? C.red : C.text }}>
                    {mb(monitor.database_bytes)}
                  </b>{' '}
                  OF 500 MB
                </span>
                {Object.entries(monitor.rows || {}).map(([k, v]) => (
                  <span key={k}>
                    {k.toUpperCase().replace('_', ' ')} <b style={{ color: C.text }}>{String(v)}</b>
                  </span>
                ))}
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <Th>SYNC JOB</Th>
                      <Th>ON / OFF</Th>
                      <Th>STATUS</Th>
                      <Th>LAST RUN</Th>
                      <Th>NEXT RUN</Th>
                      <Th>FETCHED / NEW / UPDATED</Th>
                      <Th>ERROR</Th>
                      <Th></Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(monitor.jobs || []).map(j => (
                      <tr key={j.job_key}>
                        <Td style={{ fontFamily: mono, fontSize: 12 }}>{j.job_key}</Td>
                        <Td>
                          <Switch
                            on={!!j.enabled}
                            dim={allOn === false}
                            disabled={busy === 'job:' + j.job_key}
                            onClick={() => jobSet(j.job_key, { enabled: !j.enabled })}
                          />
                        </Td>
                        <Td>
                          <Badge
                            color={
                              j.status === 'OK'
                                ? C.green
                                : j.status === 'FAILED'
                                  ? C.red
                                  : j.status === 'RUNNING'
                                    ? C.blue
                                    : C.faint
                            }
                          >
                            {j.status}
                            {j.attempts ? ` ×${j.attempts}` : ''}
                          </Badge>
                        </Td>
                        <Td style={{ fontFamily: mono, fontSize: 12 }}>{when(j.last)}</Td>
                        <Td style={{ fontFamily: mono, fontSize: 12 }}>{when(j.next)}</Td>
                        <Td style={{ fontFamily: mono, fontSize: 12 }}>
                          {j.fetched} / {j.inserted} / {j.updated}
                        </Td>
                        <Td style={{ fontFamily: exo, fontSize: 12, color: C.red, maxWidth: 320 }}>{j.error || ''}</Td>
                        <Td>
                          <Btn
                            variant="ghost"
                            color={C.blue}
                            disabled={busy === 'sync:' + j.job_key}
                            onClick={() => syncNow(j.job_key)}
                          >
                            {busy === 'sync:' + j.job_key ? 'RUNNING…' : 'SYNC NOW'}
                          </Btn>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ overflowX: 'auto', borderTop: `1px solid ${C.border}` }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <Th>PROVIDER (24 H)</Th>
                      <Th>CALLS</Th>
                      <Th>ERRORS</Th>
                      <Th>AVG MS</Th>
                      <Th>QUOTA USED</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {(monitor.calls_24h || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: '10px 12px', fontFamily: exo, fontSize: 12, color: C.faint }}>
                          No calls in the last 24 hours
                        </td>
                      </tr>
                    ) : (
                      (monitor.calls_24h || []).map(c => (
                        <tr key={c.code}>
                          <Td style={{ fontFamily: mono, fontSize: 12 }}>{c.code}</Td>
                          <Td>{c.calls}</Td>
                          <Td style={{ color: c.errors ? C.red : undefined }}>{c.errors}</Td>
                          <Td>{c.avg_ms}</Td>
                          <Td>{c.consumed}</Td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ))}
      </Panel>

      <Drawer
        open={!!open}
        onClose={() => setOpen(null)}
        kicker={open?.industry}
        title={open?.provider_name || ''}
        width={620}
        footer={
          <>
            {open?.connector_key && (
              <Btn
                variant="ghost"
                color={C.blue}
                disabled={busy === 'test:' + open?.code}
                onClick={() => testConn(open.code)}
              >
                TEST CONNECTION
              </Btn>
            )}
            <span style={{ flex: 1 }} />
            {open?.connector_key && (
              <Btn
                variant="ghost"
                color={open?.enabled ? C.red : C.green}
                onClick={() => setEnabled(open, !open.enabled)}
              >
                {open?.enabled ? 'SWITCH OFF' : 'SWITCH ON'}
              </Btn>
            )}
            <Btn variant="ghost" color={C.muted} onClick={() => setOpen(null)}>
              CLOSE
            </Btn>
          </>
        }
      >
        {open && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              fontFamily: exo,
              fontSize: 13,
              color: C.text,
              lineHeight: 1.55,
            }}
          >
            <div style={{ color: C.sec }}>{open.description}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: '6px 12px' }}>
              {(
                [
                  ['Documentation', open.official_documentation_url],
                  ['Website', open.provider_website],
                  ['Sign up', open.registration_url],
                  ['OpenAPI', open.openapi_documentation_url],
                  ['GitHub', open.github_repository_url],
                ] as [string, string][]
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <Fragment key={k}>
                    <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>{k.toUpperCase()}</span>
                    <a href={v} target="_blank" rel="noreferrer" style={{ color: C.blue, wordBreak: 'break-all' }}>
                      {v}
                    </a>
                  </Fragment>
                ))}
              {(
                [
                  ['Access', FREE_LABEL[open.free_access_status] || open.free_access_status],
                  ['Commercial use', open.commercial_use_allowed],
                  ['Licence', open.license],
                  ['Authentication', open.authentication_type],
                  ['Rate limits', open.rate_limits],
                  ['Coverage', open.geographic_coverage],
                  ['Status', open.status + (open.status_note ? ' · ' + open.status_note : '')],
                  ['Verified', `${open.verification_status} · ${when(open.last_verified_at)}`],
                  ['How verified', open.verification_note],
                ] as [string, string][]
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <Fragment key={k}>
                    <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>{k.toUpperCase()}</span>
                    <span>{v}</span>
                  </Fragment>
                ))}
            </div>
            {(open.credentials || []).length > 0 && (
              <div>
                <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginBottom: 4 }}>
                  CREDENTIALS (SET IN VERCEL ENVIRONMENT VARIABLES)
                </div>
                {open.credentials.map(c => (
                  <div key={c.name} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <code style={{ fontFamily: mono, fontSize: 12 }}>{c.env}</code>
                    <Badge color={c.status === 'CONFIGURED' ? C.green : C.amber}>{c.status}</Badge>
                  </div>
                ))}
              </div>
            )}
            <div>
              <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginBottom: 4 }}>
                ENDPOINTS ({(open.endpoints || []).length})
              </div>
              {(open.endpoints || []).length === 0 ? (
                <span style={{ color: C.faint }}>None recorded yet</span>
              ) : (
                open.endpoints.map(e => (
                  <div key={e.id} style={{ borderTop: `1px solid ${C.border}`, padding: '6px 0' }}>
                    <div>
                      <b>{e.endpoint_name}</b>{' '}
                      <Badge
                        color={e.endpoint_status === 'OK' ? C.green : e.endpoint_status === 'FAILING' ? C.red : C.faint}
                      >
                        {e.endpoint_status}
                      </Badge>
                    </div>
                    <code style={{ fontFamily: mono, fontSize: 11, color: C.sec, wordBreak: 'break-all' }}>
                      {e.http_method} {e.endpoint_url}
                    </code>
                    {e.description && <div style={{ fontSize: 12, color: C.sec }}>{e.description}</div>}
                  </div>
                ))
              )}
            </div>
            {(open.jobs || []).length > 0 && (
              <div>
                <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginBottom: 4 }}>SYNC JOBS</div>
                {open.jobs.map(j => (
                  <div
                    key={j.id}
                    style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '4px 0' }}
                  >
                    <code style={{ fontFamily: mono, fontSize: 12 }}>{j.job_key}</code>
                    <span style={{ fontSize: 12, color: C.sec }}>every {j.sync_frequency}</span>
                    <Badge color={j.enabled ? C.green : C.faint}>{j.enabled ? 'ON' : 'OFF'}</Badge>
                    <Btn variant="ghost" color={C.blue} disabled={!!busy} onClick={() => syncNow(j.job_key)}>
                      SYNC NOW
                    </Btn>
                  </div>
                ))}
              </div>
            )}
            {open.usage_7d && (
              <div style={{ fontFamily: mono, fontSize: 12, color: C.sec }}>
                LAST 7 DAYS: {open.usage_7d.calls} calls · {open.usage_7d.errors} errors · avg{' '}
                {open.usage_7d.avg_ms ?? '—'} ms · quota left {open.usage_7d.quota_remaining ?? 'not reported'}
              </div>
            )}
          </div>
        )}
      </Drawer>
      {node}
    </div>
  )
}
