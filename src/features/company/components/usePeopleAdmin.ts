'use client'
// The people of one organization and what can be done with them. The Organisation page and the user card in Users share it.
import { useCallback, useRef, useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { unread } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { refusal } from '@/shared/ui/refusal'
import {
  directorMake,
  inviteCancel,
  setLogisticsManager,
  setUserManager,
  userDepartmentAdd,
  userDepartmentRemove,
  userSetFunctions,
} from '../data/people'
import { companyPeople, openInvites, userDepartments } from '../data/reads'
import { setUserActive } from '../data/tables'
import {
  departmentsByPerson,
  grantableRoles,
  inviteRights,
  managerName,
  managerOptions,
  personRights,
  roleName,
  type Invite,
  type Item,
  type Person,
  type Role,
  type Viewer,
} from '../lib/people'
import { usePersonForms, type Flash } from './usePersonForms'

type PeopleRead = { companyId: string; people: Person[]; invites: Invite[]; userDepts: Record<string, string[]> }
const NOBODY: PeopleRead = { companyId: '', people: [], invites: [], userDepts: {} }

export function usePeopleAdmin({
  supabase,
  companyId,
  viewer,
  internal,
  depts,
  fns,
  flash,
  onChanged,
}: {
  supabase: Db
  companyId: string
  viewer: Viewer
  /** the people of the viewer's own organization are called internal users */
  internal: boolean
  depts: Item[]
  fns: Item[]
  flash: Flash
  onChanged?: () => void
}) {
  const [read, setRead] = useState(NOBODY)
  // the people of the organization before never stand under the name of this one
  const known = read.companyId === companyId
  const { people, invites, userDepts } = known ? read : NOBODY
  const [loading, setLoading] = useState(true) // stays true while there is no answer; `why` says the reason
  const [why, setWhy] = useState('')
  const round = useRef(0)

  const load = useCallback(async () => {
    const mine = ++round.current // a slower answer for an organization that was left must not replace this one
    setLoading(true)
    setWhy('')
    const [u, i] = await Promise.all([companyPeople(supabase, companyId), openInvites(supabase, companyId)])
    const found = (u.data || []) as Person[]
    const ids = found.map(x => x.id)
    const places = ids.length ? await userDepartments(supabase, ids).order('created_at') : { data: [], error: null }
    if (mine !== round.current) return
    const failed = unread(u, i, places)
    if (failed) return setWhy(failed)
    const userDepts = departmentsByPerson(places.data || [])
    setRead({ companyId, people: found, invites: (i.data || []) as Invite[], userDepts })
    setLoading(false)
  }, [supabase, companyId])

  const reload = () => {
    load()
    onChanged?.()
  }
  const done = (message: string) => {
    flash(message)
    reload()
  }
  /** Says what went wrong, or what was done. */
  const tell = (answer: { error: unknown; data?: unknown }, message: string) => {
    const refused = refusal(answer)
    if (refused) flash(refused, false)
    else done(message)
  }
  const forms = usePersonForms({ supabase, companyId, viewer, userDepts, flash, done, reload })

  const addDepartment = async (userId: string, deptId: string) =>
    tell(await userDepartmentAdd(supabase, { p_user: userId, p_department: deptId }), 'Department added')
  const removeDepartment = async (userId: string, deptId: string) =>
    tell(await userDepartmentRemove(supabase, { p_user: userId, p_department: deptId }), 'Department removed')
  const setFunctions = async (p: Person, ids: string[], message = 'Function updated') =>
    tell(await userSetFunctions(supabase, { p_user: p.id, p_functions: ids }), message)
  /** Give a person a function; when the function sits in a department they are not in, add them to it too. */
  async function addToFunction(p: Person, fnId: string, deptId: string | null) {
    if (deptId && !(userDepts[p.id] || []).includes(deptId)) {
      const { error } = await userDepartmentAdd(supabase, { p_user: p.id, p_department: deptId })
      if (error) return flash(errMsg(error), false)
    }
    await setFunctions(p, [...(p.function_ids || []).filter(x => x !== fnId), fnId], `${p.full_name} added`)
  }
  const setManager = async (userId: string, managerId: string) =>
    tell(await setUserManager(supabase, { p_user: userId, p_manager: managerId || null }), 'Manager updated')
  const makeDirector = async (userId: string) =>
    tell(await directorMake(supabase, { p_user: userId, p_on: true }), 'Logistics Director set')
  const makeManager = async (userId: string) =>
    tell(
      await setLogisticsManager(supabase, { p_company: companyId, p_user: userId }),
      'Logistics manager set — ownership transferred',
    )
  const toggleActive = async (p: Person) =>
    tell(
      await setUserActive(supabase, p.id, !p.is_active),
      p.removed_at ? 'User restored' : p.is_active ? 'User deactivated' : 'User reactivated',
    )
  async function cancelInvite(i: Invite) {
    if (!window.confirm(`Remove ${i.full_name}? They have no login yet.`)) return
    tell(await inviteCancel(supabase, { p_invite: i.id }), `${i.full_name} removed`)
  }

  return {
    ...forms,
    viewer,
    internal,
    depts,
    fns,
    flash,
    people,
    invites,
    userDepts,
    /** the people of this organization were read */
    known,
    loading,
    load,
    why,
    grantable: grantableRoles(viewer),
    rights: (p: Person) => personRights(viewer, p),
    inviteRights: (i: Invite) => inviteRights(viewer, i),
    roleLabel: (r: Role) => roleName(r, internal),
    managerOptions: (selfId?: string) => managerOptions(people, selfId),
    personName: (id: string | null) => managerName(people, id),
    addDepartment,
    removeDepartment,
    setFunctions,
    addToFunction,
    setManager,
    makeDirector,
    makeManager,
    toggleActive,
    cancelInvite,
  }
}
export type PeopleAdmin = ReturnType<typeof usePeopleAdmin>
