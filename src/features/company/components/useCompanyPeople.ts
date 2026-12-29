'use client'
// The user card in Users: the people of the chosen organization as a sorted list and as reporting lines.
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unread } from '@/shared/lib/answers'
import { useToast } from '@/shared/ui/kit'
import { companyFunctions, departmentNames, userCompany } from '../data/reads'
import { roleName, sortPeople, type CompanyType, type Item, type Person, type Role, type Sort } from '../lib/people'
import { usePeopleAdmin } from './usePeopleAdmin'

export interface CompanyPeopleProps {
  companyId: string
  companyType: CompanyType
  viewerRole: Role | null
  viewerId: string
  /** true when the viewer manages this company (their own). Another company's people are only managed by that company or a Portal Admin. */
  ownCompany?: boolean
  /** a new number: the departments were changed, read everything again */
  rev?: number
}

export function useCompanyPeople({
  companyId,
  companyType,
  viewerRole,
  viewerId,
  ownCompany = false,
  rev = 0,
}: CompanyPeopleProps) {
  const [supabase] = useState(createClient)
  const { flash, node } = useToast()
  const [depts, setDepts] = useState<Item[]>([])
  const [fns, setFns] = useState<Item[]>([])
  const [placesLoading, setPlacesLoading] = useState(true)
  const [placesWhy, setPlacesWhy] = useState('')
  const [showRemoved, setShowRemoved] = useState(false)
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set())
  const [sort, setSort] = useState<Sort>({ key: 'name', dir: 'asc' })
  const [viewerCompany, setViewerCompany] = useState<string | null>(null)

  // Whose company is the viewer in? The users of that company are "internal", others "external".
  useEffect(() => {
    userCompany(supabase, viewerId).then(({ data }) => setViewerCompany(data?.tenant_id || null))
  }, [supabase, viewerId])

  const loadPlaces = useCallback(async () => {
    const [d, f] = await Promise.all([departmentNames(supabase, companyId), companyFunctions(supabase, companyId)])
    const failed = unread(d, f)
    setPlacesWhy(failed)
    if (failed) return setPlacesLoading(true)
    setDepts((d.data || []) as Item[])
    setFns((f.data || []) as Item[])
    setPlacesLoading(false)
  }, [companyId, supabase])

  const internal = ownCompany || (viewerCompany !== null && viewerCompany === companyId)
  const viewer = { id: viewerId, role: viewerRole, companyType, ownCompany }
  const admin = usePeopleAdmin({ supabase, companyId, viewer, internal, depts, fns, flash })
  const { load, people, userDepts, personName } = admin
  const loadAll = useCallback(() => {
    loadPlaces()
    load()
  }, [loadPlaces, load])
  useEffect(() => {
    loadAll()
  }, [loadAll, rev])

  const names = (items: Item[], ids: string[] | null) =>
    (ids || []).map(id => items.find(x => x.id === id)?.name).filter((n): n is string => !!n)
  const deptNames = (p: Person) => names(depts, userDepts[p.id])
  const fnNames = (p: Person) => names(fns, p.function_ids)
  const column: Record<Sort['key'], (p: Person) => string> = {
    name: p => p.full_name,
    username: p => p.username || p.email,
    role: p => (p.portal_role ? roleName(p.portal_role, internal) : ''),
    departments: p => deptNames(p).sort().join(', '),
    functions: p => fnNames(p).sort().join(', '),
    manager: p => personName(p.manager_id),
    status: p => (p.removed_at ? '3 REMOVED' : p.is_active ? '1 ACTIVE' : '2 INACTIVE'),
  }

  return {
    ...admin,
    node,
    companyId,
    why: placesWhy || admin.why,
    loading: admin.loading || placesLoading,
    loadAll,
    showRemoved,
    setShowRemoved,
    unfolded,
    setUnfolded,
    sort,
    setSort,
    listed: sortPeople(
      people.filter(p => showRemoved || !p.removed_at),
      column[sort.key],
      sort.dir,
    ),
    deptNames,
    fnNames,
  }
}
export type PeopleM = ReturnType<typeof useCompanyPeople>
