import type { Enums } from '@/infra/supabase/database.types'

/** Who sends a step: the values of the database type party_code, by name */
export const PARTIES: Record<Enums<'party_code'>, string> = {
  SAL: 'Sales',
  LOG: 'Logistics',
  DIR: 'Director',
  WHS: 'Warehouse',
  FIN: 'Finance',
  PUR: 'Purchasing',
  VND: 'Vendor',
  CNE: 'Consignee',
  LSP: 'Logistics service provider',
  EDF: 'Export Development Fund',
  CMP: 'Compliance',
}

/** What a logistics service provider does in a step: the values of the database type lsp_role */
export const LSP_ROLES: Record<Enums<'lsp_role'>, string> = {
  FORWARDER: 'Freight forwarder',
  TRUCKER: 'Trucking company',
  BROKER: 'Customs broker',
}

export const partyName = (code: string) => PARTIES[code as Enums<'party_code'>] || code
