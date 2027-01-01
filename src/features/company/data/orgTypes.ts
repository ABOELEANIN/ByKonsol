// Database functions for organization types (core.org_type). Components call these instead of .rpc()
// (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_org_types: the list of types, named in the given language */
export const listOrgTypes = (db: Db, args: RpcArgs<'fn_org_types'>) => db.rpc('fn_org_types', args)

/** public.fn_org_type_of: the type of the given organizations */
export const orgTypeOf = (db: Db, args: RpcArgs<'fn_org_type_of'>) => db.rpc('fn_org_type_of', args)

/** public.fn_org_type_set */
export const orgTypeSet = (db: Db, args: RpcArgs<'fn_org_type_set'>) => db.rpc('fn_org_type_set', args)

/** public.fn_org_categories: the categories of each type (md.pct), named in the given language */
export const listOrgCategories = (db: Db, args: RpcArgs<'fn_org_categories'>) => db.rpc('fn_org_categories', args)

/** public.fn_org_category_of: the categories of an external organization, and the types it can choose them from */
export const orgCategoryOf = (db: Db, args: RpcArgs<'fn_org_category_of'>) => db.rpc('fn_org_category_of', args)

/** public.fn_org_category_save */
export const orgCategorySave = (db: Db, args: RpcArgs<'fn_org_category_save'>) => db.rpc('fn_org_category_save', args)

/** public.fn_operating_regimes: the operating regimes of companies in Egypt, named in the given language */
export const listRegimes = (db: Db, args: RpcArgs<'fn_operating_regimes'>) => db.rpc('fn_operating_regimes', args)

// ---- the company profile (docs/adr/0083)
/** public.fn_company_lists: main businesses, capacities and legal structures, named in the given language */
export const companyLists = (db: Db, args: RpcArgs<'fn_company_lists'>) => db.rpc('fn_company_lists', args)

/** public.fn_company_profile_get */
export const companyProfileGet = (db: Db, args: RpcArgs<'fn_company_profile_get'>) =>
  db.rpc('fn_company_profile_get', args)

/** public.fn_company_profile_save: answers like fn_modules_get, because the profile decides how well a module fits */
export const companyProfileSave = (db: Db, args: RpcArgs<'fn_company_profile_save'>) =>
  db.rpc('fn_company_profile_save', args)

// ---- where the sites are (docs/adr/0084)
/** public.fn_site_areas: the sites of the own organization, or of a vendor or customer, with the area of each */
export const siteAreas = (db: Db, args: RpcArgs<'fn_site_areas'>) => db.rpc('fn_site_areas', args)

/** public.fn_site_area_save */
export const siteAreaSave = (db: Db, args: RpcArgs<'fn_site_area_save'>) => db.rpc('fn_site_area_save', args)
