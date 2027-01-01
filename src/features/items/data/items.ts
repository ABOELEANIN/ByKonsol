// Database functions for items: list, search, setup tabs (prices, stock, variants, routings, tax, files), recipes (BOM).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { RpcName } from '@/infra/supabase/database.types'
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** A function chosen at run time (search boxes and action buttons pass its name). */
const callRpc = (db: Db, fn: RpcName | string, args: Record<string, unknown>) => db.rpc(fn as RpcName, args as never)

/** public.fn_bom_explode */
export const bomExplode = (db: Db, args: RpcArgs<'fn_bom_explode'>) => db.rpc('fn_bom_explode', args)

/** public.fn_bom_item_search */
export const bomItemSearch = (db: Db, args: RpcArgs<'fn_bom_item_search'>) => db.rpc('fn_bom_item_search', args)

/** public.fn_bom_meta */
export const bomMeta = (db: Db, args: RpcArgs<'fn_bom_meta'>) => db.rpc('fn_bom_meta', args)

/** public.fn_hs_search */
export const hsSearch = (db: Db, args: RpcArgs<'fn_hs_search'>) => db.rpc('fn_hs_search', args)

/** public.fn_item_meta */
export const itemMeta = (db: Db, args: RpcArgs<'fn_item_meta'>) => db.rpc('fn_item_meta', args)

/** public.fn_item_save */
export const itemSave = (db: Db, args: RpcArgs<'fn_item_save'>) => db.rpc('fn_item_save', args)

/** public.fn_item_customs: the customs profile of an item, those before it, and the HS codes customs accepted for it. */
export const itemCustoms = (db: Db, item: string) => db.rpc('fn_item_customs', { p_item: item })
/** public.fn_item_customs_save: a manager approves a new profile; the one before it stays to read. */
export const itemCustomsSave = (db: Db, p: RpcArgs<'fn_item_customs_save'>['p']) =>
  db.rpc('fn_item_customs_save', { p })

/** public.fn_item_type_remove */
export const itemTypeRemove = (db: Db, args: RpcArgs<'fn_item_type_remove'>) => db.rpc('fn_item_type_remove', args)

/** public.fn_item_type_save */
export const itemTypeSave = (db: Db, args: RpcArgs<'fn_item_type_save'>) => db.rpc('fn_item_type_save', args)

/** public.fn_items_page_by */
export const itemsPage = (db: Db, args: RpcArgs<'fn_items_page_by'>) => db.rpc('fn_items_page_by', args)

/** public.fn_itemx_category_remove */
export const itemxCategoryRemove = (db: Db, args: RpcArgs<'fn_itemx_category_remove'>) =>
  db.rpc('fn_itemx_category_remove', args)

/** public.fn_itemx_category_save */
export const itemxCategorySave = (db: Db, args: RpcArgs<'fn_itemx_category_save'>) =>
  db.rpc('fn_itemx_category_save', args)

/** public.fn_itemx_file_add */
export const itemxFileAdd = (db: Db, args: RpcArgs<'fn_itemx_file_add'>) => db.rpc('fn_itemx_file_add', args)

/** public.fn_itemx_file_remove */
export const itemxFileRemove = (db: Db, args: RpcArgs<'fn_itemx_file_remove'>) => db.rpc('fn_itemx_file_remove', args)

/** public.fn_itemx_get */
export const itemxGet = (db: Db, args: RpcArgs<'fn_itemx_get'>) => db.rpc('fn_itemx_get', args)

/** public.fn_itemx_meta */
export const itemxMeta = (db: Db, args: RpcArgs<'fn_itemx_meta'>) => db.rpc('fn_itemx_meta', args)

/** public.fn_itemx_pack_remove */
export const itemxPackRemove = (db: Db, args: RpcArgs<'fn_itemx_pack_remove'>) => db.rpc('fn_itemx_pack_remove', args)

/** public.fn_itemx_pack_save */
export const itemxPackSave = (db: Db, args: RpcArgs<'fn_itemx_pack_save'>) => db.rpc('fn_itemx_pack_save', args)

/** public.fn_itemx_packs */
export const itemxPacks = (db: Db, args: RpcArgs<'fn_itemx_packs'>) => db.rpc('fn_itemx_packs', args)

/** public.fn_itemx_price_list_remove */
export const itemxPriceListRemove = (db: Db, args: RpcArgs<'fn_itemx_price_list_remove'>) =>
  db.rpc('fn_itemx_price_list_remove', args)

/** public.fn_itemx_price_list_save */
export const itemxPriceListSave = (db: Db, args: RpcArgs<'fn_itemx_price_list_save'>) =>
  db.rpc('fn_itemx_price_list_save', args)

