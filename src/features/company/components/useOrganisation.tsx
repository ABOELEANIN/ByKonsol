'use client'
/**
 * Organisation: the company's departments → job functions → people, one department per row, each level collapsible,
 * with the same person actions as the user card in Users, plus a full hierarchy diagram.
 * The seven mandatory departments of a Portal Customer cannot be renamed, switched off or deleted.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { useToast } from '@/shared/ui/kit'
import type { Person, Role } from '../lib/people'
import { usePeopleAdmin } from './usePeopleAdmin'
import { companyRows } from '@/infra/session/companies'
import { rowsOf, unread } from '@/shared/lib/answers'
import { assignmentCounts, departmentAssignments, orgTree } from '../data/structure'
import { orgGroups } from '../lib/orgTree'
import { Dept, Fn, AssignedStep, Counts, NO_DEPT, NO_FN } from './OrganisationClientParts'
import { useOrgEdits } from './useOrgEdits'

/** Nothing to show yet, or not known: `why` says the reason */
const unanswered = (peopleKnown: boolean, loading: boolean, depts: Dept[], ...reasons: string[]) => {
  const why = reasons.find(Boolean) || ''
  return { why, waiting: !!why || !peopleKnown || (loading && depts.length === 0) }
}

/** The departments, functions and steps of an organization, or why they are not known: a department whose steps are not known must not look free to delete */
async function readOrg(db: Db, companyId: string) {
  const tree = await orgTree(db, { p_company: companyId })
  const depts = (tree.data?.departments || []) as Dept[]
  const counts: Record<string, Counts> = {}
  const assigned: Record<string, AssignedStep[]> = {}
  const steps = await Promise.all(
    depts.map(async dep => {
      const [cnt, sa] = await Promise.all([
        assignmentCounts(db, { p_kind: 'department', p_id: dep.id }),
        departmentAssignments(db, { p_department: dep.id }),
      ])
      const row = cnt.data?.[0]
      counts[dep.id] = { active: Number(row?.active_assignments || 0), open: Number(row?.open_work || 0) }
      assigned[dep.id] = rowsOf<{
        assignment_id: string
        step_name: string
        process_name: string
        customer_company: string
      }>(sa.data).map(r => ({
        id: r.assignment_id,
        step_name: r.step_name,
        process_name: r.process_name,
        customer: r.customer_company,
      }))
      return [cnt, sa]
    }),
  )
  return { why: unread(tree, ...steps.flat()), depts, fns: (tree.data?.functions || []) as Fn[], counts, assigned }
}

const countsOf = (counts: Record<string, Counts>, dept: { id: string } | null): Counts =>
  (dept && counts[dept.id]) || { active: 0, open: 0 }

type Flash = ReturnType<typeof useToast>['flash']
/** The organizations a portal admin can open; everyone else has only the own one */
function useOrganizationList(supabase: Db, flash: Flash, myCompanyId: string, isPlatformAdmin: boolean) {
  const [companies, setCompanies] = useState<
    { id: string; name: string; company_type: string; is_platform: boolean }[]
  >([])
  const [companyId, setCompanyId] = useState(myCompanyId)
  useEffect(() => {
    if (!isPlatformAdmin) return
    companyRows(supabase)
      .select('id,name,company_type,is_platform')
      .neq('account_type', 'none')
      .order('is_platform', { ascending: false })
      .order('name')
      .then(answer => {
        const failed = unread(answer)
        if (failed) flash(failed, false)
        const list = rowsOf<(typeof companies)[number]>(answer.data)
        setCompanies(list)
        // The platform company has no organisation of its own; start on the first Portal Customer.
        if (list.find(c => c.id === myCompanyId)?.is_platform) {
          const first = list.find(c => !c.is_platform)
          if (first) setCompanyId(first.id)
        }
      })
  }, [flash, supabase, isPlatformAdmin, myCompanyId])

  return { companies, companyId, setCompanyId }
}

/** The departments and functions of an organization */
function useStructure(supabase: Db, companyId: string) {
  const [depts, setDepts] = useState<Dept[]>([])
  const [fns, setFns] = useState<Fn[]>([])
  const [counts, setCounts] = useState<Record<string, Counts>>({})
  const [assigned, setAssigned] = useState<Record<string, AssignedStep[]>>({})
  const [loading, setLoading] = useState(true)
  const [why, setWhy] = useState('')
  const round = useRef(0)
  const loadOrg = useCallback(async () => {
    const mine = ++round.current // a slower answer for an organization that was left must not replace this one
    setLoading(true)
    const org = await readOrg(supabase, companyId)
    if (mine !== round.current) return
    setWhy(org.why)
    if (org.why) return
    setDepts(org.depts)
    setFns(org.fns)
    setCounts(org.counts)
    setAssigned(org.assigned)
    setLoading(false)
  }, [supabase, companyId])

  const clear = () => {
    setDepts([])
    setFns([])
  }
  return { depts, fns, counts, assigned, loading, why, loadOrg, clear }
}

