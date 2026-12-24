// Row changes (insert / update by id / delete by id) on the process tables. Components call these instead of
// .from() (docs/adr/0006-data-access.md). An insert returns the query unchanged, so a caller may add .select().single(); a change
// of a row that is gone, or not this person's, is an error (changed).
// Boxes and notes are dragged and folded quickly: their changes are sent in order.
import type { TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'
import { changed } from '@/shared/lib/changed'
import { inOrder } from '@/shared/lib/inOrder'

// public.workflow_annotations
export const insertAnnotation = (db: Db, row: TablesInsert<'workflow_annotations'>) =>
  db.from('workflow_annotations').insert(row)
export const updateAnnotation = (db: Db, id: string, patch: TablesUpdate<'workflow_annotations'>) =>
  inOrder(id, () => changed(db.from('workflow_annotations').update(patch).eq('id', id).select('id')))
export const deleteAnnotation = (db: Db, id: string) =>
  changed(db.from('workflow_annotations').delete().eq('id', id).select('id'))

// public.workflow_edges
export const insertEdge = (db: Db, row: TablesInsert<'workflow_edges'>) => db.from('workflow_edges').insert(row)
export const updateEdge = (db: Db, id: string, patch: TablesUpdate<'workflow_edges'>) =>
  changed(db.from('workflow_edges').update(patch).eq('id', id).select('id'))
export const deleteEdge = (db: Db, id: string) => changed(db.from('workflow_edges').delete().eq('id', id).select('id'))

// public.workflow_nodes
export const updateNode = (db: Db, id: string, patch: TablesUpdate<'workflow_nodes'>) =>
  inOrder(id, () => changed(db.from('workflow_nodes').update(patch).eq('id', id).select('id')))

// public.workflow_knowledge
export const insertKnowledge = (db: Db, row: TablesInsert<'workflow_knowledge'>) =>
  db.from('workflow_knowledge').insert(row)
export const updateKnowledge = (db: Db, id: string, patch: TablesUpdate<'workflow_knowledge'>) =>
  changed(db.from('workflow_knowledge').update(patch).eq('id', id).select('id'))
export const deleteKnowledge = (db: Db, id: string) =>
  changed(db.from('workflow_knowledge').delete().eq('id', id).select('id'))

// public.steps
export const insertStep = (db: Db, row: TablesInsert<'steps'>) => db.from('steps').insert(row)
export const updateStep = (db: Db, id: string, patch: TablesUpdate<'steps'>) =>
  changed(db.from('steps').update(patch).eq('id', id).select('id'))
export const deleteStep = (db: Db, id: string) => changed(db.from('steps').delete().eq('id', id).select('id'))

// public.phases
export const insertPhase = (db: Db, row: TablesInsert<'phases'>) => db.from('phases').insert(row)
export const updatePhase = (db: Db, id: string, patch: TablesUpdate<'phases'>) =>
  changed(db.from('phases').update(patch).eq('id', id).select('id'))
export const deletePhase = (db: Db, id: string) => changed(db.from('phases').delete().eq('id', id).select('id'))

// public.templates
export const updateTemplate = (db: Db, id: string, patch: TablesUpdate<'templates'>) =>
  changed(db.from('templates').update(patch).eq('id', id).select('id'))

// public.workflow_ai_recipients
export const insertAiRecipient = (db: Db, row: TablesInsert<'workflow_ai_recipients'>) =>
  db.from('workflow_ai_recipients').insert(row)
export const deleteAiRecipient = (db: Db, id: string) =>
  changed(db.from('workflow_ai_recipients').delete().eq('id', id).select('id'))
