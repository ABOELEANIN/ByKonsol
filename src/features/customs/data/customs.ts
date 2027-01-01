// Database functions for customs: declarations, invoices, HS / UN/LOCODE search, custody, ICD, origin check, modules.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { RpcName } from '@/infra/supabase/database.types'
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** A function chosen at run time (search boxes and action buttons pass its name). */
const callRpc = (db: Db, fn: RpcName | string, args: Record<string, unknown>) => db.rpc(fn as RpcName, args as never)

/** public.fn_cmp_consumption_get */
export const cmpConsumptionGet = (db: Db, args: RpcArgs<'fn_cmp_consumption_get'>) =>
  db.rpc('fn_cmp_consumption_get', args)

/** public.fn_cmp_home */
export const cmpHome = (db: Db, args: RpcArgs<'fn_cmp_home'>) => db.rpc('fn_cmp_home', args)

/** public.fn_cmp_icd_home */
export const cmpIcdHome = (db: Db, args: RpcArgs<'fn_cmp_icd_home'>) => db.rpc('fn_cmp_icd_home', args)

/** public.fn_cmp_icd_receive */
export const cmpIcdReceive = (db: Db, args: RpcArgs<'fn_cmp_icd_receive'>) => db.rpc('fn_cmp_icd_receive', args)

/** public.fn_cmp_origin_check */
export const cmpOriginCheck = (db: Db, args: RpcArgs<'fn_cmp_origin_check'>) => db.rpc('fn_cmp_origin_check', args)

/** public.fn_cmp_origin_item_check */
export const cmpOriginItemCheck = (db: Db, args: RpcArgs<'fn_cmp_origin_item_check'>) =>
  db.rpc('fn_cmp_origin_item_check', args)

/** public.fn_cmp_origin_meta */
export const cmpOriginMeta = (db: Db, args: RpcArgs<'fn_cmp_origin_meta'>) => db.rpc('fn_cmp_origin_meta', args)

/** public.fn_customs_waiting: the FIN and FOU shipments that STEP 4 gave to customs and whose goods are not all declared */
export const customsWaiting = (db: Db) => db.rpc('fn_customs_waiting')

/** public.fn_customs_start: a new declaration filled in from a shipment and its orders; nothing is saved */
export const customsStart = (db: Db, args: RpcArgs<'fn_customs_start'>) => db.rpc('fn_customs_start', args)

/** public.fn_cst_declaration_get */
export const cstDeclarationGet = (db: Db, args: RpcArgs<'fn_cst_declaration_get'>) =>
  db.rpc('fn_cst_declaration_get', args)

/** public.fn_cst_declaration_save */
export const cstDeclarationSave = (db: Db, args: RpcArgs<'fn_cst_declaration_save'>) =>
  db.rpc('fn_cst_declaration_save', args)

/** public.fn_declaration_choices: the shipment lines, refused lots and goods in custody that a declaration may take from */
export const declarationChoices = (db: Db, args: RpcArgs<'fn_declaration_choices'>) =>
  db.rpc('fn_declaration_choices', args)

/** public.fn_declaration_correction: what customs decided about a filed declaration, asked by one person, confirmed by another */
export const declarationCorrection = (db: Db, args: RpcArgs<'fn_declaration_correction'>) =>
  db.rpc('fn_declaration_correction', args)

/** public.fn_declaration_differences */
export const declarationDifferences = (db: Db) => db.rpc('fn_declaration_differences')

/** public.fn_goods_chain: order, shipment, declaration, lot and return of the same goods */
export const goodsChain = (db: Db, args: RpcArgs<'fn_goods_chain'>) => db.rpc('fn_goods_chain', args)

/** public.fn_cst_home */
export const cstHome = (db: Db) => db.rpc('fn_cst_home')

/** public.fn_export_consumption_build */
export const exportConsumptionBuild = (db: Db, args: RpcArgs<'fn_export_consumption_build'>) =>
  db.rpc('fn_export_consumption_build', args)

/** public.fn_export_consumption_reverse */
export const exportConsumptionReverse = (db: Db, args: RpcArgs<'fn_export_consumption_reverse'>) =>
  db.rpc('fn_export_consumption_reverse', args)

/** public.fn_rcv_lines: the lines of the export declarations of the organization */
export const exportProofs = (db: Db) => db.rpc('fn_rcv_lines', { p_kind: 'EDF' })

/** public.fn_hs_search */
export const hsSearch = (db: Db, args: RpcArgs<'fn_hs_search'>) => db.rpc('fn_hs_search', args)

/** public.fn_invoice_get */
export const invoiceGet = (db: Db, args: RpcArgs<'fn_invoice_get'>) => db.rpc('fn_invoice_get', args)

/** public.fn_invoice_save */
export const invoiceSave = (db: Db, args: RpcArgs<'fn_invoice_save'>) => db.rpc('fn_invoice_save', args)

/** public.fn_shipment_billing: who the orders of a shipment say sends or gets the commercial invoice */
export const shipmentBilling = (db: Db, args: RpcArgs<'fn_shipment_billing'>) => db.rpc('fn_shipment_billing', args)

/** public.fn_module_save */
export const moduleSave = (db: Db, args: RpcArgs<'fn_module_save'>) => db.rpc('fn_module_save', args)

/** public.fn_modules_get */
export const modulesGet = (db: Db, args: RpcArgs<'fn_modules_get'>) => db.rpc('fn_modules_get', args)

/** public.fn_cst_places: places for filing, loading or discharge */
export const cstPlaces = (db: Db, args: RpcArgs<'fn_cst_places'>) => db.rpc('fn_cst_places', args)

/** public.fn_cst_places_home */
export const cstPlacesHome = (db: Db) => db.rpc('fn_cst_places_home')

/** public.fn_cst_place_save */
export const cstPlaceSave = (db: Db, args: RpcArgs<'fn_cst_place_save'>) => db.rpc('fn_cst_place_save', args)

/** public.fn_cst_places_report */
export const cstPlacesReport = (db: Db, args: RpcArgs<'fn_cst_places_report'>) => db.rpc('fn_cst_places_report', args)

// Reads and changes that one route or screen needs, each under its own name.
/** The first rows of a list that match the typed text */
export const searchCustodyList = (db: Db, list: string, text: string) =>
  callRpc(db, list, { p_tenant: null, p_q: text, p_limit: 15 })

/** Saves one change; the database function decides who may */
export const changeCustody = (db: Db, fn: RpcName, args: Record<string, unknown>) =>
  callRpc(db, fn, { p_tenant: null, ...args })
