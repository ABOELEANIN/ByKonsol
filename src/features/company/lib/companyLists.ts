// The lists of public.fn_company_lists (docs/adr/0083). Apart from companyProfile.ts, because the page of a new shipment reads
// only these and stands just under its limit of script.
type Register = 'IMPORTERS' | 'EXPORTERS'
type Capacity = { code: string; name: string; way: 'IN' | 'OUT' | 'BOTH'; registers: Register[] }
export type CompanyLists = {
  /** The main businesses, each with the capacities it proposes */
  types: { code: string; name: string; capacities: string[] }[]
  capacities: Capacity[]
  /** `capital`: the importers register asks this structure for a paid-up capital */
  structures: { code: string; name: string; capital: boolean }[]
}
export const NO_LISTS: CompanyLists = { types: [], capacities: [], structures: [] }
