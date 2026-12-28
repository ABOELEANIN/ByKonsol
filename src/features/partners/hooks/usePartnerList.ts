'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { companyMap } from '@/infra/session/companies'
import { errMsg } from '@/shared/ui/kit'
import type { Sort } from '@/shared/lib/listRows'
import { recordOf, rowsOf, unread } from '@/shared/lib/answers'
import { listRoleTypes, tenantIds } from '../data/reads'
import { pv2Counts, pv2List } from '../data/partners'
import { PAGE, type Counts, type ListRow, type RoleType } from '../components/partnersShared'
import { BIG_PAGE, countryStillThere, goesOn, listArgs, shownRows } from '../lib/partnerList'

type Flash = (m: string, ok?: boolean) => void

/** The organizations a Portal Admin can look into, and the roles an external organization can have. */
function useChoices(isPlatformAdmin: boolean, flash: Flash) {
  const supabase = useMemo(() => createClient(), [])
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([])
  const [roleTypes, setRoleTypes] = useState<RoleType[]>([])
  useEffect(() => {
    const tell = (why: string) => why && flash(why, false)
    listRoleTypes(supabase).then(types => {
      tell(unread(types))
      setRoleTypes(rowsOf<RoleType>(types.data))
    })
    if (!isPlatformAdmin) return
    tenantIds(supabase).then(async answer => {
      const ids = (answer.data || []).map(r => r.id)
      const { names, why } = await companyMap(supabase, ids)
      tell(unread(answer) || why)
      setTenants(ids.map(id => ({ id, name: names.get(id)?.name || id })).sort((a, b) => a.name.localeCompare(b.name)))
    })
  }, [supabase, isPlatformAdmin, flash])
  return { tenants, assignable: roleTypes.filter(r => isPlatformAdmin || !r.portal_only) }
}

/** What the person looks for. The search text counts 300 ms after the last key. */
function useFilter(tenantId: string, initialQ: string) {
  const [tenant, setTenant] = useState(tenantId)
  const [q, setQ] = useState(initialQ)
  const [typed, setTyped] = useState(initialQ)
  const [role, setRole] = useState('')
  const [country, setCountry] = useState('')
  const [orgType, setOrgType] = useState('')
  const [category, setCategory] = useState('')
  const [pendingOnly, setPendingOnly] = useState(false)
  useEffect(() => {
    const h = setTimeout(() => setQ(typed.trim()), 300)
    return () => clearTimeout(h)
  }, [typed])
  const filter = useMemo(
    () => ({ tenant, role, country, orgType, category, q }),
    [tenant, role, country, orgType, category, q],
  )
  return {
    filter,
    typed,
    pendingOnly,
    setTenant,
    setTyped,
    setRole,
    setCountry,
    setOrgType,
    setCategory,
    setPendingOnly,
  }
}

/** The numbers beside the filters. Without an answer the numbers and the chosen country stay as they are. */
type Chosen = { tenant: string; role: string; orgType: string; category: string }
function useCounts({ tenant, role, orgType, category }: Chosen, setCountry: (f: (c: string) => string) => void) {
  const supabase = useMemo(() => createClient(), [])
  const [counts, setCounts] = useState<Counts | null>(null)
  const round = useRef(0)
  const loadCounts = useCallback(async () => {
    const mine = ++round.current
    const { data } = await pv2Counts(supabase, {
      p_tenant: tenant,
      p_role: role || null,
      p_type: orgType || null,
      p_category: category || null,
    })
    const c = recordOf<Counts>(data)
    if (mine !== round.current || !c) return
    setCounts(c)
    setCountry(cur => countryStillThere(cur, c))
  }, [supabase, tenant, role, orgType, category, setCountry])
  useEffect(() => {
    loadCounts()
  }, [loadCounts])
  return { counts, loadCounts }
}

export function usePartnerList({
  tenantId,
  isPlatformAdmin,
  initialQ,
  flash,
}: {
  tenantId: string
  isPlatformAdmin: boolean
  initialQ: string
  flash: Flash
}) {
  const supabase = useMemo(() => createClient(), [])
  const choices = useChoices(isPlatformAdmin, flash)
  const f = useFilter(tenantId, initialQ)
  const { filter, pendingOnly, setCountry } = f
  const { counts, loadCounts } = useCounts(filter, setCountry)
  const [rows, setRows] = useState<ListRow[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [sort, setSort] = useState<Sort | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState('')
  const round = useRef(0)
  const rowsAreFor = useRef(filter)

  const load = useCallback(
    async (after: string | null, limit = PAGE) => {
      const mine = ++round.current
      setLoading(true)
      const { data, error } = await pv2List(supabase, listArgs(filter, after, limit))
      if (mine !== round.current) return
      setLoading(false)
      setFailed(error ? errMsg(error) : '')
      if (error) {
        flash(errMsg(error), false)
        // rows of another choice would stand under the wrong heading
        if (rowsAreFor.current !== filter) {
          setRows([])
          setNext(null)
        }
        return
      }
      rowsAreFor.current = filter
      const page = recordOf<{ rows: ListRow[]; next: string | null }>(data)
      const got = rowsOf<ListRow>(page?.rows)
      setRows(prev => (after ? [...prev, ...got] : got))
      setNext(page?.next ?? null)
    },
    [supabase, filter, flash],
  )
  useEffect(() => {
    load(null)
  }, [load])

  const searching = goesOn({ rows, next, pendingOnly, sorted: sort !== null }, counts?.pending)
  useEffect(() => {
    if (searching && !loading && !failed) load(next, BIG_PAGE)
  }, [searching, loading, failed, load, next])

  return {
    ...f,
    ...choices,
    /** Whose list it is, when a Portal Admin chose one */
    nameOfTenant: choices.tenants.find(x => x.id === filter.tenant)?.name || '',
    counts,
    loadCounts,
    rows: shownRows(rows, pendingOnly),
    loading: loading || (searching && !failed),
    failed,
    sorting: { sort, set: setSort },
    canLoadMore: next !== null && !pendingOnly,
    loadMore: () => load(next),
    retry: () => load(null),
    refresh: () => {
      load(null)
      loadCounts()
    },
  }
}

export type PartnerList = ReturnType<typeof usePartnerList>
