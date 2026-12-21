// Database functions for process templates: create, delete, order of phases and steps, AI key.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_reorder_phases */
export const reorderPhases = (db: Db, args: RpcArgs<'fn_reorder_phases'>) => db.rpc('fn_reorder_phases', args)

/** public.fn_reorder_steps */
export const reorderSteps = (db: Db, args: RpcArgs<'fn_reorder_steps'>) => db.rpc('fn_reorder_steps', args)

/** public.fn_set_ai_key */
export const setAiKey = (db: Db, args: RpcArgs<'fn_set_ai_key'>) => db.rpc('fn_set_ai_key', args)

/** public.fn_template_create */
export const templateCreate = (db: Db, args: RpcArgs<'fn_template_create'>) => db.rpc('fn_template_create', args)

/** public.fn_template_delete */
export const templateDelete = (db: Db, args: RpcArgs<'fn_template_delete'>) => db.rpc('fn_template_delete', args)

/** public.fn_template_step_assignments */
export const templateStepAssignments = (db: Db, args: RpcArgs<'fn_template_step_assignments'>) =>
  db.rpc('fn_template_step_assignments', args)
