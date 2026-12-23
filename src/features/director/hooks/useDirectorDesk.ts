'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { actAsManagerStart, directorLocations, directorOverview, itemsPage, partnerListV2 } from '../data/director'
import { companiesOrders, companiesShipments } from '../data/reads'
import type { Co, Tab } from '../components/directorShared'
import { filterText, matchingPartners, type DirRow, type ListTab } from '../lib/directorLists'

type Page = { rows: DirRow[]; total: number | null }

/** One list for the chosen organization, or for all organizations of the director. A refused question is thrown. */
async function readList(db: Db, tab: ListTab, cos: Co[], co: string, q: string): Promise<Page> {
  const ids = co ? [co] : cos.map(c => c.id)
  const text = q.trim()
  if (tab === 'EXTERNAL ORGANIZATIONS') {
    const { data, error } = await partnerListV2(db, { p_company: co || null })
    if (error) throw error
    const all = matchingPartners(rowsOf<DirRow>(data), q)
    return { total: all.length, rows: all.slice(0, 500) }
  }
  if (tab === 'GOODS & SERVICES') {
    const { data, error } = await itemsPage(db, {
      p_tenant: co || null,
      p_q: text || null,
      p_type: null,
      p_status: null,
      p_offset: 0,
      p_limit: 200,
    })
    if (error) throw error
    return { total: data?.total ?? 0, rows: rowsOf<DirRow>((data as { rows?: unknown } | null)?.rows) }
  }
  if (tab === 'LOCATIONS') {
    const { data, error } = await directorLocations(db, { p_company: co || null, p_q: text || null })
    if (error) throw error
    const all = rowsOf<DirRow>(data)
    return { total: all.length, rows: all.slice(0, 500) }
  }
  if (tab === 'SHIPMENTS') {
    let r = companiesShipments(db, ids)
    const s = filterText(q)
    if (s) r = r.or(`reference.ilike.%${s}%,description.ilike.%${s}%`)
    const { data, error, count } = await r.order('created_at', { ascending: false }).limit(300)
    if (error) throw error
    return { total: count, rows: rowsOf<DirRow>(data) }
  }
  let r = companiesOrders(db, tab === 'PURCHASE ORDERS' ? 'purchase_orders' : 'sales_orders', ids)
  if (text) r = r.ilike('order_no', `%${text}%`)
  const { data, error, count } = await r.order('order_date', { ascending: false, nullsFirst: false }).limit(300)
  if (error) throw error
  return { total: count, rows: rowsOf<DirRow>(data) }
}

const NOTHING: Page = { rows: [], total: null }

/** The rows of the open list. Only the answer to the newest question counts. */
function useList(cos: Co[] | null, tab: Tab, co: string, q: string) {
  const supabase = useMemo(() => createClient(), [])
  const [page, setPage] = useState<Page>(NOTHING)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState('')
  const round = useRef(0)
  const load = useCallback(async () => {
    const mine = ++round.current
    setFailed('')
    setPage(NOTHING)
    setLoading(tab !== 'OVERVIEW' && !!cos)
    if (tab === 'OVERVIEW' || !cos) return
    try {
      const answer = await readList(supabase, tab, cos, co, q)
      if (mine === round.current) setPage(answer)
    } catch (e) {
      if (mine === round.current) setFailed(errMsg(e))
    } finally {
      if (mine === round.current) setLoading(false)
    }
  }, [supabase, tab, co, q, cos])
  useEffect(() => {
    const t = setTimeout(load, q ? 350 : 0)
    return () => clearTimeout(t)
  }, [load, q])
  return { ...page, loading, failed, load }
}

/** The desk of a Logistics Director: the organizations, the open list, and acting as a Logistics Manager. */
export function useDirectorDesk() {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [cos, setCos] = useState<Co[] | null>(null)
  const [cosFailed, setCosFailed] = useState('')
  const [co, setCo] = useState('')
  const [tab, setTab] = useState<Tab>('OVERVIEW')
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [acting, setActing] = useState(false)
  const [refused, setRefused] = useState('')
  const list = useList(cos, tab, co, q)

  const loadCos = useCallback(async () => {
    const { data, error } = await directorOverview(supabase)
    setCosFailed(error ? errMsg(error) : '')
    if (!error) setCos(rowsOf<Co>(data))
  }, [supabase])
  useEffect(() => {
    loadCos()
  }, [loadCos])

  const open = (t: Tab) => {
    setTab(t)
    setQ('')
    setAdding(false)
    setRefused('')
  }
  const actAs = async (id: string, to?: string) => {
    setActing(true)
    setRefused('')
    const { error } = await actAsManagerStart(supabase, { p_customer: id })
    setActing(false)
    if (error) {
      setRefused(errMsg(error))
      return
    }
    window.dispatchEvent(new Event('bykonsol-act-as'))
    router.push(to || '/home')
    router.refresh()
  }
  return {
    ...{ cos, cosFailed, loadCos, co, setCo, tab, open, q, setQ, adding, setAdding, list, actAs },
    busy: acting || list.loading,
    message: refused || list.failed,
  }
}

export type DirectorDeskState = ReturnType<typeof useDirectorDesk>
