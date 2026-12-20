'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import CompanyFunctions from '@/components/portal/CompanyFunctions'
import {
  Badge,
  Btn,
  C,
  Drawer,
  Empty,
  Field,
  Input,
  Panel,
  Select,
  Td,
  Th,
  errMsg,
  mono,
  useToast,
} from '@/components/ui/kit'
import { IdFields } from '@/components/portal/PeopleAdmin'

type Role =
  'logistics_director' | 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'
const ROLE_LABEL: Record<Role, string> = {
  logistics_director: 'LOGISTICS DIRECTOR',
  super_admin: 'SUPER ADMIN',
  portal_admin: 'PORTAL ADMIN',
  logistics_manager: 'LOGISTICS MANAGER',
  stakeholder_admin: 'EXTERNAL ADMIN',
  stakeholder_user: 'INTERNAL USER',
}
const ROLE_COLOR: Record<Role, string> = {
  logistics_director: '#EAB308',
  super_admin: C.purple,
  portal_admin: C.blue,
  logistics_manager: C.green,
  stakeholder_admin: C.orange,
  stakeholder_user: C.amber,
}

interface Person {
  id: string
  full_name: string
  username: string | null
  email: string
  national_id: string | null
  passport_number: string | null
  nationality: string | null
  phone: string | null
  portal_role: Role | null
  department_id: string | null
  manager_id: string | null
  function_ids: string[] | null
  is_active: boolean
  is_protected: boolean
  removed_at: string | null
}
interface Invite {
  id: string
  full_name: string
  username: string | null
  national_id: string | null
  passport_number: string | null
  nationality: string | null
  portal_role: Role
  department_id: string | null
  accepted_at: string | null
}
interface Fn {
  id: string
  name: string
}
interface Dept {
  id: string
  name: string
}
/** Departments a person is in (keys). */
type DeptSel = Record<string, string[]>
type SortKey = 'name' | 'username' | 'role' | 'departments' | 'functions' | 'manager' | 'status'

/** A person is identified by the country that issued their ID plus the ID number (National ID or passport). */

/** Pick-one-or-more chips: departments, or functions from the company's Functions list. */
function ChipPick({
  items,
  value,
  onChange,
  empty,
}: {
  items: { id: string; name: string }[]
  value: string[]
  onChange: (v: string[]) => void
  empty: string
}) {
  if (items.length === 0) return <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{empty}</div>
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {items.map(d => {
        const on = value.includes(d.id)
        return (
          <button
            key={d.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter(x => x !== d.id) : [...value, d.id])}
            style={{
              cursor: 'pointer',
              padding: '5px 10px',
              borderRadius: 4,
              fontSize: 13,
              border: `1px solid ${on ? C.blue : C.border}`,
              background: on ? `${C.blue}22` : 'transparent',
              color: on ? C.text : C.muted,
            }}
          >
            {on ? '✓ ' : ''}
            {d.name}
          </button>
        )
      })}
    </div>
  )
}
function DeptToggle({ depts, value, onChange }: { depts: Dept[]; value: DeptSel; onChange: (v: DeptSel) => void }) {
  return (
    <ChipPick
      items={depts}
      value={Object.keys(value)}
      onChange={ids => onChange(Object.fromEntries(ids.map(i => [i, []])))}
      empty="THIS COMPANY HAS NO DEPARTMENTS YET"
    />
  )
}

