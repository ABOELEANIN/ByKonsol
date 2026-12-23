// Reads of the process editor. Components call these instead of .from() / .rpc()
// (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db } from '@/infra/supabase/types'

/** public.workflow_nodes: the draft (version 0) boxes of a process. */
export const draftNodes = (db: Db, templateId: string) =>
  db
    .from('workflow_nodes')
    .select('id,kind,label,step_id,config,pos_x,pos_y')
    .eq('template_id', templateId)
    .eq('version', 0)

/** public.workflow_nodes: one box. */
export const getNode = (db: Db, id: string) =>
  db.from('workflow_nodes').select('id,kind,label,step_id,config,pos_x,pos_y').eq('id', id).maybeSingle()

/** public.workflow_edges: the draft (version 0) arrows of a process. */
export const draftEdges = (db: Db, templateId: string) =>
  db
    .from('workflow_edges')
    .select('id,from_node,to_node,branch,config,created_at')
    .eq('template_id', templateId)
    .eq('version', 0)
    .order('created_at')

/** public.workflow_nodes: boxes of a published version. */
export const versionNodes = (db: Db, templateId: string, version: number) =>
  db.from('workflow_nodes').select('id,kind,label,step_id').eq('template_id', templateId).eq('version', version)

/** public.workflow_edges: arrows of a published version. */
export const versionEdges = (db: Db, templateId: string, version: number) =>
  db.from('workflow_edges').select('id,from_node,to_node,branch').eq('template_id', templateId).eq('version', version)

/** public.phases with public.steps: the phases and steps the flow builder shows. */
export const builderPhases = (db: Db, templateId: string) =>
  db
    .from('phases')
    .select(
      'id,name,position,steps(id,name,description,phase_id,sla_hours,is_optional,is_external,dependency_mode,tool_type)',
    )
    .eq('template_id', templateId)
    .order('position')

/** public.phases with public.steps: the phases and steps the STEPS tab shows. */
export const editorPhases = (db: Db, templateId: string) =>
  db
    .from('phases')
    .select(
      'id, name, description, position, steps(id, name, description, position, is_optional, is_external, is_milestone, sla_hours, sender_party, lsp_role)',
    )
    .eq('template_id', templateId)
    .order('position')

/** public.templates: the process's company, version and draft state. */
export const templateState = (db: Db, templateId: string) =>
  db
    .from('templates')
    .select('tenant_id,flow_version,flow_dirty,flow_published_at,name')
    .eq('id', templateId)
    .maybeSingle()

/** public.templates: the company's other processes. */
export const otherTemplates = (db: Db, company: string, templateId: string) =>
  db.from('templates').select('id,name').eq('tenant_id', company).neq('id', templateId).order('name')

/** public.workflow_annotations: sticky notes and folders. */
export const listAnnotations = (db: Db, templateId: string) =>
  db
    .from('workflow_annotations')
    .select('id,kind,text,color,pos_x,pos_y,width,node_ids,collapsed')
    .eq('template_id', templateId)
    .order('created_at')

/** public.step_form_fields: the form fields of the given steps. */
export const formFields = (db: Db, stepIds: string[]) =>
  db.from('step_form_fields').select('step_id,field_key,label,field_type').in('step_id', stepIds).order('position')

/** public.departments: the company's departments. */
export const departments = (db: Db, company: string) =>
  db.from('departments').select('id,name').eq('organization_id', company).order('name')

/** public.functions: the company's job functions. */
export const jobFunctions = (db: Db, company: string) =>
  db.from('functions').select('id,name').eq('organization_id', company).order('name')

/** public.step_assignments: which of the given steps have someone assigned. */
export const assignedSteps = (db: Db, stepIds: string[]) =>
  db.from('step_assignments').select('step_id').in('step_id', stepIds)

/** public.workflow_ai_recipients: who the AI agents of an organization may e-mail. */
export const aiRecipients = (db: Db, organization: string) =>
  db.from('workflow_ai_recipients').select('id,pattern').eq('tenant_id', organization).order('pattern')

/** public.workflow_knowledge: the company's AI knowledge documents (titles only). */
export const knowledgeTitles = (db: Db, company: string) =>
  db.from('workflow_knowledge').select('id,title').eq('tenant_id', company).order('title')

/** public.workflow_knowledge: the company's AI knowledge documents. */
export const knowledgeDocs = (db: Db, company: string) =>
  db.from('workflow_knowledge').select('id,title,content,updated_at').eq('tenant_id', company).order('title')

/** public.shipments: run state and reference of a test or live run. */
export const runShipment = (db: Db, shipmentId: string) =>
  db.from('shipments').select('flow_status,reference').eq('id', shipmentId).maybeSingle()

/** public.shipment_flow: where a run is in each box. */
export const runFlow = (db: Db, shipmentId: string) =>
  db
    .from('shipment_flow')
    .select('node_id,status,outcome,entered_at,done_at,attempts,last_error,data')
    .eq('shipment_id', shipmentId)

/** public.workflow_run_edges: arrows a run went along. */
export const runEdges = (db: Db, shipmentId: string) =>
  db.from('workflow_run_edges').select('edge_id,fired').eq('shipment_id', shipmentId)

/** public.workflow_events: what happened in one box of a run. */
export const nodeEvents = (db: Db, shipmentId: string, nodeId: string) =>
  db.from('workflow_events').select('kind,detail,at').eq('shipment_id', shipmentId).eq('node_id', nodeId).order('id')

/** public.system_tools: the tools a step can open. */
export const systemTools = (db: Db) => db.from('system_tools').select('code,name,status').order('sort').order('name')

/** public.workflow_snapshots: a saved point of the draft. */
export const savedPoint = (db: Db, id: string) =>
  db.from('workflow_snapshots').select('snapshot').eq('id', id).maybeSingle()

/** public.fn_doc_types_list: document types a box can ask for. */
export const docTypes = (db: Db, nodeId: string) => db.rpc('fn_doc_types_list', { p_node: nodeId })
