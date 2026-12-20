'use client'
/**
 * People management shared by the Organisation page: the same actions, rules and forms as the user card in Users
 * (add person, edit, make Logistics Manager, reset password, deactivate, remove, restore, create login for invites).
 */
import { useCallback, useState, type ReactNode } from 'react'
import { Badge, Btn, C, Drawer, Field, Input, Select, errMsg, mono } from '@/components/ui/kit'

export type Role =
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

export interface Person {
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
type Item = { id: string; name: string }
type DeptSel = Record<string, string[]>

export function IdFields({ v, set }: { v: Record<string, string>; set: (k: string, val: string) => void }) {
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '130px 90px 1fr', gap: 10 }}>
        <Field label="ID TYPE">
          <Select
            value={v.id_type || 'NID'}
            onChange={x => set('id_type', x)}
            options={[
              { value: 'NID', label: 'National ID' },
              { value: 'PASSPORT', label: 'Passport' },
            ]}
          />
        </Field>
        <Field label="ISSUED IN">
          <Input
            maxLength={2}
            value={v.id_country || ''}
            onChange={e => set('id_country', e.target.value.toUpperCase())}
            placeholder="EG"
          />
        </Field>
        <Field label="NUMBER">
          <Input
            value={v.id_number || ''}
            onChange={e => set('id_number', e.target.value)}
            placeholder={v.id_type === 'PASSPORT' ? 'A12345678' : '14 digits'}
          />
        </Field>
      </div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em', marginTop: -6 }}>
        ONE PERSON PER COUNTRY + ID NUMBER ACROSS THE WHOLE PORTAL
      </div>
    </>
  )
}

