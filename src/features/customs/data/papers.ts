// Files of papers: storage bucket documents, <organization>/papers/<record>/... and their rows (schema cst).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

const bucket = (db: Db) => db.storage.from('documents')
export const storeFile = (db: Db, path: string, file: File) =>
  bucket(db).upload(path, file, { contentType: file.type || undefined })
/** A link to the file that works for 5 minutes */
export const fileUrl = (db: Db, path: string) => bucket(db).createSignedUrl(path, 300)
export const deleteFile = (db: Db, path: string) => bucket(db).remove([path])
export const savePaper = (db: Db, p: Json) => db.rpc('fn_cst_paper_save', { p })
export const removePaper = (db: Db, id: number, note: string) =>
  db.rpc('fn_cst_paper_remove', { p_id: id, p_note: note })