/** Departments shown in the people list: chips, removable, with an add menu. */
function DeptChips({
  depts,
  value,
  editable,
  onAdd,
  onRemove,
  label,
}: {
  depts: Dept[]
  value: string[]
  editable: boolean
  onAdd: (id: string) => void
  onRemove: (id: string) => void
  label: (id: string) => string
}) {
  const name = (id: string) => depts.find(d => d.id === id)?.name || '?'
  const rest = depts.filter(d => !value.includes(d.id))
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
      {value.length === 0 && !editable && <span style={{ color: C.faint }}>—</span>}
      {value.map(id => (
        <span
          key={id}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '2px 8px',
            borderRadius: 4,
            border: `1px solid ${C.border}`,
            fontSize: 13,
            color: C.sec,
          }}
        >
          {label(id)}
          {editable && (
            <button
              type="button"
              onClick={() => onRemove(id)}
              title={`Remove from ${name(id)}`}
              aria-label={`Remove from ${name(id)}`}
              style={{
                background: 'none',
                border: 'none',
                color: C.faint,
                cursor: 'pointer',
                padding: 0,
                fontSize: 13,
                lineHeight: 1,
              }}
            >
              ×
            </button>
          )}
        </span>
      ))}
      {editable && rest.length > 0 && (
        <Select
          value=""
          onChange={v => {
            if (v) onAdd(v)
          }}
          placeholder="+ add"
          options={rest.map(d => ({ value: d.id, label: d.name }))}
          style={{ padding: '3px 6px', fontSize: 13, minWidth: 80, width: 'auto' }}
        />
      )}
    </div>
  )
}

