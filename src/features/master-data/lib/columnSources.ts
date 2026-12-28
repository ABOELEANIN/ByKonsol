// The lists an organization's own column can take its values from. The same ten codes are in public.fn_column_sources(), which decides:
// a code that is only here is refused by the database.
const SHARED = 'Shared lists'
const OWN = "Your organization's records"

export const COLUMN_SOURCES = [
  { value: 'CNT', label: 'Countries', group: SHARED },
  { value: 'UNL', label: 'Ports and places', group: SHARED },
  { value: 'CUR', label: 'Currencies', group: SHARED },
  { value: 'UOM', label: 'Units of measure', group: SHARED },
  { value: 'HSC', label: 'HS codes', group: SHARED },
  { value: 'MOT', label: 'Modes of transport', group: SHARED },
  { value: 'VND', label: 'Vendors', group: OWN },
  { value: 'CUS', label: 'Customers', group: OWN },
  { value: 'ITM', label: 'Goods & Services', group: OWN },
  { value: 'LOC', label: 'Locations & Sites', group: OWN },
]

/** The list of a saved column: its options hold { table: 'CNT' } */
export function sourceOf(options: unknown): string {
  const table = options && typeof options === 'object' && 'table' in options ? options.table : ''
  return typeof table === 'string' ? table : ''
}
