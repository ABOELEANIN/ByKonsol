// Companies live in core.organizations. Screens read them through public.fn_companies (same columns and
// visibility as the old public.companies table: id, name, tax_id, country_code, account_type, company_type,
// is_platform, is_active ...). Pass ids when you need only a few: the function then reads only those.

type Db = { rpc: (fn: string, args?: Record<string, unknown>) => any }

/** Builder over the company list; chain .select(), .eq(), .order() ... as on a table. */
export function companyRows(db: Db, ids?: (string | null | undefined)[]) {
  const list = ids ? Array.from(new Set(ids.filter(Boolean))) : null
  return db.rpc('fn_companies', list ? { p_ids: list } : {})
}

/** id -> company row (name, tax_id, country_code, company_type) for the given ids. */
export async function companyMap(db: Db, ids: (string | null | undefined)[]) {
  const map = new Map<
    string,
    { id: string; name: string; tax_id: string | null; country_code: string | null; company_type: string | null }
  >()
  const list = Array.from(new Set(ids.filter(Boolean))) as string[]
  if (!list.length) return map
  const { data } = await companyRows(db, list).select('id,name,tax_id,country_code,company_type')
  for (const c of (data || []) as any[]) map.set(c.id, c)
  return map
}
