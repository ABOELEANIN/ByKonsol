// Database functions for a company's structure: org tree, departments, job functions, companies.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.assignment_counts */
export const assignmentCounts = (db: Db, args: RpcArgs<'assignment_counts'>) => db.rpc('assignment_counts', args)

/** public.fn_company_create */
export const companyCreate = (db: Db, args: RpcArgs<'fn_company_create'>) => db.rpc('fn_company_create', args)

/** public.fn_department_assignments */
export const departmentAssignments = (db: Db, args: RpcArgs<'fn_department_assignments'>) =>
  db.rpc('fn_department_assignments', args)

/** public.fn_force_delete */
export const forceDelete = (db: Db, args: RpcArgs<'fn_force_delete'>) => db.rpc('fn_force_delete', args)

/** public.fn_function_delete */
export const functionDelete = (db: Db, args: RpcArgs<'fn_function_delete'>) => db.rpc('fn_function_delete', args)

/** public.fn_function_save */
export const functionSave = (db: Db, args: RpcArgs<'fn_function_save'>) => db.rpc('fn_function_save', args)

/** public.fn_make_portal_company */
export const makePortalCompany = (db: Db, args: RpcArgs<'fn_make_portal_company'>) =>
  db.rpc('fn_make_portal_company', args)

/** public.fn_org_function_save */
export const orgFunctionSave = (db: Db, args: RpcArgs<'fn_org_function_save'>) => db.rpc('fn_org_function_save', args)

/** public.fn_org_reorder */
export const orgReorder = (db: Db, args: RpcArgs<'fn_org_reorder'>) => db.rpc('fn_org_reorder', args)

/** public.fn_org_restore_defaults */
export const orgRestoreDefaults = (db: Db, args: RpcArgs<'fn_org_restore_defaults'>) =>
  db.rpc('fn_org_restore_defaults', args)

/** public.fn_org_tree */
export const orgTree = (db: Db, args: RpcArgs<'fn_org_tree'>) => db.rpc('fn_org_tree', args)

/** public.fn_portal_company_candidates */
export const portalCompanyCandidates = (db: Db, args: RpcArgs<'fn_portal_company_candidates'>) =>
  db.rpc('fn_portal_company_candidates', args)

/** public.fn_upgrade_plan: who lists the organization, its open request and its connections */
export const upgradePlan = (db: Db, args: RpcArgs<'fn_upgrade_plan'>) => db.rpc('fn_upgrade_plan', args)

/** public.fn_act_as_manager_start */
export const actAsManagerStart = (db: Db, args: RpcArgs<'fn_act_as_manager_start'>) =>
  db.rpc('fn_act_as_manager_start', args)