export default function CompanyPeople({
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
  /** true when the viewer manages this company (their own). Another company's people are only managed by that company or a Portal Admin. */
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
  const [rp, setRp] = useState({ a: '', b: '', show: false })

  // Whose company is the viewer in? Stakeholder Users of that company are "internal", others "external".
  useEffect(() => {
    supabase
      .from('users')
      .select('tenant_id')
      .eq('id', viewerId)
      .maybeSingle()
      .then(({ data }) => setViewerCompany((data as any)?.tenant_id || null))
  }, [viewerId])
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
      supabase
        .from('users')
        .select(
          'id,full_name,username,email,national_id,passport_number,nationality,phone,portal_role,department_id,manager_id,function_ids,is_active,is_protected,removed_at',
        )
        .eq('tenant_id', companyId)
        .order('full_name'),
      supabase
        .from('portal_invites')
        .select('id,full_name,username,national_id,passport_number,nationality,portal_role,department_id,accepted_at')
        .eq('company_id', companyId)
        .is('accepted_at', null)
        .order('created_at'),
      supabase.from('departments').select('id,name').eq('company_id', companyId).order('name'),
    ])
    const ppl = (u.data || []) as Person[]
    setPeople(ppl)
    const map: Record<string, string[]> = {}
    if (ppl.length) {
      const { data: ud } = await supabase
        .from('user_departments')
        .select('user_id,department_id')
        .in(
          'user_id',
          ppl.map(x => x.id),
        )
        .order('created_at')
      for (const r of (ud || []) as { user_id: string; department_id: string }[])
        (map[r.user_id] ||= []).push(r.department_id)
    }
    setUserDepts(map)
    setInvites((i.data || []) as Invite[])
    setDepts((d.data || []) as Dept[])
    const { data: fl } = await supabase.from('functions').select('id,name').eq('company_id', companyId).order('name')
    setFns((fl || []) as Fn[])
    setLoading(false)
  }, [companyId])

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

  async function createLogin(payload: Record<string, any>) {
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
    const { error } = await supabase.rpc('fn_user_department_add', { p_user: userId, p_department: deptId })
    if (error) flash(errMsg(error), false)
    else {
      flash('Department added')
      load()
    }
  }
  async function removeDepartment(userId: string, deptId: string) {
    const { error } = await supabase.rpc('fn_user_department_remove', { p_user: userId, p_department: deptId })
    if (error) flash(errMsg(error), false)
    else {
      flash('Department removed')
      load()
    }
  }

  async function setFunctions(p: Person, ids: string[]) {
    const { error } = await supabase.rpc('fn_user_set_functions', { p_user: p.id, p_functions: ids })
    if (error) flash(errMsg(error), false)
    else {
      flash('Function updated')
      load()
    }
  }

  async function setManager(userId: string, managerId: string) {
    const { error } = await supabase.rpc('fn_set_user_manager', { p_user: userId, p_manager: managerId || null })
    if (error) flash(errMsg(error), false)
    else {
      flash('Manager updated')
      load()
    }
  }

  async function makeDirector(userId: string) {
    const { error } = await (supabase as any).rpc('fn_director_make', { p_user: userId, p_on: true })
    if (error) flash(errMsg(error), false)
    else {
      flash('Logistics Director set')
      load()
    }
  }
  async function makeManager(userId: string) {
    const { error } = await supabase.rpc('fn_set_logistics_manager', { p_company: companyId, p_user: userId })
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
  async function resetPassword() {
    if (!resetting) return
    if (rp.a.length < 8) {
      flash('Use at least 8 characters', false)
      return
    }
    if (rp.a !== rp.b) {
      flash('The two passwords do not match', false)
      return
    }
    setBusy(true)
    try {
      const res = await fetch('/api/admin/logins/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: resetting.id, password: rp.a }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'Reset failed')
      flash(
        `Password reset. Give ${resetting.full_name} the temporary password; they must choose their own at next sign-in`,
      )
      setResetting(null)
      setRp({ a: '', b: '', show: false })
    } catch (e) {
      flash(errMsg(e), false)
    }
    setBusy(false)
  }

  async function toggleActive(p: Person) {
    const { error } = await supabase.from('users').update({ is_active: !p.is_active }).eq('id', p.id)
    if (error) flash(errMsg(error), false)
    else {
      flash(p.is_active ? 'User deactivated' : 'User reactivated')
      load()
    }
  }

  async function saveEdit() {
    if (!editing) return
    setBusy(true)
    const { error } = await supabase.rpc('fn_user_update', {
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
      const r = await supabase.rpc('fn_user_set_functions', { p_user: editing.id, p_functions: efFns })
      if (r.error) {
        setBusy(false)
        flash(`Details saved, but the function was not: ${errMsg(r.error)}`, false)
        load()
        return
      }
    }
    if ((ef.manager_id || '') !== (editing.manager_id || '')) {
      const r = await supabase.rpc('fn_set_user_manager', { p_user: editing.id, p_manager: ef.manager_id || null })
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
    const { error } = await supabase.rpc('fn_user_remove', { p_user: removing.id })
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
    const { error } = await supabase.rpc('fn_invite_cancel', { p_invite: i.id })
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
      <Th>
        <button
          type="button"
          onClick={() => setSort(on ? { key: k, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: 'asc' })}
          aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Panel
        title={`PEOPLE · ${people.length - removedCount}`}
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {removedCount > 0 && (
              <Btn small variant="ghost" color={C.muted} onClick={() => setShowRemoved(v => !v)}>
                {showRemoved ? 'HIDE' : 'SHOW'} REMOVED ({removedCount})
              </Btn>
            )}
            {grantable.length > 0 && (
              <Btn
                small
                onClick={() => {
                  setForm({ portal_role: grantable[0] })
                  setFormDepts({})
                  setFormFns([])
                  setAdding(true)
                }}
              >
                + ADD PERSON
              </Btn>
            )}
          </div>
        }
      >
        {loading ? (
          <Empty>LOADING…</Empty>
        ) : listed.length === 0 ? (
          <Empty>NO ACTIVE USERS YET</Empty>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <SortTh k="name" label="NAME" />
                <SortTh k="username" label="USERNAME" />
                <SortTh k="role" label="ROLE" />
                <SortTh k="departments" label="DEPARTMENTS" />
                <SortTh k="functions" label="FUNCTION" />
                <SortTh k="manager" label="MANAGER" />
                <SortTh k="status" label="STATUS" />
                <Th />
              </tr>
            </thead>
            <tbody>
              {listed.map(p => (
                <tr key={p.id}>
                  <Td style={{ color: C.text, fontWeight: 600 }}>
                    {p.full_name}
                    {p.is_protected && (
                      <span style={{ marginLeft: 6, color: C.purple, fontSize: 12 }} title="Protected account">
                        ◆
                      </span>
                    )}
                  </Td>
                  <Td style={{ fontFamily: mono, fontSize: 13 }}>{p.username || p.email}</Td>
                  <Td>
                    {p.portal_role ? <Badge color={roleColor(p.portal_role)}>{roleLabel(p.portal_role)}</Badge> : '—'}
                  </Td>
                  <Td>
                    <DeptChips
                      depts={depts}
                      label={id => deptLabel(p.id, id)}
                      value={userDepts[p.id] || []}
                      editable={!p.removed_at && (canManagePerson(p) || (isPlatform && !p.is_protected))}
                      onAdd={id => addDepartment(p.id, id)}
                      onRemove={id => removeDepartment(p.id, id)}
                    />
                  </Td>
                  <Td>
                    <DeptChips
                      depts={fns}
                      label={id => fns.find(f => f.id === id)?.name || '?'}
                      value={(p.function_ids || []).filter(id => fns.some(f => f.id === id))}
                      editable={!p.removed_at && (canManagePerson(p) || (isPlatform && !p.is_protected))}
                      onAdd={id => setFunctions(p, [...(p.function_ids || []), id])}
                      onRemove={id =>
                        setFunctions(
                          p,
                          (p.function_ids || []).filter(x => x !== id),
                        )
                      }
                    />
                  </Td>
                  <Td>
                    {!p.removed_at && (canManagePerson(p) || (isPlatform && !p.is_protected)) ? (
                      <Select
                        value={p.manager_id || ''}
                        onChange={v => setManager(p.id, v)}
                        placeholder="Top Management"
                        options={managerOptions(p.id)}
                        style={{ padding: '4px 8px', fontSize: 13, minWidth: 140 }}
                      />
                    ) : (
                      personName(p.manager_id)
                    )}
                  </Td>
                  <Td>
                    <Badge color={p.removed_at ? C.red : p.is_active ? C.green : C.faint}>
                      {p.removed_at ? 'REMOVED' : p.is_active ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                  </Td>
                  <Td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      {viewerRole === 'super_admin' &&
                        companyType === 'client' &&
                        p.portal_role !== 'logistics_director' &&
                        p.portal_role !== 'portal_admin' &&
                        !p.is_protected &&
                        p.is_active &&
                        !p.removed_at && (
                          <Btn
                            small
                            variant="ghost"
                            color="#EAB308"
                            onClick={() => makeDirector(p.id)}
                            title="Make this person a Logistics Director"
                          >
                            MAKE LD
                          </Btn>
                        )}
                      {isPlatform &&
                        companyType === 'client' &&
                        p.portal_role !== 'logistics_manager' &&
                        p.portal_role !== 'logistics_director' &&
                        !p.is_protected &&
                        p.is_active && (
                          <Btn
                            small
                            variant="ghost"
                            color={C.green}
                            onClick={() => makeManager(p.id)}
                            title="Replaces the current logistics manager and transfers everything they own"
                          >
                            MAKE LM
                          </Btn>
                        )}
                      {canEditPerson(p) && !p.removed_at && (
                        <Btn
                          small
                          variant="ghost"
                          color={C.sec}
                          onClick={() => {
                            setEf({
                              full_name: p.full_name,
                              id_type: p.passport_number && !p.national_id ? 'PASSPORT' : 'NID',
                              id_country: p.nationality || 'EG',
                              id_number: p.national_id || p.passport_number || '',
                              phone: p.phone || '',
                              username: p.username || '',
                              portal_role: p.portal_role || '',
                              manager_id: p.manager_id || '',
                            })
                            setEfDepts(Object.fromEntries((userDepts[p.id] || []).map(id => [id, []])))
                            setEfFns(p.function_ids || [])
                            setEditing(p)
                          }}
                        >
                          EDIT
                        </Btn>
                      )}
                      {canResetPassword(p) && (
                        <Btn
                          small
                          variant="ghost"
                          color={C.blue}
                          onClick={() => {
                            setRp({ a: '', b: '', show: false })
                            setResetting(p)
                          }}
                          title="Set a temporary password; they choose their own at next sign-in"
                        >
                          RESET PASSWORD
                        </Btn>
                      )}
                      {canManagePerson(p) && !p.removed_at && (
                        <Btn
                          small
                          variant="ghost"
                          color={p.is_active ? C.amber : C.green}
                          onClick={() => toggleActive(p)}
                        >
                          {p.is_active ? 'DEACTIVATE' : 'REACTIVATE'}
                        </Btn>
                      )}
                      {canManagePerson(p) && !p.removed_at && (
                        <Btn small variant="ghost" color={C.red} onClick={() => setRemoving(p)}>
                          REMOVE
                        </Btn>
                      )}
                      {isPlatform && p.removed_at && (
                        <Btn small variant="ghost" color={C.green} onClick={() => toggleActive(p)}>
                          RESTORE
                        </Btn>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <CompanyFunctions
        companyId={companyId}
        people={people.filter(p => !p.removed_at).map(p => ({ id: p.id, function_ids: p.function_ids || [] }))}
        canManage={
          isPlatform || (ownCompany && (viewerRole === 'logistics_manager' || viewerRole === 'stakeholder_admin'))
        }
        onChanged={load}
      />

      {/* Reporting lines, built from each person's Manager */}
      {!loading &&
        people.some(p => !p.removed_at) &&
        (() => {
          const inChart = people.filter(p => !p.removed_at)
          const ids = new Set(inChart.map(p => p.id))
          const kids = (id: string) =>
            inChart.filter(p => p.manager_id === id).sort((a, b) => a.full_name.localeCompare(b.full_name))
          // Top of the chain: no manager, or a manager who is no longer here
          const roots = inChart
            .filter(p => !p.manager_id || !ids.has(p.manager_id))
            .sort((a, b) => a.full_name.localeCompare(b.full_name))
          const team = (id: string): number => kids(id).reduce((n, k) => n + 1 + team(k.id), 0)
          const toggle = (id: string) =>
            setFolded(f => {
              const n = new Set(f)
              n.has(id) ? n.delete(id) : n.add(id)
              return n
            })
          const Node = ({ p, depth }: { p: Person; depth: number }) => {
            const direct = kids(p.id)
            const shut = folded.has(p.id)
            const deptNames = [(userDepts[p.id] || []).map(id => deptLabel(p.id, id)).join(', '), fnNames(p).join(', ')]
              .filter(Boolean)
              .join(' · ')
            return (
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 0',
                    marginLeft: depth * 26,
                    opacity: p.is_active ? 1 : 0.5,
                  }}
                >
                  {direct.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => toggle(p.id)}
                      aria-expanded={!shut}
                      aria-label={`${shut ? 'Show' : 'Hide'} ${p.full_name}'s team`}
                      style={{
                        width: 18,
                        height: 18,
                        border: `1px solid ${C.border}`,
                        borderRadius: 4,
                        background: C.bg,
                        color: C.sec,
                        cursor: 'pointer',
                        fontSize: 12,
                        lineHeight: 1,
                        padding: 0,
                      }}
                    >
                      {shut ? '+' : '−'}
                    </button>
                  ) : (
                    <span style={{ width: 18, textAlign: 'center', color: C.faint }}>•</span>
                  )}
                  <span style={{ fontWeight: 600, color: C.text, fontSize: 14 }}>{p.full_name}</span>
                  {p.portal_role && <Badge color={roleColor(p.portal_role)}>{roleLabel(p.portal_role)}</Badge>}
                  {deptNames && <span style={{ fontSize: 13, color: C.muted }}>{deptNames}</span>}
                  {!p.is_active && <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>INACTIVE</span>}
                  {p.manager_id && !ids.has(p.manager_id) && (
                    <span style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>
                      MANAGER REMOVED — CHOOSE A NEW ONE
                    </span>
                  )}
                  {direct.length > 0 && (
                    <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
                      {direct.length} DIRECT · {team(p.id)} IN TEAM
                    </span>
                  )}
                </div>
                {!shut && direct.length > 0 && (
                  <div style={{ marginLeft: depth * 26 + 8, borderLeft: `1px solid ${C.border}`, paddingLeft: 0 }}>
                    {direct.map(k => (
                      <Node key={k.id} p={k} depth={1} />
                    ))}
                  </div>
                )}
              </div>
            )
          }
          return (
            <Panel
              title={`HIERARCHY · ${roots.length} AT THE TOP`}
              right={
                <div style={{ display: 'flex', gap: 6 }}>
                  <Btn small variant="ghost" color={C.muted} onClick={() => setFolded(new Set())}>
                    EXPAND ALL
                  </Btn>
                  <Btn
                    small
                    variant="ghost"
                    color={C.muted}
                    onClick={() => setFolded(new Set(inChart.filter(p => kids(p.id).length).map(p => p.id)))}
                  >
                    COLLAPSE ALL
                  </Btn>
                </div>
              }
            >
              <div style={{ padding: '10px 16px 14px' }}>
                <div
                  style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginBottom: 4 }}
                >
                  TOP MANAGEMENT
                </div>
                {roots.map(r => (
                  <Node key={r.id} p={r} depth={0} />
                ))}
              </div>
            </Panel>
          )
        })()}

      {invites.length > 0 && (
        <Panel title={`AWAITING LOGIN · ${invites.length}`}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>NAME</Th>
                <Th>NATIONAL ID</Th>
                <Th>ROLE</Th>
                <Th>REQUESTED USERNAME</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {invites.map(i => (
                <tr key={i.id}>
                  <Td style={{ color: C.text, fontWeight: 600 }}>{i.full_name}</Td>
                  <Td style={{ fontFamily: mono, fontSize: 13 }}>
                    {i.national_id || i.passport_number
                      ? `${i.nationality || ''} ${i.national_id || i.passport_number}${i.passport_number && !i.national_id ? ' (passport)' : ''}`
                      : '—'}
                  </Td>
                  <Td>
                    <Badge color={roleColor(i.portal_role)}>{roleLabel(i.portal_role)}</Badge>
                  </Td>
                  <Td style={{ fontFamily: mono, fontSize: 13 }}>{i.username || '—'}</Td>
                  <Td style={{ textAlign: 'right' }}>
                    {(isPlatform ||
                      (viewerRole === 'logistics_manager' && i.portal_role !== 'logistics_manager') ||
                      (viewerRole === 'stakeholder_admin' && i.portal_role === 'stakeholder_user')) && (
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <Btn
                          small
                          onClick={() => {
                            setLoginFor(i)
                            setForm({ username: i.username || '' })
                          }}
                        >
                          CREATE LOGIN
                        </Btn>
                        {(isPlatform || ownCompany) && (
                          <Btn small variant="ghost" color={C.red} onClick={() => cancelInvite(i)}>
                            REMOVE
                          </Btn>
                        )}
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {/* Create login for a pending person */}
      <Drawer
        open={!!loginFor}
        onClose={() => setLoginFor(null)}
        kicker="CREATE LOGIN"
        title={loginFor?.full_name.toUpperCase() || ''}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setLoginFor(null)}>
              CANCEL
            </Btn>
            <Btn
              disabled={busy || !form.username || !form.password}
              onClick={() => createLogin({ invite_id: loginFor!.id, username: form.username, password: form.password })}
            >
              {busy ? 'CREATING…' : 'CREATE LOGIN'}
            </Btn>
          </>
        }
      >
        <Field label="USERNAME" required>
          <Input
            value={form.username || ''}
            onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
            placeholder="Karim.Ahmed"
          />
        </Field>
        <Field label="TEMPORARY PASSWORD" required>
          <Input
            type="password"
            autoComplete="new-password"
            value={form.password || ''}
            onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
          />
        </Field>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
          THEY SIGN IN WITH THE USERNAME AND THIS PASSWORD, THEN MUST CHOOSE THEIR OWN PASSWORD (8+ CHARACTERS) BEFORE
          CONTINUING.
        </div>
      </Drawer>

      {/* Reset a password */}
      <Drawer
        open={!!resetting}
        onClose={() => setResetting(null)}
        kicker="RESET PASSWORD"
        title={(resetting?.full_name || '').toUpperCase()}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setResetting(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy || rp.a.length < 8 || rp.a !== rp.b} onClick={resetPassword}>
              {busy ? 'RESETTING…' : 'RESET PASSWORD'}
            </Btn>
          </>
        }
      >
        <div style={{ fontSize: 14, color: C.sec, lineHeight: 1.5, marginBottom: 12 }}>
          Type a temporary password and give it to {resetting?.full_name} ({resetting?.username}). Their old password
          stops working now, and ByKonsol asks them to choose their own the next time they sign in.
        </div>
        <Field label="TEMPORARY PASSWORD" required>
          <Input
            type={rp.show ? 'text' : 'password'}
            autoComplete="new-password"
            value={rp.a}
            onChange={e => setRp(r => ({ ...r, a: e.target.value }))}
            placeholder="At least 8 characters"
          />
        </Field>
        <Field label="TYPE IT AGAIN" required>
          <Input
            type={rp.show ? 'text' : 'password'}
            autoComplete="new-password"
            value={rp.b}
            onChange={e => setRp(r => ({ ...r, b: e.target.value }))}
          />
        </Field>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: C.sec, cursor: 'pointer' }}>
          <input type="checkbox" checked={rp.show} onChange={e => setRp(r => ({ ...r, show: e.target.checked }))} />{' '}
          Show password
        </label>
        {rp.b && rp.a !== rp.b && (
          <div style={{ color: C.red, fontSize: 13, marginTop: 8 }}>The two passwords do not match.</div>
        )}
      </Drawer>

      {/* Edit a person */}
      <Drawer
        open={!!editing}
        onClose={() => setEditing(null)}
        kicker="EDIT PERSON"
        title={(editing?.full_name || '').toUpperCase()}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setEditing(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy || !ef.full_name} onClick={saveEdit}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
          </>
        }
      >
        <Field label="FULL NAME" required>
          <Input value={ef.full_name || ''} onChange={e => setEf(f => ({ ...f, full_name: e.target.value }))} />
        </Field>
        <IdFields v={ef} set={(k, val) => setEf(f => ({ ...f, [k]: val }))} />
        <Field label="PHONE">
          <Input value={ef.phone || ''} onChange={e => setEf(f => ({ ...f, phone: e.target.value }))} />
        </Field>
        <Field label="DEPARTMENTS">
          <DeptToggle depts={depts} value={efDepts} onChange={setEfDepts} />
        </Field>
        <Field label="FUNCTION">
          <ChipPick
            items={fns}
            value={efFns}
            onChange={setEfFns}
            empty="NO FUNCTIONS YET. ADD THEM IN THE FUNCTIONS CARD."
          />
        </Field>
        {editing && (isPlatform || canManagePerson(editing)) && (
          <Field label="MANAGER">
            <Select
              value={ef.manager_id || ''}
              onChange={v => setEf(f => ({ ...f, manager_id: v }))}
              placeholder="Top Management"
              options={managerOptions(editing.id)}
            />
          </Field>
        )}
        {isPlatform && editing && !editing.is_protected ? (
          <>
            <Field label="USERNAME">
              <Input
                value={ef.username || ''}
                onChange={e => setEf(f => ({ ...f, username: e.target.value }))}
                placeholder="First.Last"
              />
            </Field>
            {editing.portal_role === 'logistics_manager' ? (
              <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
                ROLE: LOGISTICS MANAGER. TO REPLACE THEM, USE MAKE LM ON ANOTHER PERSON OF THIS COMPANY.
              </div>
            ) : (
              <Field label="ROLE">
                <Select
                  value={ef.portal_role || ''}
                  onChange={v => setEf(f => ({ ...f, portal_role: v }))}
                  options={editRoles(editing).map(r => ({ value: r, label: roleLabel(r) }))}
                />
              </Field>
            )}
            <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
              A NEW USERNAME TAKES EFFECT AT THEIR NEXT SIGN-IN. THEIR PASSWORD STAYS THE SAME.
            </div>
          </>
        ) : (
          <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
            USERNAME {editing?.username ? `(${editing.username}) ` : ''}AND ROLE STAY AS THEY ARE. ASK A PORTAL ADMIN TO
            CHANGE THEM.
          </div>
        )}
      </Drawer>

      {/* Remove a person */}
      <Drawer
        open={!!removing}
        onClose={() => setRemoving(null)}
        kicker="REMOVE PERSON"
        title={(removing?.full_name || '').toUpperCase()}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setRemoving(null)}>
              KEEP
            </Btn>
            <Btn color={C.red} disabled={busy} onClick={confirmRemove}>
              {busy ? 'REMOVING…' : 'REMOVE'}
            </Btn>
          </>
        }
      >
        <div style={{ fontSize: 14, color: C.sec, lineHeight: 1.7 }}>
          {removing?.full_name} will no longer be able to sign in and will disappear from your people list. Steps
          assigned to them personally are cleared; steps assigned to their departments stay with those departments.
          <div style={{ marginTop: 10 }}>
            Their past work stays in the shipment history. A Portal Admin can restore them if needed.
          </div>
        </div>
      </Drawer>

      {/* Add a new person with a login */}
      <Drawer
        open={adding}
        onClose={() => setAdding(false)}
        kicker="ADD PERSON"
        title="NEW USER"
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setAdding(false)}>
              CANCEL
            </Btn>
            <Btn
              disabled={busy || !form.full_name || !form.username || !form.password || !form.portal_role}
              onClick={() =>
                createLogin({
                  company_id: companyId,
                  full_name: form.full_name,
                  id_type: form.id_type || 'NID',
                  id_country: form.id_country || 'EG',
                  id_number: form.id_number,
                  portal_role: form.portal_role,
                  department_ids: Object.keys(formDepts),
                  function_ids: formFns,
                  manager_id: form.manager_id || null,
                  username: form.username,
                  password: form.password,
                })
              }
            >
              {busy ? 'CREATING…' : 'CREATE'}
            </Btn>
          </>
        }
      >
        <Field label="FULL NAME" required>
          <Input value={form.full_name || ''} onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} />
        </Field>
        <IdFields
          v={{ id_type: 'NID', id_country: 'EG', ...form }}
          set={(k, val) => setForm(f => ({ ...f, [k]: val }))}
        />
        <Field label="ROLE" required>
          <Select
            value={form.portal_role || ''}
            onChange={v => setForm(f => ({ ...f, portal_role: v }))}
            options={grantable.map(r => ({ value: r, label: roleLabel(r) }))}
          />
        </Field>
        <Field label="DEPARTMENTS">
          <DeptToggle depts={depts} value={formDepts} onChange={setFormDepts} />
        </Field>
        <Field label="FUNCTION">
          <ChipPick
            items={fns}
            value={formFns}
            onChange={setFormFns}
            empty="NO FUNCTIONS YET. ADD THEM IN THE FUNCTIONS CARD."
          />
        </Field>
        <Field label="MANAGER">
          <Select
            value={form.manager_id || ''}
            onChange={v => setForm(f => ({ ...f, manager_id: v }))}
            placeholder="Top Management"
            options={managerOptions()}
          />
        </Field>
        <Field label="USERNAME" required>
          <Input
            value={form.username || ''}
            onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
            placeholder="First.Last"
          />
        </Field>
        <Field label="TEMPORARY PASSWORD" required>
          <Input
            type="password"
            autoComplete="new-password"
            value={form.password || ''}
            onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
          />
        </Field>
        {form.portal_role === 'logistics_manager' &&
          people.some(p => p.portal_role === 'logistics_manager' && p.is_active) && (
            <div style={{ fontFamily: mono, fontSize: 12, color: C.amber, lineHeight: 1.6 }}>
              THIS COMPANY ALREADY HAS A LOGISTICS MANAGER. THE NEW ONE REPLACES THEM AND TAKES OVER ALL PROCESSES,
              DEPARTMENTS AND PARTNER LINKS.
            </div>
          )}
      </Drawer>
      {node}
    </div>
  )
}
