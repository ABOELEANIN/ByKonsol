// Database calls for contracts and tariffs (ops.contract, ops.tariff_line, ops.tariff_step). Components call these
// instead of .rpc() / .storage (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_contracts: the contracts of the organization and the published tariffs, with their lines and prices. */
export const contracts = (db: Db) => db.rpc('fn_contracts')

/** public.fn_contract_save: one contract with all its lines; gives its id. */
export const saveContract = (db: Db, args: RpcArgs<'fn_contract_save'>) => db.rpc('fn_contract_save', args)

/** public.fn_contract_levels_save: the service levels a contract promises, all at once. */
export const saveLevels = (db: Db, args: RpcArgs<'fn_contract_levels_save'>) => db.rpc('fn_contract_levels_save', args)

/** public.fn_contract_delete: refused while a shipment uses the contract. */
export const deleteContract = (db: Db, id: string) => db.rpc('fn_contract_delete', { p_id: id })

/** public.fn_contract_document: which file is the signed document. */
export const setContractDocument = (db: Db, args: RpcArgs<'fn_contract_document'>) =>
  db.rpc('fn_contract_document', args)

const bucket = (db: Db) => db.storage.from('documents')
export const uploadContractFile = (db: Db, path: string, file: File) =>
  bucket(db).upload(path, file, { contentType: file.type || undefined })
/** A link to the file that works for 5 minutes. */
export const contractFileUrl = (db: Db, path: string) => bucket(db).createSignedUrl(path, 300)
