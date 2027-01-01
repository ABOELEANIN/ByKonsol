// Database calls of the page CONTROL TOWER.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Db } from '@/infra/supabase/types'

/** public.fn_tower_home: every open amount by its own kind and currency, the counts, the ports and the last days. */
export const towerHome = (db: Db) => db.rpc('fn_tower_home')
/** public.fn_key_figures: the eighteen key figures, in EGP where an exchange rate is approved. */
export const keyFigures = (db: Db, from: string, to: string) => db.rpc('fn_key_figures', { p_from: from, p_to: to })
