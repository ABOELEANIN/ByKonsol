'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { C, Th, errMsg, useToast } from '@/shared/ui/kit'
import {
  directorMake,
  inviteCancel,
  setLogisticsManager,
  setUserManager,
  userDepartmentAdd,
  userDepartmentRemove,
  userRemove,
  userSetFunctions,
  userUpdate,
} from '../data/people'
import {
  companyFunctions,
  companyPeople,
  departmentNames,
  openInvites,
  userCompany,
  userDepartments,
} from '../data/reads'
import { setUserActive } from '../data/tables'
import { Role, ROLE_LABEL, ROLE_COLOR, Person, Invite, Fn, Dept, DeptSel, SortKey } from './CompanyPeopleParts'

export function useCompanyPeople({
  companyId,
  companyType,
  viewerRole,
  viewerId,
  ownCompany = false,
}: {
  companyId: string
  companyType: 'client' | 'stakeholder'
  viewerRole: Role | null
  viewerId: string
  ownCompany?: boolean
}) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const [people, setPeople] = useState<Person[]>([])
  const [invites, setInvites] = useState<Invite[]>([])
  const [depts, setDepts] = useState<Dept[]>([])
  const [loading, setLoading] = useState(true)
  const [loginFor, setLoginFor] = useState<Invite | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<Person | null>(null)
  const [ef, setEf] = useState<Record<string, string>>({})
  const [efDepts, setEfDepts] = useState<DeptSel>({})
  const [formDepts, setFormDepts] = useState<DeptSel>({})
  const [userDepts, setUserDepts] = useState<Record<string, string[]>>({})
  const [fns, setFns] = useState<Fn[]>([])
  const [efFns, setEfFns] = useState<string[]>([])
  const [formFns, setFormFns] = useState<string[]>([])
  const [removing, setRemoving] = useState<Person | null>(null)
  const [showRemoved, setShowRemoved] = useState(false)
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'name', dir: 'asc' })
  const [viewerCompany, setViewerCompany] = useState<string | null>(null)
  const [resetting, setResetting] = useState<Person | null>(null)

  // Whose company is the viewer in? Stakeholder Users of that company are "internal", others "external".
  useEffect(() => {
    userCompany(supabase, viewerId).then(({ data }) => setViewerCompany(data?.tenant_id || null))
  }, [supabase, viewerId])
  const internal = ownCompany || (viewerCompany !== null && viewerCompany === companyId)
  const roleLabel = (r: Role) =>
    r === 'stakeholder_user' ? (internal ? 'INTERNAL USER' : 'EXTERNAL USER') : ROLE_LABEL[r]
  const roleColor = (r: Role) => (r === 'stakeholder_user' && !internal ? '#2DD4BF' : ROLE_COLOR[r])

  const isPlatform = viewerRole === 'super_admin' || viewerRole === 'portal_admin'
  const deptLabel = (_uid: string, deptId: string) => depts.find(x => x.id === deptId)?.name || '?'
  const fnNames = (p: Person) =>
    (p.function_ids || []).map(id => fns.find(f => f.id === id)?.name).filter(Boolean) as string[]

  const load = useCallback(async () => {
    setLoading(true)
    const [u, i, d] = await Promise.all([
      companyPeople(supabase, companyId),
      openInvites(supabase, companyId),
      departmentNames(supabase, companyId),
    ])
    const ppl = (u.data || []) as Person[]
    setPeople(ppl)
    const map: Record<string, string[]> = {}
    if (ppl.length) {
      const { data: ud } = await userDepartments(
        supabase,
        ppl.map(x => x.id),
      ).order('created_at')
      for (const r of (ud || []) as { user_id: string; department_id: string }[])
        (map[r.user_id] ||= []).push(r.department_id)
    }
    setUserDepts(map)
    setInvites((i.data || []) as Invite[])
    setDepts((d.data || []) as Dept[])
    const { data: fl } = await companyFunctions(supabase, companyId)
    setFns((fl || []) as Fn[])
    setLoading(false)
  }, [companyId, supabase])

  useEffect(() => {
    load()
  }, [load])

  // Which roles can this viewer hand out here?
  const grantable: Role[] = (() => {
    if (viewerRole === 'super_admin')
      return companyType === 'client'
        ? ['logistics_manager', 'logistics_director', 'stakeholder_user', 'portal_admin']
        : ['stakeholder_admin', 'stakeholder_user']
    if (viewerRole === 'portal_admin')
      return companyType === 'client'
        ? ['logistics_manager', 'stakeholder_user']
        : ['stakeholder_admin', 'stakeholder_user']
    if (viewerRole === 'logistics_manager')
      return companyType === 'client' ? ['stakeholder_user'] : ['stakeholder_admin', 'stakeholder_user']
    if (viewerRole === 'stakeholder_admin') return ['stakeholder_user']
    return []
  })()

  async function createLogin(payload: Record<string, unknown>) {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/logins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error || 'Failed')
      flash(`Login created — ${j.username} must set a new password at first sign-in`)
      setLoginFor(null)
      setAdding(false)
      setForm({})
      await load()
    } catch (e) {
      flash(errMsg(e), false)
    }
    setBusy(false)
  }

  async function addDepartment(userId: string, deptId: string) {
    const { error } = await userDepartmentAdd(supabase, { p_user: userId, p_department: deptId })
    if (error) flash(errMsg(error), false)
    else {
      flash('Department added')
      load()
    }
  }
  async function removeDepartment(userId: string, deptId: string) {
    const { error } = await userDepartmentRemove(supabase, { p_user: userId, p_department: deptId })
    if (error) flash(errMsg(error), false)
    else {
      flash('Department removed')
      load()
    }
  }

  async function setFunctions(p: Person, ids: string[]) {
    const { error } = await userSetFunctions(supabase, { p_user: p.id, p_functions: ids })
    if (error) flash(errMsg(error), false)
    else {
      flash('Function updated')
      load()
    }
  }

  async function setManager(userId: string, managerId: string) {
    const { error } = await setUserManager(supabase, { p_user: userId, p_manager: managerId || null })
    if (error) flash(errMsg(error), false)
    else {
      flash('Manager updated')
      load()
    }
  }

  async function makeDirector(userId: string) {
    const { error } = await directorMake(supabase, { p_user: userId, p_on: true })
    if (error) flash(errMsg(error), false)
    else {
      flash('Logistics Director set')
      load()
    }
  }
  async function makeManager(userId: string) {
    const { error } = await setLogisticsManager(supabase, { p_company: companyId, p_user: userId })
    if (error) flash(errMsg(error), false)
    else {
      flash('Logistics manager set — ownership transferred')
      load()
    }
  }

  /** Portal admins reset Logistics Managers; a Logistics Manager resets Internal Users of their own company. */
  const canResetPassword = (p: Person) =>
    !p.is_protected &&
    p.id !== viewerId &&
    !p.removed_at &&
    !!p.username &&
    ((isPlatform && p.portal_role === 'logistics_manager') ||
      (viewerRole === 'logistics_manager' && ownCompany && p.portal_role === 'stakeholder_user'))
  async function toggleActive(p: Person) {
    const { error } = await setUserActive(supabase, p.id, !p.is_active)
    if (error) flash(errMsg(error), false)
    else {
      flash(p.is_active ? 'User deactivated' : 'User reactivated')
      load()
    }
  }

  async function saveEdit() {
    if (!editing) return
    setBusy(true)
    const { error } = await userUpdate(supabase, {
      p_user: editing.id,
      p_full_name: ef.full_name,
      p_id_type: ef.id_type || 'NID',
      p_id_country: ef.id_country,
      p_id_number: ef.id_number,
      p_phone: ef.phone,
      p_departments: Object.keys(efDepts),
    })
    if (error) {
      setBusy(false)
      flash(errMsg(error), false)
      return
    }
    if ([...efFns].sort().join() !== [...(editing.function_ids || [])].sort().join()) {
      const r = await userSetFunctions(supabase, { p_user: editing.id, p_functions: efFns })
      if (r.error) {
        setBusy(false)
        flash(`Details saved, but the function was not: ${errMsg(r.error)}`, false)
        load()
        return
      }
    }
    if ((ef.manager_id || '') !== (editing.manager_id || '')) {
      const r = await setUserManager(supabase, { p_user: editing.id, p_manager: ef.manager_id || null })
      if (r.error) {
        setBusy(false)
        flash(`Details saved, but the manager was not: ${errMsg(r.error)}`, false)
        load()
        return
      }
    }
    if (
      isPlatform &&
      (ef.username !== (editing.username || '') || (ef.portal_role && ef.portal_role !== editing.portal_role))
    ) {
      const res = await fetch('/api/admin/logins', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: editing.id, username: ef.username, portal_role: ef.portal_role }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) {
        setBusy(false)
        flash(`Details saved, but: ${j.error || 'username/role not changed'}`, false)
        load()
        return
      }
    }
    setBusy(false)
    flash('Saved')
    setEditing(null)
    load()
  }

  async function confirmRemove() {
    if (!removing) return
    setBusy(true)
    const { error } = await userRemove(supabase, { p_user: removing.id })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(`${removing.full_name} removed — they can no longer sign in`)
    setRemoving(null)
    load()
  }

  async function cancelInvite(i: Invite) {
    if (!window.confirm(`Remove ${i.full_name}? They have no login yet.`)) return
    const { error } = await inviteCancel(supabase, { p_invite: i.id })
    if (error) flash(errMsg(error), false)
    else {
      flash(`${i.full_name} removed`)
      load()
    }
  }

  // A manager manages the people of their own company; a Portal Admin manages everyone's.
  const canManagePerson = (p: Person) =>
    !p.is_protected &&
    p.id !== viewerId &&
    (isPlatform ||
      (ownCompany &&
        (p.portal_role === 'stakeholder_user' ||
          (viewerRole === 'logistics_manager' && p.portal_role === 'stakeholder_admin'))))
  const canEditPerson = (p: Person) => canManagePerson(p) || (p.id === viewerId && !p.is_protected)
  // Roles a Portal Admin can switch a person to here (Logistics Manager goes through MAKE LM)
  const editRoles = (p: Person): Role[] => {
    const base: Role[] = companyType === 'client' ? ['stakeholder_user'] : ['stakeholder_admin', 'stakeholder_user']
    if (companyType === 'client' && (viewerRole === 'super_admin' || p.portal_role === 'portal_admin'))
      base.push('portal_admin')
    if (companyType === 'client' && viewerRole === 'super_admin') base.push('logistics_director')
    if (p.portal_role && !base.includes(p.portal_role)) base.unshift(p.portal_role)
    return base
  }
  // Who can be someone's manager: active people of the same company, not themselves
  const managerOptions = (selfId?: string) =>
    people.filter(x => x.id !== selfId && x.is_active && !x.removed_at).map(x => ({ value: x.id, label: x.full_name }))
  const personName = (id: string | null) => {
    // No manager means this person is at the top of the chain
    if (!id) return 'Top Management'
    const m = people.find(x => x.id === id)
    return m ? `${m.full_name}${m.removed_at ? ' (removed)' : ''}` : 'Top Management'
  }
  const removedCount = people.filter(p => p.removed_at).length
  // Sort the people list by any column, A→Z or Z→A
  const sortValue = (p: Person, k: SortKey): string => {
    if (k === 'name') return p.full_name
    if (k === 'username') return p.username || p.email
    if (k === 'role') return p.portal_role ? roleLabel(p.portal_role) : ''
    if (k === 'departments')
      return (userDepts[p.id] || [])
        .map(id => deptLabel(p.id, id))
        .sort()
        .join(', ')
    if (k === 'functions') return fnNames(p).sort().join(', ')
    if (k === 'manager') return personName(p.manager_id)
    return p.removed_at ? '3 REMOVED' : p.is_active ? '1 ACTIVE' : '2 INACTIVE'
  }
  const listed = people
    .filter(p => showRemoved || !p.removed_at)
    .sort((a, b) => {
      const c = sortValue(a, sort.key).localeCompare(sortValue(b, sort.key), undefined, {
        sensitivity: 'base',
        numeric: true,
      })
      return (sort.dir === 'asc' ? c : -c) || a.full_name.localeCompare(b.full_name)
    })
  const SortTh = ({ k, label }: { k: SortKey; label: string }) => {
    const on = sort.key === k
    return (
      <Th sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button
          type="button"
          onClick={() => setSort(on ? { key: k, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: 'asc' })}
          title={`Sort by ${label.toLowerCase()}`}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            font: 'inherit',
            letterSpacing: 'inherit',
            color: on ? C.text : 'inherit',
            display: 'inline-flex',
            gap: 4,
            alignItems: 'center',
          }}
        >
          {label}
          <span style={{ opacity: on ? 1 : 0.35 }}>{on ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
        </button>
      </Th>
    )
  }

  return {
    companyId,
    companyType,
    viewerRole,
    ownCompany,
    flash,
    node,
    people,
    invites,
    depts,
    loading,
    loginFor,
    setLoginFor,
    adding,
    setAdding,
    form,
    setForm,
    busy,
    editing,
    setEditing,
    ef,
    setEf,
    efDepts,
    setEfDepts,
    formDepts,
    setFormDepts,
    userDepts,
    fns,
    efFns,
    setEfFns,
    formFns,
    setFormFns,
    removing,
    setRemoving,
    showRemoved,
    setShowRemoved,
    folded,
    setFolded,
    resetting,
    setResetting,
    roleLabel,
    roleColor,
    isPlatform,
    deptLabel,
    fnNames,
    load,
    grantable,
    createLogin,
    addDepartment,
    removeDepartment,
    setFunctions,
    setManager,
    makeDirector,
    makeManager,
    canResetPassword,
    toggleActive,
    saveEdit,
    confirmRemove,
    cancelInvite,
    canManagePerson,
    canEditPerson,
    editRoles,
    managerOptions,
    personName,
    removedCount,
    listed,
    SortTh,
  }
}
export type PeopleM = ReturnType<typeof useCompanyPeople>
