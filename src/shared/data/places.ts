// The place of a site: a UN/LOCODE, or a location of LOCATIONS & SITES (docs/adr/0071).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_place_search */
export const placeSearch = (db: Db, args: RpcArgs<'fn_place_search'>) => db.rpc('fn_place_search', args)

/** public.fn_place_new */
export const placeNew = (db: Db, args: RpcArgs<'fn_place_new'>) => db.rpc('fn_place_new', args)

/** public.fn_sites_without_place */
export const sitesWithoutPlace = (db: Db, args: RpcArgs<'fn_sites_without_place'>) =>
  db.rpc('fn_sites_without_place', args)

/** public.fn_site_place_save */
export const sitePlaceSave = (db: Db, args: RpcArgs<'fn_site_place_save'>) => db.rpc('fn_site_place_save', args)
