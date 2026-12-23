'use client'
// The orders of one organization (or of all), its external organizations, and the links to the orders of others.
import { useCallback, useEffect, useRef, useState } from 'react'
import { lastGet, lastPut } from '@/infra/cache/lastSeen'
import { companyMap } from '@/infra/session/companies'
import type { Db } from '@/infra/supabase/types'
import { rowsOf } from '@/shared/lib/answers'
import type { LinkInfo, SharedOrder } from '../components/OrderLinks'
import { listMyLinks, listSharedOrders } from '../data/links'
import { listOrders, listPartners } from '../data/orders'
import { partyOf, type PartnerRow } from '../lib/orderRules'
import type { OrderKind } from '../lib/ordersExcel'
import type { Order, Party } from '../lib/ordersShared'

export type Flash = (message: string, ok?: boolean) => void
interface Scope {
  supabase: Db
  kind: OrderKind
  company: string
  flash: Flash
}

/** Gives each question a number. An answer counts only while no newer question was asked. */
function useLatest() {
  const round = useRef(0)
  return useCallback(() => {
    const mine = ++round.current
    return () => mine === round.current
  }, [])
}

async function readOrders({ supabase, kind, company, flash }: Scope) {
  const [o, p] = await Promise.all([
    listOrders(supabase, kind, company),
    company ? listPartners(supabase, company) : Promise.resolve({ data: [], error: null }),
  ])
  if (o.error) flash(o.error.message, false)
  if (p.error) flash(p.error.message, false)
  const rows = rowsOf<Omit<Order, 'stakeholders'> & { party_company_id: string | null }>(o.data)
  const names = await companyMap(
    supabase,
    rows.map(x => x.party_company_id),
  )
  const orders: Order[] = rows.map(x => ({
    ...x,
    stakeholders: names.get(x.party_company_id || '') || null,
    lines: (x.lines || []).sort((a, b) => a.line_no - b.line_no),
  }))
  return { orders, parties: rowsOf<PartnerRow>(p.data).map(partyOf), complete: !o.error && !p.error }
}

export function useOrderList(scope: Scope) {
  const { supabase, kind, company, flash } = scope
  const [orders, setOrders] = useState<Order[]>([])
  const [parties, setParties] = useState<Party[]>([])
  const [loading, setLoading] = useState(true)
  const ask = useLatest()

  const load = useCallback(async () => {
    const latest = ask()
    // show the list seen last time at once, then reload it
    const key = `orders:${kind}:${company || 'all'}`
    const seen = await lastGet<{ orders: Order[]; parties: Party[] }>(supabase, key)
    if (!latest()) return
    if (seen) {
      setOrders(seen.orders)
      setParties(seen.parties)
    }
    setLoading(!seen)
    const now = await readOrders({ supabase, kind, company, flash })
    if (now.complete) lastPut(supabase, key, { orders: now.orders, parties: now.parties })
    if (!latest()) return // another organization was chosen meanwhile
    setOrders(now.orders)
    setParties(now.parties)
    setLoading(false)
  }, [ask, company, flash, kind, supabase])
  useEffect(() => {
    load()
  }, [load])
  return { orders, parties, loading, load }
}

/** Orders that other organizations on the portal made with this one, and the links between orders. */
export function useOrderLinks({ supabase, kind, company, flash }: Scope, myCompany: string) {
  const [shared, setShared] = useState<SharedOrder[]>([])
  const [links, setLinks] = useState<LinkInfo[]>([])
  const ask = useLatest()
  const loadLinks = useCallback(async () => {
    const latest = ask()
    if (!company || company !== myCompany) {
      setShared([])
      setLinks([])
      return
    }
    const [s, k] = await Promise.all([listSharedOrders(supabase, kind), listMyLinks(supabase, kind)])
    if (!latest()) return
    if (s.error) flash(s.error.message, false)
    setShared((s.data || []) as SharedOrder[])
    setLinks((k.data || []) as LinkInfo[])
  }, [ask, company, flash, kind, myCompany, supabase])
  useEffect(() => {
    loadLinks()
  }, [loadLinks])
  return { shared, links, loadLinks }
}
