// Database functions for MY PROFILE (own details, password change).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_change_my_password */
export const changeMyPassword = (db: Db, args: RpcArgs<'fn_change_my_password'>) =>
  db.rpc('fn_change_my_password', args)

/** public.fn_my_profile */
export const myProfile = (db: Db) => db.rpc('fn_my_profile')

/** public.fn_my_profile_save */
export const myProfileSave = (db: Db, args: RpcArgs<'fn_my_profile_save'>) => db.rpc('fn_my_profile_save', args)

/** public.departments of an organization, by name */
export const departmentsOf = (db: Db, organization: string) =>
  db.from('departments').select('id,name').eq('organization_id', organization).order('name')

/** public.user_departments: the departments of a person */
export const departmentsOfPerson = (db: Db, user: string) =>
  db.from('user_departments').select('department_id').eq('user_id', user)

/** public.fn_set_user_departments */
export const setPersonDepartments = (db: Db, args: RpcArgs<'fn_set_user_departments'>) =>
  db.rpc('fn_set_user_departments', args)

/** public.fn_my_time_zone: the zone the person chose, and the one of the country of the organization */
export const myTimeZone = (db: Db) => db.rpc('fn_my_time_zone')

/** public.fn_my_time_zone_set; '' takes the choice back */
export const setMyTimeZone = (db: Db, zone: string) => db.rpc('fn_my_time_zone_set', { p_zone: zone })

const HIDDEN = '_settings'
/** The nested cards of MY ACCOUNT SETTINGS that the person hid (public.ui_table_layouts, only the own row) */
export const hiddenCards = (db: Db) =>
  db.from('ui_table_layouts').select('pref').eq('table_key', HIDDEN).maybeSingle<{ pref: { hidden?: string[] } }>()

export const saveHiddenCards = (db: Db, user: string, hidden: string[]) =>
  db
    .from('ui_table_layouts')
    .upsert({ user_id: user, table_key: HIDDEN, pref: { hidden }, updated_at: new Date().toISOString() })
