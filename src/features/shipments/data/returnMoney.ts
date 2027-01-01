// The money of a return (ops.return_note, docs/adr/0117).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_return_money: what the returned goods are worth and their notes; nothing for a person without the right. */
export const returnMoney = (db: Db, shipment: string) => db.rpc('fn_return_money', { p_shipment: shipment })

/** public.fn_return_note_save: a new note, the day it was settled, or a note removed with its reason. */
export const saveReturnNote = (db: Db, p: Json) => db.rpc('fn_return_note_save', { p })
