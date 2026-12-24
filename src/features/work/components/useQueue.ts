'use client'
// The data behind the department portals: whose steps, which portal is open, and the filters.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { companyMap } from '@/infra/session/companies'
import { rowsOf, unread } from '@/shared/lib/answers'
import { companyDepartmentNames, queueUsers, userCompanyRole, userDepartmentNames } from '../data/reads'
import { queue } from '../data/work'
import {
  ALL,
  breakdownOf,
  byOrganization,
  filterSteps,
  portalToOpen,
  portalsOf,
  stats,
  type Dept,
  type QueueRow,
  type Role,
} from '../lib/queue'

export interface Person {
  id: string
  full_name: string
  portal_role: Role
  company: string
}
export interface QueueMe {
  id: string
  portal_role: Role | null
  organization_name: string
  isPlatformAdmin: boolean
}

/** The people a platform admin can act as, with the name of their organization, and why some are missing. */
async function peopleToActAs(supabase: Db): Promise<{ list: Person[]; why: string }> {
  const users = await queueUsers(supabase)
  const rows = rowsOf<{ id: string; full_name: string; portal_role: Role; tenant_id: string }>(users.data)
  const { names, why } = await companyMap(
    supabase,
    rows.map(u => u.tenant_id),
  )
  const list = rows.map(u => ({
    id: u.id,
    full_name: u.full_name,
    portal_role: u.portal_role,
    company: names.get(u.tenant_id)?.name || '',
  }))
  return { list, why: unread(users) || why }
}

/** The person's own departments; who manages an organization gets every department of it. */
async function departmentsOf(supabase: Db, uid: string): Promise<{ list: Dept[]; why: string }> {
  const person = await userCompanyRole(supabase, uid)
  const u = person.data
  if (u?.tenant_id && (u.portal_role === 'logistics_manager' || u.portal_role === 'stakeholder_admin')) {
    const all = await companyDepartmentNames(supabase, u.tenant_id)
    return { list: all.data || [], why: unread(all) }
  }
  const own = await userDepartmentNames(supabase, uid)
  const list = (own.data || []).map(r => ({
    id: r.department_id,
    name: (Array.isArray(r.departments) ? r.departments[0] : r.departments)?.name || '?',
  }))
  return { list, why: unread(person, own) }
}

const addressed = () => new URLSearchParams(window.location.search).get('d') || ''

export function useQueue(me: QueueMe, flash: (message: string, ok?: boolean) => void) {
  const supabase = useMemo(() => createClient(), [])
  const [rows, setRows] = useState<QueueRow[]>([])
  const [myDepts, setMyDepts] = useState<Dept[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<string>('')
  const [company, setCompany] = useState('')
  const [status, setStatus] = useState('OPEN')
  const [q, setQ] = useState('')
  const [actingAs, setActingAs] = useState('')
  const [people, setPeople] = useState<Person[]>([])
  const round = useRef(0)

  useEffect(() => {
    if (!me.isPlatformAdmin) return
    peopleToActAs(supabase).then(({ list, why }) => {
      setPeople(list)
      if (why) flash(why, false)
    })
  }, [flash, me.isPlatformAdmin, supabase])

  const load = useCallback(async () => {
    const mine = ++round.current
    setLoading(true)
    const [steps, own] = await Promise.all([
      queue(supabase, actingAs ? { p_user: actingAs } : {}),
      departmentsOf(supabase, actingAs || me.id),
    ])
    if (mine !== round.current) return // another person was chosen meanwhile
    const failed = unread(steps) || own.why
    if (failed) flash(failed, false)
    setRows(
      rowsOf<QueueRow>(steps.data).map(r => ({
        ...r,
        department_id: r.department_id || 'ME',
        department_name: r.department_name || 'Assigned to me',
        record_count: Number(r.record_count),
      })),
    )
    setMyDepts(own.list)
    setLoading(false)
  }, [actingAs, flash, me.id, supabase])
  useEffect(() => {
    load()
  }, [load])

  const depts = useMemo(() => portalsOf(myDepts, rows), [myDepts, rows])
  useEffect(() => {
    if (!loading) setTab(open => portalToOpen(open, addressed(), depts))
  }, [loading, depts])

  function pick(id: string) {
    setTab(id)
    setCompany('')
    const u = new URL(window.location.href)
    u.searchParams.set('d', id)
    window.history.replaceState(null, '', u.toString())
  }
  function actAs(id: string) {
    setActingAs(id)
    setTab('')
  }

  const inTab = useMemo(() => (tab === ALL || !tab ? rows : rows.filter(r => r.department_id === tab)), [rows, tab])
  const role = actingAs ? people.find(p => p.id === actingAs)?.portal_role : me.portal_role
  return {
    rows,
    depts,
    loading,
    people,
    actingAs,
    actAs,
    tab,
    pick,
    inTab,
    company,
    setCompany,
    status,
    setStatus,
    q,
    setQ,
    figures: useMemo(() => stats(inTab), [inTab]),
    breakdown: useMemo(() => breakdownOf(inTab, tab, depts), [inTab, tab, depts]),
    companies: useMemo(
      () => Array.from(new Map(inTab.map(r => [r.customer_company_id, r.customer_company])).entries()),
      [inTab],
    ),
    groups: useMemo(() => byOrganization(filterSteps(inTab, { company, status, q })), [inTab, company, status, q]),
    /** One department is named in the title; more than one, or all of an organization, need the column. */
    showDepartment: tab === ALL || role === 'stakeholder_admin' || role === 'logistics_manager',
  }
}
export type Queue = ReturnType<typeof useQueue>
