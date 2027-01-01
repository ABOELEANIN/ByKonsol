import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_regime_home: the customs files of one regime with their declarations, goods, earlier declaration and proofs */
export const regimeHome = (db: Db, p_code: string) => db.rpc('fn_regime_home', { p_code })
/** One proof that goods are the same (cst.same_goods), or with `undo` one taken back */
export const saveProof = (db: Db, p: Json) => db.rpc('fn_same_goods_save', { p })
