// Database functions for My MAP and the truck route planner: replay, truck shipments, UN/LOCODE search.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_my_map_replay */
export const myMapReplay = (db: Db, args: RpcArgs<'fn_my_map_replay'>) => db.rpc('fn_my_map_replay', args)

/** public.fn_my_map with words: only shipments delivered long ago that have them in their numbers */
export const myMapFind = (db: Db, args: RpcArgs<'fn_my_map'>) => db.rpc('fn_my_map', args)

/** public.fn_map_order_search */
export const mapOrderSearch = (db: Db, args: RpcArgs<'fn_map_order_search'>) => db.rpc('fn_map_order_search', args)

/** public.fn_map_view: the view settings that differ from the standard */
export const mapView = (db: Db) => db.rpc('fn_map_view')

/** public.fn_map_view_save: takes the place of all earlier ones (Portal Super Admin only) */
export const mapViewSave = (db: Db, view: RpcArgs<'fn_map_view_save'>['p_view']) =>
  db.rpc('fn_map_view_save', { p_view: view })

/** public.fn_shipment_statuses: the statuses of a shipment, null where the standard of the app counts */
export const shipmentStatuses = (db: Db) => db.rpc('fn_shipment_statuses')

/** public.fn_shipment_events: the event codes of Master Data that can lead to a status */
export const shipmentEvents = (db: Db) => db.rpc('fn_shipment_events')

/** public.fn_shipment_statuses_save: all of them together, for everyone (Portal Super Admin only) */
export const saveShipmentStatuses = (db: Db, list: RpcArgs<'fn_shipment_statuses_save'>['p_list']) =>
  db.rpc('fn_shipment_statuses_save', { p_list: list })

/** public.fn_status_values: the values of the eight statuses of a shipment, null where the standard of the app counts */
export const statusValues = (db: Db) => db.rpc('fn_status_values')

/** public.fn_status_values_save: all values of one status together, for everyone (Portal Super Admin only) */
export const saveStatusValues = (db: Db, area: string, list: RpcArgs<'fn_status_values_save'>['p_list']) =>
  db.rpc('fn_status_values_save', { p_area: area, p_list: list })

/** public.fn_truck_shipments */
export const truckShipments = (db: Db) => db.rpc('fn_truck_shipments')

/** public.fn_unlocode_search */
export const unlocodeSearch = (db: Db, args: RpcArgs<'fn_unlocode_search'>) => db.rpc('fn_unlocode_search', args)
