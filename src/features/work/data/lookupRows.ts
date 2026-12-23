import type { createClient } from '@/infra/supabase/client'
import { isAppTable, type LookupCfg } from '../lib/lookupCfg'
import { appTableRows, mdxLookup } from './work'

type Db = ReturnType<typeof createClient>
/** Rows of a Master Data list or of another table of the app: one by its saved value, or those that match a search */
export const findRows = (db: Db, cfg: LookupCfg, find: { key?: string; q?: string; filterVal?: string | null }) => {
  const args = {
    p_code: cfg.table,
    p_key: find.key ?? null,
    p_q: find.q || null,
    p_filter_col: find.filterVal ? cfg.filter!.col : null,
    p_filter_val: find.filterVal || null,
    p_limit: find.key ? 1 : 30,
  }
  return isAppTable(cfg.table)
    ? appTableRows(db, { ...args, p_value: cfg.value, p_show: cfg.show })
    : mdxLookup(db, { ...args, ...(cfg.once ? { p_once: cfg.value } : {}) })
}
