// Files in the storage bucket "email-attachments". Components call these instead of
// .storage (docs/adr/0006-data-access.md).
import type { Db } from '@/infra/supabase/types'

const mail = (db: Db) => db.storage.from('email-attachments')

export const uploadAttachment = (db: Db, path: string, file: File) =>
  mail(db).upload(path, file, { contentType: file.type || undefined })
export const removeAttachments = (db: Db, paths: string[]) => mail(db).remove(paths)
/** A 5-minute download link that saves the file under its own name. */
export const attachmentUrl = (db: Db, path: string, name: string) =>
  mail(db).createSignedUrl(path, 300, { download: name })
