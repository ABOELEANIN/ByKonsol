// What a logistics service provider does: the ten categories of the owner (docs/adr/0054), shown as CODE-NAME like the modes of transport.
// The same codes are the values of the database type lsp_role and the rows of the Master Data list md.pct with the type LSP.
import type { Enums } from '@/infra/supabase/database.types'

export const LSP_CATEGORIES: Record<Enums<'lsp_role'>, string> = {
  FFWD: 'FFWD-FREIGHT FORWARDER',
  NVOC: 'NVOC-NON-VESSEL OPERATING CARRIER',
  VOCC: 'VOCC-VESSEL OPERATING CARRIER',
  TRMN: 'TRMN-TERMINAL OPERATOR',
  PORT: 'PORT-PORT OPERATOR',
  BRKR: 'BRKR-CUSTOMS BROKER',
  TRKR: 'TRKR-TRUCKING COMPANY',
  YARD: 'YARD-CONTAINER YARD',
  WHSF: 'WHSF-WAREHOUSE FACILITY',
  STVD: 'STVD-STEVEDORE',
}

export const LSP_CHOICES = Object.entries(LSP_CATEGORIES).map(([value, label]) => ({ value, label }))

/** The name of a category; another word, such as SERVICE PROVIDER on the quote of a tender, stays as it is */
export const lspCategory = (code: string | null): string =>
  LSP_CHOICES.find(x => x.value === code)?.label ?? (code || '')
