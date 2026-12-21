// Step forms in the Form Builder: fields of a step (public.step_form_fields), saving them, and the app
// tables an answer can be saved to. Components call these instead of .from()/.rpc() (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** Form fields of one process step, in order. */
export const stepFormFields = (db: Db, stepId: string) =>
  db
    .from('step_form_fields')
    .select(
      'field_key,label,field_type,is_required,section_name,default_value,options,position,master_data_table,layout,save_to',
    )
    .eq('step_id', stepId)
    .order('position')

/** public.fn_save_step_form */
export const saveStepForm = (db: Db, args: RpcArgs<'fn_save_step_form'>) => db.rpc('fn_save_step_form', args)

/** public.fn_form_save_targets */
export const formSaveTargets = (db: Db) => db.rpc('fn_form_save_targets')
