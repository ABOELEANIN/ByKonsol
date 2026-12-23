// Reads for STEP ASSIGNMENT. Components call these instead of .from() (docs/adr/0006-data-access.md).
// Each returns the query unchanged.
import type { Db } from '@/infra/supabase/types'

export const activeTemplates = (db: Db) =>
  db.from('templates').select('id,name,tenant_id,modules(code)').eq('is_active', true).order('name')
export const templatePhasesWithSteps = (db: Db, templateId: string) =>
  db
    .from('phases')
    .select('id,name,position,steps(id,name,position,is_external)')
    .eq('template_id', templateId)
    .order('position')
export const departmentsOf = (db: Db, companyIds: string[]) =>
  db.from('departments').select('id,name,organization_id').in('organization_id', companyIds).order('name')
export const functionsOf = (db: Db, companyIds: string[]) =>
  db.from('functions').select('id,name,organization_id').in('organization_id', companyIds).order('name')
/** Members of the departments with their job functions (to count who can do a step). */
export const departmentMembersWithFunctions = (db: Db, departmentIds: string[]) =>
  db.from('user_departments').select('department_id,users(function_ids,removed_at)').in('department_id', departmentIds)
/** Department / function assignments of the given steps. */
export const stepAssignmentsOf = (db: Db, stepIds: string[]) =>
  db
    .from('step_assignments')
    .select('id,step_id,department_id,function_id')
    .in('step_id', stepIds)
    .not('department_id', 'is', null)
