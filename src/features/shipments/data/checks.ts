// Database calls for the B/L check and the shipment tools.
import type { TablesInsert } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.bl_checks: saves the B/L check (updates the existing row when there is one); no row back: it was not allowed. */
export const saveBlCheck = (db: Db, existingId: string | null | undefined, row: TablesInsert<'bl_checks'>) =>
  (existingId ? db.from('bl_checks').update(row).eq('id', existingId) : db.from('bl_checks').insert(row)).select('id')

/** public.tool_runs: saves one tool's answers for the shipment (one row per tool and shipment). */
export const saveToolRun = (db: Db, row: TablesInsert<'tool_runs'>) =>
  db.from('tool_runs').upsert(row, { onConflict: 'tool_id,shipment_id' })
