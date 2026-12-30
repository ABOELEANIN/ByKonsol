import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg, useToast } from '@/shared/ui/kit'
import { fromBox } from '@/shared/lib/when'
import { intelAllGet, intelMonitor, intelProvider, intelProviders, intelSearch } from '../../data/admin'
import type { ApiAnswer, DataRow, Kind, Monitor, Provider, ProviderDetail, Tab } from './types'

type Db = ReturnType<typeof createClient>
type Flash = ReturnType<typeof useToast>['flash']

/** Sends one order to the server; `busy` names the button that waits for the answer */
function usePost(flash: Flash) {
  const [busy, setBusy] = useState('')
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
    } catch (e) {
      flash(errMsg(e), false)
      return {}
    } finally {
      setBusy('')
    }
  }

  return { busy, post }
}

/** The search in the data that was fetched */
function useDataSearch(supabase: Db, flash: Flash, shown: boolean) {
  const [kind, setKind] = useState<Kind>('WEATHER')
  const [dq, setDq] = useState('')
  const [box, setBox] = useState('')
  const [since, setSince] = useState('')
  const [rows, setRows] = useState<DataRow[]>([])
  const [dataLoading, setDataLoading] = useState(false)
  const latestData = useLatest()
  const loadData = useCallback(async () => {
    const newest = latestData()
    setDataLoading(true)
    const b = box
      .split(/[\s,]+/)
      .map(Number)
      .filter(n => Number.isFinite(n))
    const args: Parameters<typeof intelSearch>[1] = {
      p_kind: kind,
      p_q: dq || null,
      p_since: fromBox(since) || null,
      p_limit: 500,
    }
    if (b.length === 4) Object.assign(args, { p_min_lat: b[0], p_min_lon: b[1], p_max_lat: b[2], p_max_lon: b[3] })
    const { data, error } = await intelSearch(supabase, args)
    if (!newest()) return
    if (error) flash(errMsg(error), false)
    setRows(rowsOf<DataRow>(data)) // never the rows of the kind that was shown before
    setDataLoading(false)
  }, [supabase, kind, dq, box, since, flash, latestData])

  useEffect(() => {
    if (shown) loadData()
  }, [shown, kind]) // eslint-disable-line react-hooks/exhaustive-deps -- the other filters wait for the Search button
  return { kind, setKind, dq, setDq, box, setBox, since, setSince, rows, dataLoading, loadData }
}

/** The list of providers, and what it is narrowed down to */
function useProviders(supabase: Db, flash: Flash) {
  const [providers, setProviders] = useState<Provider[]>([])
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  const [q, setQ] = useState('')
  const [industry, setIndustry] = useState('')
  const [category, setCategory] = useState('')
  const [free, setFree] = useState('')
  const latestList = useLatest()

  // A read that fails leaves what was shown; the answer to the newest question counts.
  const loadProviders = useCallback(async () => {
    const newest = latestList()
    setLoading(true)
    const { data, error } = await intelProviders(supabase, {
      p_q: q || null,
      p_industry: industry || null,
      p_category: category || null,
      p_free: free || null,
    })
    if (!newest()) return
    setWhy(error ? errMsg(error) : '')
    if (error) flash(errMsg(error), false)
    else setProviders(rowsOf<Provider>(data))
    setLoading(false)
  }, [supabase, q, industry, category, free, flash, latestList])

  useEffect(() => {
    loadProviders()
  }, [loadProviders])
  const categories = useMemo(() => Array.from(new Set(providers.map(p => p.category))).sort(), [providers])
  return {
    providers,
    loading,
    why,
    loadProviders,
    q,
    setQ,
    industry,
    setIndustry,
    category,
    setCategory,
    free,
    setFree,
    categories,
  }
}

/** The data and the actions of the API INTEGRATIONS screen. */
export function useIntegrations() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [tab, setTab] = useState<Tab>('REGISTRY')
  const list = useProviders(supabase, flash)
  const { loadProviders } = list
  const [monitorWhy, setMonitorWhy] = useState('')
  const [open, setOpen] = useState<ProviderDetail | null>(null)
  const { busy, post } = usePost(flash)
  const [monitor, setMonitor] = useState<Monitor | null>(null)
  const [allOn, setAllOn] = useState<boolean | null>(null)
  const search = useDataSearch(supabase, flash, tab === 'DATA')

  const loadMonitor = useCallback(async () => {
    const { data, error } = await intelMonitor(supabase)
    setMonitorWhy(error ? errMsg(error) : '')
    if (error) return flash(errMsg(error), false)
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

  const loadAll = useCallback(async () => {
    const { data, error } = await intelAllGet(supabase)
    if (error) flash(errMsg(error), false)
    else setAllOn(data !== false)
  }, [supabase, flash])
  useEffect(() => {
    loadAll()
  }, [loadAll])
  useEffect(() => {
    if (tab === 'MONITORING' || tab === 'CONNECTIONS') loadMonitor()
  }, [tab, loadMonitor])

  // The provider that is on the screen when an answer comes, which may not be the one that was asked about
  const shown = useRef(open)
  shown.current = open
  const readAgain = (code = shown.current?.code) => {
    if (code && shown.current?.code === code) openProvider(code)
  }

  const testConn = async (code: string) => {
    const j = await post('/api/intel/test', { code }, 'test:' + code)
    if (j.detail !== undefined) flash(`${code}: ${j.detail}`, !!j.ok)
    readAgain(code)
    loadProviders()
  }
  const setEnabled = async (p: Provider, enabled: boolean) => {
    let override = false
    if (enabled && p.commercial_use_allowed !== 'YES') {
      override = window.confirm(
        `${p.provider_name}: commercial use is "${p.commercial_use_allowed || 'UNKNOWN'}". Licence: ${p.license || 'not stated'}.\n\nSwitch it on only if you have checked the licence covers MyLogistics. Continue?`,
      )
      if (!override) return
    }
    const j = await post('/api/intel/admin', { action: 'enable', code: p.code, enabled, override }, 'en:' + p.code)
    if (j?.ok) {
      flash(`${p.provider_name} ${enabled ? 'switched on' : 'switched off'}`, true)
      loadProviders()
      readAgain(p.code)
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
      readAgain()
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
    readAgain()
  }
  const checkCreds = async () => {
    const j = await post('/api/intel/admin', { action: 'check_credentials' }, 'creds')
    if (j?.ok) {
      flash(`${j.configured} of ${j.checked} credential variables are set on the server`, true)
      loadProviders()
    }
  }

  const exportUrl = (what: string, format: 'csv' | 'json') =>
    `/api/intel/export?what=${what}&format=${format}${tab === 'DATA' && search.dq ? '&q=' + encodeURIComponent(search.dq) : ''}`

  return {
    tab,
    setTab,
    ...list,
    why: { list: list.why, monitor: monitorWhy },
    loadMonitor,
    open,
    setOpen,
    busy,
    monitor,
    ...search,
    allOn,
    testConn,
    setEnabled,
    setAll,
    jobSet,
    syncNow,
    checkCreds,
    exportUrl,
    openProvider,
    node,
  }
}
export type Integrations = ReturnType<typeof useIntegrations>
