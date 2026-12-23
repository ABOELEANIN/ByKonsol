// Row changes on public.email_threads. Components call these instead of .from() (docs/adr/0006-data-access.md).
import type { Db } from '@/infra/supabase/types'

export const markThreadRead = (db: Db, id: string) => db.from('email_threads').update({ is_read: true }).eq('id', id)
export const archiveThread = (db: Db, id: string) =>
  db.from('email_threads').update({ is_archived: true }).eq('id', id).select('id')