function ChipPick({
  items,
  value,
  onChange,
  empty,
}: {
  items: Item[]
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

/** Removable chips with an add menu (departments or functions of a person). */
export function Chips({
  items,
  value,
  editable,
  onAdd,
  onRemove,
}: {
  items: Item[]
  value: string[]
  editable: boolean
  onAdd: (id: string) => void
  onRemove: (id: string) => void
}) {
  const name = (id: string) => items.find(d => d.id === id)?.name || '?'
  const rest = items.filter(d => !value.includes(d.id))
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
          {name(id)}
          {editable && (
            <button
              type="button"
              onClick={() => onRemove(id)}
              title={`Remove ${name(id)}`}
              aria-label={`Remove ${name(id)}`}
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

export function usePeopleAdmin({
  supabase,
  companyId,
  companyType,
  viewerRole,
  viewerId,
  ownCompany,
  depts,
  fns,
  flash,
  onChanged,
}: {
  supabase: any
  companyId: string
  companyType: 'client' | 'stakeholder'
  viewerRole: Role | null
  viewerId: string
  ownCompany: boolean
  depts: Item[]
  fns: Item[]
  flash: (m: string, ok?: boolean) => void
  onChanged: () => void
}) {
  const [people, setPeople] = useState<Person[]>([])
  const [invites, setInvites] = useState<Invite[]>([])
  const [userDepts, setUserDepts] = useState<Record<string, string[]>>({})
  const [loading, setLoading] = useState(true)
  const [loginFor, setLoginFor] = useState<Invite | null>(null)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<Record<string, string>>({})
  const [formDepts, setFormDepts] = useState<DeptSel>({})
  const [formFns, setFormFns] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<Person | null>(null)
  const [ef, setEf] = useState<Record<string, string>>({})
  const [efDepts, setEfDepts] = useState<DeptSel>({})
  const [efFns, setEfFns] = useState<string[]>([])
  const [removing, setRemoving] = useState<Person | null>(null)
  const [resetting, setResetting] = useState<Person | null>(null)
  const [rp, setRp] = useState({ a: '', b: '', show: false })

  const internal = ownCompany
  const roleLabel = (r: Role) =>
    r === 'stakeholder_user' ? (internal ? 'INTERNAL USER' : 'EXTERNAL USER') : ROLE_LABEL[r]
  const roleColor = (r: Role) => (r === 'stakeholder_user' && !internal ? '#2DD4BF' : ROLE_COLOR[r])
  const roleBadge = (r: Role | null) => (r ? <Badge color={roleColor(r)}>{roleLabel(r)}</Badge> : null)
  const isPlatform = viewerRole === 'super_admin' || viewerRole === 'portal_admin'

  const load = useCallback(async () => {
    setLoading(true)
    const [u, i] = await Promise.all([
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
    ])
    const ppl = (u.data || []) as Person[]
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
    setPeople(ppl)
    setUserDepts(map)
    setInvites((i.data || []) as Invite[])
    setLoading(false)
  }, [supabase, companyId])

  const done = (msg: string) => {
    flash(msg)
    load()
    onChanged()
  }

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
      setLoginFor(null)
      setAdding(false)
      setForm({})
      done(`Login created — ${j.username} must set a new password at first sign-in`)
    } catch (e) {
      flash(errMsg(e), false)
    }
    setBusy(false)
  }
  async function addDepartment(userId: string, deptId: string, quiet = false) {
    const { error } = await supabase.rpc('fn_user_department_add', { p_user: userId, p_department: deptId })
    if (error) {
      flash(errMsg(error), false)
      return false
    }
    if (!quiet) done('Department added')
    return true
  }
  async function removeDepartment(userId: string, deptId: string) {
    const { error } = await supabase.rpc('fn_user_department_remove', { p_user: userId, p_department: deptId })
    if (error) flash(errMsg(error), false)
    else done('Department removed')
  }
  async function setFunctions(p: Person, ids: string[], msg = 'Function updated') {
    const { error } = await supabase.rpc('fn_user_set_functions', { p_user: p.id, p_functions: ids })
    if (error) flash(errMsg(error), false)
    else done(msg)
  }
  /** Give a person a function; when the function sits in a department they are not in, add them to it too. */
  async function addToFunction(p: Person, fnId: string, deptId: string | null) {
    if (deptId && !(userDepts[p.id] || []).includes(deptId)) {
      if (!(await addDepartment(p.id, deptId, true))) return
    }
    await setFunctions(p, [...(p.function_ids || []).filter(x => x !== fnId), fnId], `${p.full_name} added`)
  }
  async function setManager(userId: string, managerId: string) {
    const { error } = await supabase.rpc('fn_set_user_manager', { p_user: userId, p_manager: managerId || null })
    if (error) flash(errMsg(error), false)
    else done('Manager updated')
  }
  async function makeManager(userId: string) {
    const { error } = await supabase.rpc('fn_set_logistics_manager', { p_company: companyId, p_user: userId })
    if (error) flash(errMsg(error), false)
    else done('Logistics manager set — ownership transferred')
  }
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
    else done(p.removed_at ? 'User restored' : p.is_active ? 'User deactivated' : 'User reactivated')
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
        onChanged()
        return
      }
    }
    if ((ef.manager_id || '') !== (editing.manager_id || '')) {
      const r = await supabase.rpc('fn_set_user_manager', { p_user: editing.id, p_manager: ef.manager_id || null })
      if (r.error) {
        setBusy(false)
        flash(`Details saved, but the manager was not: ${errMsg(r.error)}`, false)
        load()
        onChanged()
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
        onChanged()
        return
      }
    }
    setBusy(false)
    setEditing(null)
    done('Saved')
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
    const n = removing.full_name
    setRemoving(null)
    done(`${n} removed — they can no longer sign in`)
  }
  async function cancelInvite(i: Invite) {
    if (!window.confirm(`Remove ${i.full_name}? They have no login yet.`)) return
    const { error } = await supabase.rpc('fn_invite_cancel', { p_invite: i.id })
    if (error) flash(errMsg(error), false)
    else done(`${i.full_name} removed`)
  }

  const canManagePerson = (p: Person) =>
    !p.is_protected &&
    p.id !== viewerId &&
    (isPlatform ||
      (ownCompany &&
        (p.portal_role === 'stakeholder_user' ||
          (viewerRole === 'logistics_manager' && p.portal_role === 'stakeholder_admin'))))
  const canEditPerson = (p: Person) => canManagePerson(p) || (p.id === viewerId && !p.is_protected)
  const canChange = (p: Person) => !p.removed_at && (canManagePerson(p) || (isPlatform && !p.is_protected))
  const editRoles = (p: Person): Role[] => {
    const base: Role[] = companyType === 'client' ? ['stakeholder_user'] : ['stakeholder_admin', 'stakeholder_user']
    if (companyType === 'client' && (viewerRole === 'super_admin' || p.portal_role === 'portal_admin'))
      base.push('portal_admin')
    if (companyType === 'client' && viewerRole === 'super_admin') base.push('logistics_director')
    if (p.portal_role && !base.includes(p.portal_role)) base.unshift(p.portal_role)
    return base
  }
  const managerOptions = (selfId?: string) =>
    people.filter(x => x.id !== selfId && x.is_active && !x.removed_at).map(x => ({ value: x.id, label: x.full_name }))
  const personName = (id: string | null) => {
    if (!id) return 'Top Management'
    const m = people.find(x => x.id === id)
    return m ? `${m.full_name}${m.removed_at ? ' (removed)' : ''}` : 'Top Management'
  }

  const openEdit = (p: Person) => {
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
  }
  const openAdd = (pre?: { deptId?: string | null; fnId?: string | null }) => {
    setForm({ portal_role: grantable[0] })
    setFormDepts(pre?.deptId ? { [pre.deptId]: [] } : {})
    setFormFns(pre?.fnId ? [pre.fnId] : [])
    setAdding(true)
  }

  /** The same buttons as the user card in Users. */
  const actions = (p: Person): ReactNode => (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {isPlatform &&
        companyType === 'client' &&
        p.portal_role !== 'logistics_manager' &&
        !p.is_protected &&
        p.is_active &&
        !p.removed_at && (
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
        <Btn small variant="ghost" color={C.sec} onClick={() => openEdit(p)}>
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
        <Btn small variant="ghost" color={p.is_active ? C.amber : C.green} onClick={() => toggleActive(p)}>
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
  )

  const canInvite = (i: Invite) =>
    isPlatform ||
    (viewerRole === 'logistics_manager' && i.portal_role !== 'logistics_manager') ||
    (viewerRole === 'stakeholder_admin' && i.portal_role === 'stakeholder_user')
  const inviteActions = (i: Invite): ReactNode =>
    canInvite(i) ? (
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
    ) : null

  const drawers = (
    <>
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
          <ChipPick
            items={depts}
            value={Object.keys(efDepts)}
            onChange={ids => setEfDepts(Object.fromEntries(ids.map(i => [i, []])))}
            empty="THIS COMPANY HAS NO DEPARTMENTS YET"
          />
        </Field>
        <Field label="FUNCTION">
          <ChipPick items={fns} value={efFns} onChange={setEfFns} empty="NO FUNCTIONS YET" />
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
          {removing?.full_name} will no longer be able to sign in and will disappear from the organisation. Steps
          assigned to them personally are cleared; steps assigned to their departments stay with those departments.
          <div style={{ marginTop: 10 }}>
            Their past work stays in the shipment history. A Portal Admin can restore them if needed.
          </div>
        </div>
      </Drawer>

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
          <ChipPick
            items={depts}
            value={Object.keys(formDepts)}
            onChange={ids => setFormDepts(Object.fromEntries(ids.map(i => [i, []])))}
            empty="THIS COMPANY HAS NO DEPARTMENTS YET"
          />
        </Field>
        <Field label="FUNCTION">
          <ChipPick items={fns} value={formFns} onChange={setFormFns} empty="NO FUNCTIONS YET" />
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
    </>
  )

  return {
    people,
    invites,
    userDepts,
    loading,
    load,
    grantable,
    roleBadge,
    roleLabel,
    actions,
    inviteActions,
    drawers,
    canChange,
    managerOptions,
    personName,
    addDepartment,
    removeDepartment,
    setFunctions,
    addToFunction,
    setManager,
    openAdd,
  }
}
