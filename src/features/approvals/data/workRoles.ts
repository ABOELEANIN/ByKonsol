// Database calls for the tab WORK ROLES (ops.work_role_grant, ops.work_right).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_work_roles: the roles with what they open, the people of the organization, and who has which role. */
export const workRoles = (db: Db) => db.rpc('fn_work_roles')

/** public.fn_work_role_give: gives an internal user a work role from a day on. */
export const giveRole = (db: Db, p: Json) => db.rpc('fn_work_role_give', { p })

/** public.fn_customs_only_save: whether only customs people change declarations. */
export const saveCustomsOnly = (db: Db, on: boolean) => db.rpc('fn_customs_only_save', { p_on: on })

/** public.fn_work_role_end: takes a work role away; the reason stays with it. */
export const takeRole = (db: Db, id: string, why: string) => db.rpc('fn_work_role_end', { p_id: id, p_why: why })

/** public.fn_work_right_save: how far a role goes in one area of this organization. */
export const saveRight = (db: Db, role: string, area: string, level: string) =>
  db.rpc('fn_work_right_save', { p_role: role, p_area: area, p_level: level })
