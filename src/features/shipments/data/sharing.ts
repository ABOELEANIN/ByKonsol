// Database calls for a shipment shared between connected companies.
import type { Db } from '@/infra/supabase/types'

/** public.fn_shipment_shared: the shipment's owner, parties and each party's own run. */
export const getShared = (db: Db, shipmentId: string) => db.rpc('fn_shipment_shared', { p_shipment: shipmentId })

/** public.fn_shipment_party_candidates: connected companies that can be added as a party. */
export const partyCandidates = (db: Db, root: string) => db.rpc('fn_shipment_party_candidates', { p_shipment: root })

/** public.fn_shipment_add_party: adds a company as a party of the shipment. */
export const addParty = (db: Db, root: string, company: string) =>
  db.rpc('fn_shipment_add_party', { p_shipment: root, p_company: company })

/** public.fn_shipment_join: the party starts its own run of the shipment in one of its modules. */
export const joinShipment = (db: Db, root: string, module: string) =>
  db.rpc('fn_shipment_join', { p_shipment: root, p_module: module })
