// Database functions for partners: create request, update, look up by identifier.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_company_update */
export const companyUpdate = (db: Db, args: RpcArgs<'fn_company_update'>) => db.rpc('fn_company_update', args)

/** public.fn_org_lookup_by_identifier */
export const orgLookupByIdentifier = (db: Db, args: RpcArgs<'fn_org_lookup_by_identifier'>) =>
  db.rpc('fn_org_lookup_by_identifier', args)

/** public.fn_pv2_counts */
export const pv2Counts = (db: Db, args: RpcArgs<'fn_pv2_counts'>) => db.rpc('fn_pv2_counts', args)

/** public.fn_pv2_decide */
export const pv2Decide = (db: Db, args: RpcArgs<'fn_pv2_decide'>) => db.rpc('fn_pv2_decide', args)

/** public.fn_pv2_detail */
export const pv2Detail = (db: Db, args: RpcArgs<'fn_pv2_detail'>) => db.rpc('fn_pv2_detail', args)

/** public.fn_pv2_list */
export const pv2List = (db: Db, args: RpcArgs<'fn_pv2_list'>) => db.rpc('fn_pv2_list', args)

/** public.fn_pv2_request_connection */
export const pv2RequestConnection = (db: Db, args: RpcArgs<'fn_pv2_request_connection'>) =>
  db.rpc('fn_pv2_request_connection', args)

/** public.fn_pv2_save_partner */
export const pv2SavePartner = (db: Db, args: RpcArgs<'fn_pv2_save_partner'>) => db.rpc('fn_pv2_save_partner', args)

/** public.fn_pv2_save_site */
export const pv2SaveSite = (db: Db, args: RpcArgs<'fn_pv2_save_site'>) => db.rpc('fn_pv2_save_site', args)

/** public.fn_pv2_delete_site */
export const pv2DeleteSite = (db: Db, args: RpcArgs<'fn_pv2_delete_site'>) => db.rpc('fn_pv2_delete_site', args)

/** public.fn_pv2_end_role */
export const pv2EndRole = (db: Db, args: RpcArgs<'fn_pv2_end_role'>) => db.rpc('fn_pv2_end_role', args)

/** public.fn_request_stakeholder */
export const requestStakeholder = (db: Db, args: RpcArgs<'fn_request_stakeholder'>) =>
  db.rpc('fn_request_stakeholder', args)

/** public.fn_external_organizations_import: external organizations from a file; the answer has one line for each */
export const externalOrganizationsImport = (db: Db, args: RpcArgs<'fn_external_organizations_import'>) =>
  db.rpc('fn_external_organizations_import', args)

/** public.fn_party_routes: the usual routes of a vendor or customer, and the facilities to choose from */
export const partyRoutes = (db: Db, args: RpcArgs<'fn_party_routes'>) => db.rpc('fn_party_routes', args)

/** public.fn_party_foreign_save: a vendor or customer is either foreign or local (docs/adr/0052) */
export const savePartyForeign = (db: Db, args: RpcArgs<'fn_party_foreign_save'>) =>
  db.rpc('fn_party_foreign_save', args)

/** public.fn_party_area: mainland, free zone or economic zone, for an organization of the same country (docs/adr/0069) */
export const partyArea = (db: Db, args: RpcArgs<'fn_party_area'>) => db.rpc('fn_party_area', args)

/** public.fn_party_area_save */
export const savePartyArea = (db: Db, args: RpcArgs<'fn_party_area_save'>) => db.rpc('fn_party_area_save', args)

/** public.fn_party_route_save */
export const savePartyRoute = (db: Db, args: RpcArgs<'fn_party_route_save'>) => db.rpc('fn_party_route_save', args)

/** public.fn_party_route_delete */
export const deletePartyRoute = (db: Db, args: RpcArgs<'fn_party_route_delete'>) =>
  db.rpc('fn_party_route_delete', args)

/** public.fn_provider_modes: the modes of transport a service provider works with */
export const providerModes = (db: Db, args: RpcArgs<'fn_provider_modes'>) => db.rpc('fn_provider_modes', args)

/** public.fn_provider_modes_save */
export const saveProviderModes = (db: Db, args: RpcArgs<'fn_provider_modes_save'>) =>
  db.rpc('fn_provider_modes_save', args)

/** public.fn_carrier_modes_save: the modes it is approved for as a carrier (2PL) */
export const saveCarrierModes = (db: Db, args: RpcArgs<'fn_carrier_modes_save'>) =>
  db.rpc('fn_carrier_modes_save', args)

/** public.fn_party_filing_places: where the declarations of this vendor or customer can be filed */
export const partyFilingPlaces = (db: Db, args: RpcArgs<'fn_party_filing_places'>) =>
  db.rpc('fn_party_filing_places', args)
