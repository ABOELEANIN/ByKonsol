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

export const partyName = (code: string) => PARTIES[code as Enums<'party_code'>] || code
