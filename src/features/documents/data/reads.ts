// Reads for documents. Code calls these instead of .from() (docs/adr/0006-data-access.md).
import type { Db } from '@/infra/supabase/types'

/** Name, user name and e-mail of a user (for "Printed by"). */
export const userNames = (db: Db, userId: string) =>
  db.from('users').select('full_name, username, email').eq('id', userId).maybeSingle()
