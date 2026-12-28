// Database functions for the Logistics Director screens: my companies, LM/LD admin, director home.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_act_as_current */
export const actAsCurrent = (db: Db) => db.rpc('fn_act_as_current')

/** public.fn_act_as_internal_stop */
export const actAsInternalStop = (db: Db) => db.rpc('fn_act_as_internal_stop')

/** public.fn_act_as_manager_start */
export const actAsManagerStart = (db: Db, args: RpcArgs<'fn_act_as_manager_start'>) =>
  db.rpc('fn_act_as_manager_start', args)

/** public.fn_act_as_manager_stop */
export const actAsManagerStop = (db: Db) => db.rpc('fn_act_as_manager_stop')

/** public.fn_director_delegate */
export const directorDelegate = (db: Db, args: RpcArgs<'fn_director_delegate'>) => db.rpc('fn_director_delegate', args)

/** public.fn_director_item_add */
export const directorItemAdd = (db: Db, args: RpcArgs<'fn_director_item_add'>) => db.rpc('fn_director_item_add', args)

/** public.fn_director_list */
export const directorList = (db: Db, args: RpcArgs<'fn_director_list'>) => db.rpc('fn_director_list', args)

/** public.fn_director_location_add */
export const directorLocationAdd = (db: Db, args: RpcArgs<'fn_director_location_add'>) =>
  db.rpc('fn_director_location_add', args)

/** public.fn_director_locations */
export const directorLocations = (db: Db, args: RpcArgs<'fn_director_locations'>) =>
  db.rpc('fn_director_locations', args)

/** public.fn_director_make */
export const directorMake = (db: Db, args: RpcArgs<'fn_director_make'>) => db.rpc('fn_director_make', args)

/** public.fn_director_overview */
export const directorOverview = (db: Db) => db.rpc('fn_director_overview')

/** public.fn_director_partner_add */
export const directorPartnerAdd = (db: Db, args: RpcArgs<'fn_director_partner_add'>) =>
  db.rpc('fn_director_partner_add', args)

/** public.fn_director_people */
export const directorPeople = (db: Db, args: RpcArgs<'fn_director_people'>) => db.rpc('fn_director_people', args)

/** public.fn_director_set_companies */
export const directorSetCompanies = (db: Db, args: RpcArgs<'fn_director_set_companies'>) =>
  db.rpc('fn_director_set_companies', args)

/** public.fn_director_take_lm */
export const directorTakeLm = (db: Db, args: RpcArgs<'fn_director_take_lm'>) => db.rpc('fn_director_take_lm', args)

/** public.fn_items_page_by */
export const itemsPage = (db: Db, args: RpcArgs<'fn_items_page_by'>) => db.rpc('fn_items_page_by', args)

/** public.fn_lmld_overview */
export const lmldOverview = (db: Db) => db.rpc('fn_lmld_overview')

/** public.fn_partner_list_v2 */
export const partnerListV2 = (db: Db, args: RpcArgs<'fn_partner_list_v2'>) => db.rpc('fn_partner_list_v2', args)

/** public.fn_set_logistics_manager */
export const setLogisticsManager = (db: Db, args: RpcArgs<'fn_set_logistics_manager'>) =>
  db.rpc('fn_set_logistics_manager', args)