/** Who works here, who was removed, and where each person has a place */
function placesOf(pa: ReturnType<typeof usePeopleAdmin>, fns: Fn[]) {
  const live = pa.people.filter(p => !p.removed_at)
  const removed = pa.people.filter(p => p.removed_at)
  const deptsOf = (p: Person) => pa.userDepts[p.id] || []
  const fnsOf = (p: Person) => (p.function_ids || []).filter(id => fns.some(f => f.id === id))
  const holders = (fnId: string) => live.filter(p => (p.function_ids || []).includes(fnId))
  return { live, removed, deptsOf, fnsOf, holders }
}

export function useOrganisation({
  myCompanyId,
  myCompanyName,
  myCompanyType = 'customer',
  isPlatformAdmin,
  isSuperAdmin = false,
  viewerRole = null,
  viewerId = '',
}: {
  myCompanyId: string
  myCompanyName: string
  myCompanyType?: 'customer' | 'stakeholder'
  isPlatformAdmin: boolean
  isSuperAdmin?: boolean
  viewerRole?: Role | null
  viewerId?: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const { companies, companyId, setCompanyId } = useOrganizationList(supabase, flash, myCompanyId, isPlatformAdmin)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [view, setView] = useState<'dept' | 'reporting'>('dept')
  const [diagramOpen, setDiagramOpen] = useState(true)
  const [showRemoved, setShowRemoved] = useState(false)

  const company = companies.find(c => c.id === companyId)
  const companyName = company?.name || myCompanyName
  const companyType = (company?.company_type || myCompanyType) as 'customer' | 'stakeholder'

  const org = useStructure(supabase, companyId)
  const { depts, fns, counts, loading, why, loadOrg } = org
  const pa = usePeopleAdmin({
    supabase,
    companyId,
    viewer: { id: viewerId, role: viewerRole, companyType, ownCompany: companyId === myCompanyId },
    internal: companyId === myCompanyId,
    depts: depts.map(d => ({ id: d.id, name: d.name })),
    fns: fns.map(f => ({ id: f.id, name: f.name })),
    flash,
    onChanged: loadOrg,
  })
  const loadPeople = pa.load
  useEffect(() => {
    loadOrg()
    loadPeople()
  }, [loadOrg, loadPeople])
  const reload = () => {
    loadOrg()
    loadPeople()
  }

  const placed = placesOf(pa, fns)
  const { live, deptsOf, fnsOf } = placed
  const deptItems = depts.map(d => ({ id: d.id, name: d.name }))
  const fnItems = fns.map(f => ({ id: f.id, name: f.name }))

  const isOpen = (k: string) => open[k] === true
  const flip = (k: string) => setOpen(o => ({ ...o, [k]: !o[k] }))

  const edits = useOrgEdits({ supabase, companyId, depts, flash, loadOrg, reload })

  const unplaced = live.filter(p => deptsOf(p).length === 0 && fnsOf(p).length === 0)
  const groups = orgGroups(depts, fns, unplaced.length, NO_DEPT)
  const deptOptions = [
    ...deptItems.map(d => ({ value: d.id, label: d.name })),
    { value: NO_DEPT, label: 'No department' },
  ]
  const delCounts = countsOf(counts, edits.confirmDept)
  const allKeys = () => [
    ...groups.map(g => g.key),
    ...groups.flatMap(g => [...g.items.map(f => `${g.key}/${f.id}`), `${g.key}/${NO_FN}`]),
  ]

  return {
    ...edits,
    isPlatformAdmin,
    isSuperAdmin,
    node,
    companies,
    companyId,
    /** another organization: nothing of the one before stays on the screen */
    setCompanyId: (id: string) => {
      org.clear()
      setCompanyId(id)
    },
    depts,
    fns,
    counts,
    assigned: org.assigned,
    ...unanswered(pa.known, loading, depts, why, pa.why),
    reload,
    setOpen,
    view,
    setView,
    diagramOpen,
    setDiagramOpen,
    showRemoved,
    setShowRemoved,
    companyName,
    pa,
    ...placed,
    deptItems,
    fnItems,
    isOpen,
    flip,
    unplaced,
    groups,
    deptOptions,
    delCounts,
    allKeys,
  }
}
export type OrgM = ReturnType<typeof useOrganisation>
