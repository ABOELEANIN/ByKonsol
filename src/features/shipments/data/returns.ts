// Database calls for returns on the mainland (ops.shipment_return).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_return_choices: the shipments whose goods can come back; with one shipment also its lines. */
export const returnChoices = (db: Db, words: string, first?: string) =>
  db.rpc('fn_return_choices', { p_q: words || undefined, p_first: first })

/** public.fn_return_start: creates and starts the shipping request that brings goods back. Gives its id. */
export const startReturn = (db: Db, p: RpcArgs<'fn_return_start'>['p']) => db.rpc('fn_return_start', { p })
