// The ways data may come into an organization: by hand, read from a source (a file), or both.
export type EntryMode = 'MANUAL' | 'SOURCE' | 'BOTH'

/** What an organization chooses for: orders, goods & services, bills of material, external organizations, locations & sites */
export type EntryKind = 'PO' | 'SO' | DataKind
export type DataKind = 'ITM' | 'BOM' | 'EXT' | 'LOC'

/** Where the answer of public.fn_order_entry_get has the choice */
const FIELD = {
  PO: 'po_mode',
  SO: 'so_mode',
  ITM: 'item_mode',
  BOM: 'bom_mode',
  EXT: 'ext_mode',
  LOC: 'loc_mode',
} as const

/** Anything but one way alone is both */
export const entryMode = (v: unknown): EntryMode => (v === 'MANUAL' || v === 'SOURCE' ? v : 'BOTH')

export const modeIn = (answer: unknown, kind: EntryKind): EntryMode =>
  entryMode((answer as Record<string, unknown> | null)?.[FIELD[kind]])

export const waysOf = (mode: EntryMode) => ({ mode, manual: mode !== 'SOURCE', source: mode !== 'MANUAL' })
