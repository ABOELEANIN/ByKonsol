'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { actAsManagerStart, directorLocations, directorOverview, itemsPage, partnerListV2 } from '../data/director'
import { companiesOrders, companiesShipments } from '../data/reads'
import type { Co, Tab } from '../components/directorShared'
import { filterText, matchingPartners, type DirRow, type ListTab } from '../lib/directorLists'

type Page = { rows: DirRow[]; total: number | null }

type Question = { cos: Co[]; co: string; q: string }
type Read = (db: Db, asked: Question) => Promise<Page>
/** The answer, or the refusal thrown */
const given = <A extends { error: unknown }>(answer: A): A => {
  if (answer.error) throw answer.error
  return answer
}
/** All that was found, of which the first 500 are shown */
const first500 = (all: DirRow[]): Page => ({ total: all.length, rows: all.slice(0, 500) })
const idsOf = ({ co, cos }: Question) => (co ? [co] : cos.map(c => c.id))

const orders =
  (table: 'purchase_orders' | 'sales_orders'): Read =>
  async (db, asked) => {
    const text = asked.q.trim()
    let r = companiesOrders(db, table, idsOf(asked))
    if (text) r = r.ilike('order_no', `%${text}%`)
    const { data, count } = given(await r.order('order_date', { ascending: false, nullsFirst: false }).limit(300))
    return { total: count, rows: rowsOf<DirRow>(data) }
  }

/** Each list for the chosen organization, or for all organizations of the director */
const READ: Record<ListTab, Read> = {
  'EXTERNAL ORGANIZATIONS': async (db, { co, q }) => {
    const { data } = given(await partnerListV2(db, { p_company: co || null }))
    return first500(matchingPartners(rowsOf<DirRow>(data), q))
  },
  'GOODS & SERVICES': async (db, { co, q }) => {
    const page = { p_type: null, p_status: null, p_offset: 0, p_limit: 200 }
    const { data } = given(await itemsPage(db, { p_tenant: co || null, p_q: q.trim() || null, ...page }))
    return { total: data?.total ?? 0, rows: rowsOf<DirRow>((data as { rows?: unknown } | null)?.rows) }
  },
  'LOCATIONS & SITES': async (db, { co, q }) => {
    const { data } = given(await directorLocations(db, { p_company: co || null, p_q: q.trim() || null }))
    return first500(rowsOf<DirRow>(data))
  },
  SHIPMENTS: async (db, asked) => {
    const s = filterText(asked.q)
    let r = companiesShipments(db, idsOf(asked))
    if (s) r = r.or(`reference.ilike.%${s}%,description.ilike.%${s}%`)
    const { data, count } = given(await r.order('created_at', { ascending: false }).limit(300))
    return { total: count, rows: rowsOf<DirRow>(data) }
  },
  'PURCHASE ORDERS': orders('purchase_orders'),
  'SALES ORDERS': orders('sales_orders'),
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
      const answer = await READ[tab](supabase, { cos, co, q })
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
