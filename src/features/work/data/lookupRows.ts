import type { createClient } from '@/infra/supabase/client'
import { isAppTable, type LookupCfg } from '../lib/lookupCfg'
import { appTableRows, columnRows, mdxLookup } from './work'

type Db = ReturnType<typeof createClient>
type Find = { key?: string; q?: string; filterVal?: string | null }
/** The values of an organization's own column: only the column is named, the database knows its list and whose records it may offer */
const ownColumnRows = (db: Db, column: string, { key, q }: Find) =>
  columnRows(db, { p_column: column, p_key: key ?? null, p_q: q || null, p_limit: key ? 1 : 30 })

/** Rows of a Master Data list or of another table of the app: one by its saved value, or those that match a search */
const tableRows = (db: Db, cfg: LookupCfg, find: Find) => {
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

/** Rows a lookup offers, from wherever it takes them */
export const findRows = (db: Db, cfg: LookupCfg, find: Find) =>
  cfg.column ? ownColumnRows(db, cfg.column, find) : tableRows(db, cfg, find)
