// Database calls of the page CUSTOMS OFFICES (tables md.office_list, md.office_list_row, md.unl).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_office_lists: the lists of a country, the rows of one of them, and what no list says yet */
export const officeLists = (db: Db, country: string, list: string) =>
  db.rpc('fn_office_lists', { p: { country, ...(list && { list }) } })
/** public.fn_office_list_save: brings a published list in; it counts after a portal admin approved it */
export const saveList = (db: Db, p: Json) => db.rpc('fn_office_list_save', { p })
/** public.fn_export_ports: the ports where the new export system of Nafeza runs (cst.export_system_port) */
export const exportPorts = (db: Db) => db.rpc('fn_export_ports')
/** public.fn_export_port_save: without a day the port is taken away */
export const savePort = (db: Db, port: string, since?: string) =>
  db.rpc('fn_export_port_save', { p_port: port, p_since: since ?? null })
export const listStep = (db: Db, p: Json) => db.rpc('fn_office_list_step', { p })
