// Reads for the organisation screens: departments, job functions, people, open invites, department members.
// Components call these instead of .from() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db } from '@/infra/supabase/types'

const PERSON =
  'id,full_name,username,email,nationality,phone,portal_role,department_id,manager_id,function_ids,is_active,is_protected,removed_at'
const INVITE = 'id,full_name,username,national_id,passport_number,nationality,portal_role,department_id,accepted_at'

/** Departments of a company, default first, then by name. */
export const companyDepartments = (db: Db, companyId: string) =>
  db
    .from('departments')
    .select('id,name,is_default')
    .eq('organization_id', companyId)
    .order('is_default', { ascending: false })
    .order('name')

/** Department names of a company, by name. */
export const departmentNames = (db: Db, companyId: string) =>
  db.from('departments').select('id,name').eq('organization_id', companyId).order('name')

/** Every department with its company (Companies screen counts). */
export const allDepartments = (db: Db) => db.from('departments').select('id,organization_id')

/** Job functions of a company, by name. */
export const companyFunctions = (db: Db, companyId: string) =>
  db.from('functions').select('id,name').eq('organization_id', companyId).order('name')

/** Members of the given departments. */
export const departmentMembers = (db: Db, departmentIds: string[]) =>
  db.from('user_departments').select('department_id').in('department_id', departmentIds)

/** Departments of the given people. */
export const userDepartments = (db: Db, userIds: string[]) =>
  db.from('user_departments').select('user_id,department_id').in('user_id', userIds)

/** People of a company, by name. Managers also get the ID numbers (public.fn_people_ids); others get none. */
export async function companyPeople(db: Db, companyId: string) {
  const [people, ids] = await Promise.all([
    db.from('users').select(PERSON).eq('tenant_id', companyId).order('full_name'),
    db.rpc('fn_people_ids', { p_company: companyId }),
  ])
  const byId = new Map((ids.data || []).map(x => [x.id, x]))
  const data = people.data?.map(p => ({
    ...p,
    national_id: byId.get(p.id)?.national_id ?? null,
    passport_number: byId.get(p.id)?.passport_number ?? null,
  }))
  // without the numbers an edit form would show them as empty, so a failure of either is a failure
  return { data: ids.error ? null : (data ?? null), error: people.error || ids.error }
}

/** Open (not accepted) invites of a company, oldest first. */
export const openInvites = (db: Db, companyId: string) =>
  db.from('portal_invites').select(INVITE).eq('organization_id', companyId).is('accepted_at', null).order('created_at')

/** Every open invite (Companies screen counts). */
export const allOpenInvites = (db: Db) =>
  db.from('portal_invites').select('id,organization_id,full_name,portal_role').is('accepted_at', null)

/** Every user (Companies screen counts). */
export const allUsers = (db: Db) => db.from('users').select('id,tenant_id,full_name,portal_role,is_active')

/** The company a user belongs to. */
export const userCompany = (db: Db, userId: string) =>
  db.from('users').select('tenant_id').eq('id', userId).maybeSingle()
