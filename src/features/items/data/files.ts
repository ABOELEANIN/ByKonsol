// Item files in the storage bucket "documents" (path <tenant>/items/<code>/...). Components call these
// instead of .storage (docs/adr/0006-data-access.md).
import type { Db } from '@/infra/supabase/types'

const bucket = (db: Db) => db.storage.from('documents')

export const uploadItemFile = (db: Db, path: string, file: File) =>
  bucket(db).upload(path, file, { contentType: file.type || undefined })
/** A link to the file that works for 5 minutes. */
export const itemFileUrl = (db: Db, path: string) => bucket(db).createSignedUrl(path, 300)
export const removeItemFile = (db: Db, path: string) => bucket(db).remove([path])
