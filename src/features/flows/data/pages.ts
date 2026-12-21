// Reads the process template URL pages (server components) make before they render.
// Pages call these instead of .from() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db } from '@/infra/supabase/types'

/** Every template with its module and phase/step ids, for the Processes list. */
export const templateList = (db: Db) =>
  db
    .from('templates')
    .select(
      'id, name, description, is_default, tenant_id, module_id, flow_version, flow_dirty, modules(code, name), phases(id, steps(id))',
    )
    .order('name')

/** Every template for the Super Admin process map. */
export const processMapTemplates = (db: Db) =>
  db
    .from('templates')
    .select('id, name, description, is_default, module_id, modules(code, name), phases(id, steps(id))')
    .order('name')

/** One template with its module. */
export const templateById = (db: Db, id: string) =>
  db
    .from('templates')
    .select('id, name, description, is_default, tenant_id, module_id, modules(code, name)')
    .eq('id', id)
    .single()

/** Phases of one template with their steps, in order. */
export const templatePhases = (db: Db, templateId: string) =>
  db
    .from('phases')
    .select(
      'id, name, description, position, steps(id, name, description, position, is_optional, is_external, is_milestone, sla_hours, sender_party, lsp_role)',
    )
    .eq('template_id', templateId)
    .order('position')

/** Product modules (public.modules) by code. */
export const moduleList = (db: Db) => db.from('modules').select('id, code, name').order('code')
