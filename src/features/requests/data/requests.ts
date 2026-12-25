// Database calls for purchase requests (ops.purchase_request and its lines). Components call these instead of .rpc().
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_purchase_requests: the own ones; managers and Purchasing get all of the organization. */
export const requests = (db: Db) => db.rpc('fn_purchase_requests')

/** public.fn_purchase_request_save: adds a draft or changes the own one; gives its id. */
export const saveRequest = (db: Db, p: Json) => db.rpc('fn_purchase_request_save', { p })

/** public.fn_purchase_request_step: SUBMIT, BACK, APPROVE, REFUSE, WITHDRAW or CLOSE. */
export const requestStep = (db: Db, id: string, action: string, note = '') =>
  db.rpc('fn_purchase_request_step', { p_id: id, p_action: action, p_note: note })

/** public.fn_purchase_request_order: a purchase order out of an approved request. */
export const orderOfRequest = (db: Db, p: Json) => db.rpc('fn_purchase_request_order', { p })
