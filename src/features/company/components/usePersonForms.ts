'use client'
// The windows for one person: create a login, add, edit, remove, and set a temporary password.
import { useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'
import { setUserManager, userRemove, userSetFunctions, userUpdate } from '../data/people'
import {
  grantableRoles,
  isPlatformRole,
  personForm,
  sameIds,
  signsInAs,
  type Invite,
  type Person,
  type Viewer,
} from '../lib/people'

export type Flash = (message: string, ok?: boolean) => void

/** Usernames, passwords and roles are changed on the server (src/app/api/admin/logins). */
async function sendLogin(method: 'POST' | 'PATCH', body: Record<string, unknown>, failed: string) {
  const res = await fetch('/api/admin/logins', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const j = (await res.json().catch(() => ({}))) as { error?: string; username?: string }
  if (!res.ok) throw new Error(j.error || failed)
  return j
}

/** Which window is open, and what is typed in it */
function usePersonWindows(viewer: Viewer, userDepts: Record<string, string[]>) {
  const [loginFor, setLoginFor] = useState<Invite | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Person | null>(null)
  const [removing, setRemoving] = useState<Person | null>(null)
  const [resetting, setResetting] = useState<Person | null>(null)
  // one window is open at a time, so they share the fields
  const [form, setForm] = useState<Record<string, string>>({})
  const [formDepts, setFormDepts] = useState<string[]>([])
  const [formFns, setFormFns] = useState<string[]>([])
  const set = (field: string, value: string) => setForm(f => ({ ...f, [field]: value }))

  const openLogin = (i: Invite) => {
    setForm({ username: i.username || '' })
    setLoginFor(i)
  }
  const openAdd = (place?: { deptId?: string | null; fnId?: string | null }) => {
    setForm({ portal_role: grantableRoles(viewer)[0] })
    setFormDepts(place?.deptId ? [place.deptId] : [])
    setFormFns(place?.fnId ? [place.fnId] : [])
    setAdding(true)
  }
  const openEdit = (p: Person) => {
    setForm(personForm(p))
    setFormDepts(userDepts[p.id] || [])
    setFormFns(p.function_ids || [])
    setEditing(p)
  }

  return {
    loginFor,
    setLoginFor,
    adding,
    setAdding,
    editing,
    setEditing,
    removing,
    setRemoving,
    resetting,
    setResetting,
    form,
    set,
    formDepts,
    setFormDepts,
    formFns,
    setFormFns,
    setForm,
    openLogin,
    openAdd,
    openEdit,
  }
}

export function usePersonForms({
  supabase,
  companyId,
  viewer,
  userDepts,
  flash,
  done,
  reload,
}: {
  supabase: Db
  companyId: string
  viewer: Viewer
  userDepts: Record<string, string[]>
  flash: Flash
  /** says what was done, and loads the lists again */
  done: (message: string) => void
  reload: () => void
}) {
  const windows = usePersonWindows(viewer, userDepts)
  const { loginFor, setLoginFor, setAdding, editing, setEditing, removing, setRemoving } = windows
  const { form, setForm, formDepts, formFns } = windows
  const [busy, setBusy] = useState(false)
  async function createLogin(payload: Record<string, unknown>) {
    setBusy(true)
    try {
      const j = await sendLogin('POST', { ...payload, username: form.username, password: form.password }, 'Failed')
      setLoginFor(null)
      setAdding(false)
      setForm({})
      done(`Login created — ${j.username} must set a new password at first sign-in`)
    } catch (e) {
      flash(errMsg(e), false)
    }
    setBusy(false)
  }
  const createInvitedLogin = () => createLogin({ invite_id: loginFor?.id })
  const addPerson = () =>
    createLogin({
      organization_id: companyId,
      full_name: form.full_name,
      id_type: form.id_type || 'NID',
      id_country: form.id_country || 'EG',
      id_number: form.id_number,
      portal_role: form.portal_role,
      department_ids: formDepts,
      function_ids: formFns,
      manager_id: form.manager_id || null,
    })

  /** What is saved after the details; the first one that fails is named. */
  async function saveRest(p: Person): Promise<string | null> {
    if (!sameIds(formFns, p.function_ids || [])) {
      const { error } = await userSetFunctions(supabase, { p_user: p.id, p_functions: formFns })
      if (error) return `Details saved, but the function was not: ${errMsg(error)}`
    }
    const manager = form.manager_id || null
    if (manager !== (p.manager_id || null)) {
      const { error } = await setUserManager(supabase, { p_user: p.id, p_manager: manager })
      if (error) return `Details saved, but the manager was not: ${errMsg(error)}`
    }
    return saveSignIn(p)
  }
  /** Only a Portal Admin changes usernames and roles. */
  async function saveSignIn(p: Person): Promise<string | null> {
    const renamed = form.username !== signsInAs(p)
    const newRole = !!form.portal_role && form.portal_role !== p.portal_role
    if (isPlatformRole(viewer.role) && (renamed || newRole)) {
      const body = { user_id: p.id, portal_role: form.portal_role, ...(renamed && { username: form.username }) }
      try {
        await sendLogin('PATCH', body, 'username/role not changed')
      } catch (e) {
        return `Details saved, but: ${errMsg(e)}`
      }
    }
    return null
  }
  async function saveEdit() {
    if (!editing) return
    setBusy(true)
    const { error } = await userUpdate(supabase, {
      p_user: editing.id,
      p_full_name: form.full_name,
      p_id_type: form.id_type || 'NID',
      p_id_country: form.id_country,
      p_id_number: form.id_number,
      p_phone: form.phone,
      p_departments: formDepts,
    })
    const problem = error ? errMsg(error) : await saveRest(editing)
    setBusy(false)
    if (problem) {
      flash(problem, false)
      if (!error) reload()
      return
    }
    setEditing(null)
    done('Saved')
  }
  async function confirmRemove() {
    if (!removing) return
    setBusy(true)
    const { error } = await userRemove(supabase, { p_user: removing.id })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    setRemoving(null)
    done(`${removing.full_name} removed — they can no longer sign in`)
  }

  return {
    ...windows,
    busy,
    createInvitedLogin,
    addPerson,
    saveEdit,
    confirmRemove,
  }
}
