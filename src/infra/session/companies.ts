// Companies live in core.organizations. Screens read them through public.fn_companies (same columns and
// visibility as the old public.companies table: id, name, tax_id, country_code, account_type, company_type,
// is_platform, is_active ...). Pass ids when you need only a few: the function then reads only those.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/infra/supabase/database.types'
import { unread } from '@/shared/lib/answers'

type Db = SupabaseClient<Database>

/** Builder over the company list; chain .select(), .eq(), .order() ... as on a table. */
export function companyRows(db: Db, ids?: (string | null | undefined)[]) {
  const list = ids ? Array.from(new Set(ids.filter((x): x is string => !!x))) : null
  return db.rpc('fn_companies', list ? { p_ids: list } : {})
}

/** id -> company row (name, tax_id, country_code, company_type) for the given ids; `why` when some could not be read. */
export async function companyMap(db: Db, ids: (string | null | undefined)[]) {
  const map = new Map<
    string,
    { id: string; name: string; tax_id: string | null; country_code: string | null; company_type: string | null }
  >()
  const list = Array.from(new Set(ids.filter(Boolean))) as string[]
  // the data API gives 1,000 rows at most
  const parts = Array.from({ length: Math.ceil(list.length / 1000) }, (_, i) => list.slice(i * 1000, (i + 1) * 1000))
  const answers = await Promise.all(
    parts.map(ids => companyRows(db, ids).select('id,name,tax_id,country_code,company_type')),
  )
  for (const c of answers.flatMap(a => a.data || [])) if (c.id) map.set(c.id, { ...c, id: c.id, name: c.name ?? '' })
  return { names: map, why: unread(...answers) }
}