/** public.fn_itemx_price_remove */
export const itemxPriceRemove = (db: Db, args: RpcArgs<'fn_itemx_price_remove'>) =>
  db.rpc('fn_itemx_price_remove', args)

/** public.fn_itemx_price_save */
export const itemxPriceSave = (db: Db, args: RpcArgs<'fn_itemx_price_save'>) => db.rpc('fn_itemx_price_save', args)

/** public.fn_itemx_prices */
export const itemxPrices = (db: Db, args: RpcArgs<'fn_itemx_prices'>) => db.rpc('fn_itemx_prices', args)

/** public.fn_itemx_routing_remove */
export const itemxRoutingRemove = (db: Db, args: RpcArgs<'fn_itemx_routing_remove'>) =>
  db.rpc('fn_itemx_routing_remove', args)

/** public.fn_itemx_routing_save */
export const itemxRoutingSave = (db: Db, args: RpcArgs<'fn_itemx_routing_save'>) =>
  db.rpc('fn_itemx_routing_save', args)

/** public.fn_itemx_save */
export const itemxSave = (db: Db, args: RpcArgs<'fn_itemx_save'>) => db.rpc('fn_itemx_save', args)

/** public.fn_itemx_scale_remove */
export const itemxScaleRemove = (db: Db, args: RpcArgs<'fn_itemx_scale_remove'>) =>
  db.rpc('fn_itemx_scale_remove', args)

/** public.fn_itemx_scale_save */
export const itemxScaleSave = (db: Db, args: RpcArgs<'fn_itemx_scale_save'>) => db.rpc('fn_itemx_scale_save', args)

/** public.fn_itemx_site_save */
export const itemxSiteSave = (db: Db, args: RpcArgs<'fn_itemx_site_save'>) => db.rpc('fn_itemx_site_save', args)

/** public.fn_itemx_size_qty_get */
export const itemxSizeQtyGet = (db: Db, args: RpcArgs<'fn_itemx_size_qty_get'>) => db.rpc('fn_itemx_size_qty_get', args)

/** public.fn_itemx_size_qty_save */
export const itemxSizeQtySave = (db: Db, args: RpcArgs<'fn_itemx_size_qty_save'>) =>
  db.rpc('fn_itemx_size_qty_save', args)

/** public.fn_itemx_stock */
export const itemxStock = (db: Db, args: RpcArgs<'fn_itemx_stock'>) => db.rpc('fn_itemx_stock', args)

/** public.fn_itemx_stock_post */
export const itemxStockPost = (db: Db, args: RpcArgs<'fn_itemx_stock_post'>) => db.rpc('fn_itemx_stock_post', args)

/** public.fn_itemx_tax_save */
export const itemxTaxSave = (db: Db, args: RpcArgs<'fn_itemx_tax_save'>) => db.rpc('fn_itemx_tax_save', args)

/** public.fn_itemx_type_accounts_save */
export const itemxTypeAccountsSave = (db: Db, args: RpcArgs<'fn_itemx_type_accounts_save'>) =>
  db.rpc('fn_itemx_type_accounts_save', args)

/** public.fn_recipe_get */
export const recipeGet = (db: Db, args: RpcArgs<'fn_recipe_get'>) => db.rpc('fn_recipe_get', args)

/** public.fn_recipe_list */
export const recipeList = (db: Db, args: RpcArgs<'fn_recipe_list'>) => db.rpc('fn_recipe_list', args)

/** public.fn_recipe_new_version */
export const recipeNewVersion = (db: Db, args: RpcArgs<'fn_recipe_new_version'>) =>
  db.rpc('fn_recipe_new_version', args)

/** public.fn_recipe_save */
export const recipeSave = (db: Db, args: RpcArgs<'fn_recipe_save'>) => db.rpc('fn_recipe_save', args)

/** public.fn_recipe_status */
export const recipeStatus = (db: Db, args: RpcArgs<'fn_recipe_status'>) => db.rpc('fn_recipe_status', args)

// Reads and changes that one route or screen needs, each under its own name.
/** Saves one change; the database function decides who may */
export const changeVariants = (db: Db, fn: string, tenant: string | null, args: Record<string, unknown>) =>
  callRpc(db, fn, { p_tenant: tenant, ...args })

/** The first rows of a list that match the typed text */
export const searchItemList = (db: Db, list: string, tenant: string | null, text: string | null) =>
  callRpc(db, list, { p_tenant: tenant, p_q: text, p_limit: 15 })

/** public.fn_items_import: goods & services from a file; the answer has one line for each */
export const itemsImport = (db: Db, args: RpcArgs<'fn_items_import'>) => db.rpc('fn_items_import', args)

/** public.fn_recipes_import: bills of material from a file; the answer has one line for each */
export const recipesImport = (db: Db, args: RpcArgs<'fn_recipes_import'>) => db.rpc('fn_recipes_import', args)
