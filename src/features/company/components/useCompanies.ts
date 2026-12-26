'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { companyRows } from '@/infra/session/companies'
import { unread } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { useLatest } from '@/shared/lib/useLatest'
import { allDepartments, allOpenInvites, allUsers } from '../data/reads'
import {
  alsoFound,
  countBy,
  managerOf,
  shownCompanies,
  type Company,
  type CompanyFilter,
  type CompanyInvite,
  type CompanyUser,
} from '../lib/companies'
import { useOrgSearch } from './useOrgSearch'

/** The organizations with their people and departments, the filters and the one that is open. */
export function useCompanies() {
  const supabase = useMemo(() => createClient(), [])
  const [companies, setCompanies] = useState<Company[]>([])
  const [asked, setAsked] = useState(false)
  const [why, setWhy] = useState('')
  const ask = useLatest()
  const [users, setUsers] = useState<CompanyUser[]>([])
  const [invites, setInvites] = useState<CompanyInvite[]>([])
  const [depts, setDepts] = useState<{ id: string; organization_id: string }[]>([])
  const [filter, setFilter] = useState<CompanyFilter>('all')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string | null>(null)

  const found = useOrgSearch(search)
  const [outside, setOutside] = useState<Company | null>(null) // the open one, when it is in the general directory

  const load = useCallback(async () => {
    const latest = ask()
    const [c, u, i, d] = await Promise.all([
      // ByKONSOL first, then the Portal Customers, then the partners, each A to Z. The data API returns 1,000 rows at most, so the
      // Portal Customers come before the thousands of partners. A column in .order() must also be in .select().
      companyRows(supabase)
        .select('id,name,tax_id,country_code,company_type,is_active,is_platform')
        .neq('account_type', 'none')
        .order('is_platform', { ascending: false })
        .order('company_type')
        .order('name', { ascending: true }),
      allUsers(supabase),
      allOpenInvites(supabase),
      allDepartments(supabase),
    ])
    if (!latest()) return
    const failed = unread(c, u, i, d)
    setWhy(failed)
    if (failed) return // 0 users or no manager would be wrong: what was read last time stays
    setAsked(true)
    setCompanies((c.data || []) as Company[])
    setUsers((u.data || []) as CompanyUser[])
    setInvites((i.data || []) as CompanyInvite[])
    setDepts((d.data || []) as { id: string; organization_id: string }[])
  }, [ask, supabase])
  useEffect(() => {
    load()
  }, [load])
  // Deep link from search or Users & Logins: /platform/organizations?company=<id>
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('company')
    if (id) setSelected(id)
  }, [])

  // One of the general directory is not in the list: it is read by itself, again after each change
  useEffect(() => {
    if (!selected || !asked || companies.some(c => c.id === selected)) return
    let here = true
    companyRows(supabase, [selected])
      .select('id,name,tax_id,country_code,company_type,is_active')
      .then(({ data, error }) => {
        if (!here) return
        if (error) setWhy(errorText(error))
        else setOutside((data?.[0] as Company | undefined) || null)
      })
    return () => {
      here = false
    }
  }, [asked, companies, selected, supabase])

  const shown = useMemo(
    () => [...shownCompanies(companies, filter, search), ...alsoFound(found.found, companies, filter)],
    [companies, filter, search, found.found],
  )
  const userCount = useMemo(() => countBy(users, u => u.tenant_id), [users])
  const deptCount = useMemo(() => countBy(depts, d => d.organization_id), [depts])
  return {
    ...{ companies, shown, filter, setFilter, search, setSearch, selected, setSelected, load, asked, why, found },
    open: companies.find(c => c.id === selected) || (outside?.id === selected ? outside : null),
    usersOf: (id: string) => userCount.get(id) || 0,
    deptsOf: (id: string) => deptCount.get(id) || 0,
    lmOf: (id: string) => managerOf(id, users, invites),
  }
}
export type Companies = ReturnType<typeof useCompanies>
