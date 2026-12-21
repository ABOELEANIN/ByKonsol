// Database and storage calls for importing orders from a spreadsheet.
import type { Database } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

const BUCKET = 'order-imports'

/** public.order_import_profiles: the column mapping saved for a report layout. */
export const findImportProfile = (db: Db, company: string, kind: string, signature: string) =>
  db
    .from('order_import_profiles')
    .select('id,name,mapping')
    .eq('tenant_id', company)
    .eq('kind', kind)
    .eq('signature', signature)
    .maybeSingle()

/** public.order_import_profiles: saves (or replaces) the mapping for a report layout. */
export const saveImportProfile = (
  db: Db,
  row: Omit<Database['public']['Tables']['order_import_profiles']['Insert'], 'updated_at'>,
) =>
  db
    .from('order_import_profiles')
    .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id,kind,signature' })
    .select('id')
    .single()

/** Storage bucket order-imports: upload a gzipped spreadsheet for the server converter. */
export const uploadImportFile = (db: Db, path: string, file: Blob) =>
  db.storage.from(BUCKET).upload(path, file, { contentType: 'application/gzip', upsert: true })

/** Storage bucket order-imports: download the converted CSV. */
export const downloadImportFile = (db: Db, path: string) => db.storage.from(BUCKET).download(path)

/** Storage bucket order-imports: delete files once read. */
export const removeImportFiles = (db: Db, paths: string[]) => db.storage.from(BUCKET).remove(paths)
