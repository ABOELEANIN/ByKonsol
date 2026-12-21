// Files attached to step forms (storage bucket "form-files", path <step>/<uuid>-<name>).
// Components call these instead of .storage (docs/adr/0006-data-access.md).
import type { Db } from '@/infra/supabase/types'

const bucket = (db: Db) => db.storage.from('form-files')

/** A link to the file that works for the given seconds. */
export const formFileUrl = (db: Db, path: string, seconds = 300) => bucket(db).createSignedUrl(path, seconds)
export const uploadFormFile = (db: Db, path: string, file: File) =>
  bucket(db).upload(path, file, { contentType: file.type || undefined })
