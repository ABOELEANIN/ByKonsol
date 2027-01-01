'use client'
// The orders of one organization (or of all), its external organizations, and the links to the orders of others.
import { useCallback, useEffect, useState } from 'react'
import { lastGet, lastPut } from '@/infra/cache/lastSeen'
import { companyMap } from '@/infra/session/companies'
import type { Db } from '@/infra/supabase/types'
import { rowsOf, unread } from '@/shared/lib/answers'
import type { LinkInfo, SharedOrder } from '../components/OrderLinks'
import { listMyLinks, listSharedOrders } from '../data/links'
import { useLatest } from '@/shared/lib/useLatest'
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

async function readOrders({ supabase, kind, company }: Scope) {
  const [o, p] = await Promise.all([
    listOrders(supabase, kind, company),
    company ? listPartners(supabase, company) : Promise.resolve({ data: [], error: null }),
  ])
  const rows = rowsOf<Omit<Order, 'stakeholders' | 'billing'> & { party_organization_id: string | null }>(o.data)
  const { names, why } = await companyMap(
    supabase,
    rows.flatMap(x => [x.party_organization_id, x.billing_party_id]),
  )
  const orders: Order[] = rows.map(x => ({
    ...x,
    stakeholders: names.get(x.party_organization_id || '') || null,
    billing: names.get(x.billing_party_id || '') || null,
    lines: (x.lines || []).sort((a, b) => a.line_no - b.line_no),
  }))
  // null: not read, which is not the same as none
  return {
    orders: o.error ? null : orders,
    parties: p.error ? null : rowsOf<PartnerRow>(p.data).map(partyOf),
    why: unread(o, p) || why,
  }
}

type Lists = { orders: Order[]; parties: Party[] }

/** What could not be read stays as it was seen last time; the screen says so beside it. */
const shownLists = (now: Awaited<ReturnType<typeof readOrders>>, seen: Lists | null | undefined): Lists => ({
  orders: now.orders ?? seen?.orders ?? [],
  parties: now.parties ?? seen?.parties ?? [],
})

export function useOrderList(scope: Scope) {
  const { supabase, kind, company, flash } = scope
  const [orders, setOrders] = useState<Order[]>([])
  const [parties, setParties] = useState<Party[]>([])
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  const ask = useLatest()

  const load = useCallback(async () => {
    const latest = ask()
    // show the list seen last time at once, then reload it
    const key = `orders:${kind}:${company || 'all'}`
    const seen = await lastGet<Lists>(supabase, key)
    if (!latest()) return
    if (seen) {
      setOrders(seen.orders)
      setParties(seen.parties)
    }
    setLoading(!seen)
    const now = await readOrders({ supabase, kind, company, flash })
    if (!now.why) lastPut(supabase, key, { orders: now.orders, parties: now.parties })
    if (!latest()) return // another organization was chosen meanwhile
    const shown = shownLists(now, seen)
    setOrders(shown.orders)
    setParties(shown.parties)
    setWhy(now.why)
    setLoading(false)
  }, [ask, company, flash, kind, supabase])
  useEffect(() => {
    load()
  }, [load])
  return { orders, parties, loading, why, load }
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
    const failed = unread(s, k)
    if (failed) flash(failed, false)
    setShared((s.data || []) as SharedOrder[])
    setLinks((k.data || []) as LinkInfo[])
  }, [ask, company, flash, kind, myCompany, supabase])
  useEffect(() => {
    loadLinks()
  }, [loadLinks])
  return { shared, links, loadLinks }
}
