// Reads the process template URL pages (server components) make before they render.
// Pages call these instead of .from() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db } from '@/infra/supabase/types'

/** public.modules as embedded in a template row (the generated types miss this relation). */
export type ModuleRef = { code: string; name: string } | null
/** A template row of the Processes list and the process map. */
export type TemplateListRow = {
  id: string
  name: string
  description: string | null
  is_default: boolean
  tenant_id: string
  module_id: string
  flow_version?: number | null
  flow_dirty?: boolean | null
  modules: ModuleRef
  phases: { id: string; steps: { id: string }[] | null }[] | null
  /** Organization name, filled in by the page. */
  tenants?: { name: string } | null
}
/** One template with its module. */
export type TemplateRow = Omit<TemplateListRow, 'phases' | 'tenants' | 'flow_version' | 'flow_dirty'>

/** Every template with its module and phase/step ids, for the Processes list. */
export const templateList = (db: Db) =>
  db
    .from('templates')
    .select(
      'id, name, description, is_default, tenant_id, module_id, flow_version, flow_dirty, modules(code, name), phases(id, steps(id))',
    )
    .order('name')
    .overrideTypes<TemplateListRow[], { merge: false }>()

/** Every template for the Super Admin process map. */
export const processMapTemplates = (db: Db) =>
  db
    .from('templates')
    .select('id, name, description, is_default, module_id, modules(code, name), phases(id, steps(id))')
    .order('name')
    .overrideTypes<TemplateListRow[], { merge: false }>()

/** One template with its module. */
export const templateById = (db: Db, id: string) =>
  db
    .from('templates')
    .select('id, name, description, is_default, tenant_id, module_id, modules(code, name)')
    .eq('id', id)
    .single()
    .overrideTypes<TemplateRow, { merge: false }>()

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
