// The kinds of fields of a step form and the settings each keeps.

export type FieldType =
  | 'TEXT'
  | 'LONG_TEXT'
  | 'NUMBER'
  | 'LARGE_NUMBER'
  | 'CURRENCY'
  | 'AUTO_NUMBER'
  | 'DATE'
  | 'DATETIME'
  | 'TIME'
  | 'YES_NO'
  | 'HYPERLINK'
  | 'ATTACHMENT'
  | 'OLE_OBJECT'
  | 'CALCULATED'
  | 'MASTER_DATA'
  | 'DROPDOWN'
  | 'TABLE'
  | 'FILE_UPLOAD'
  | 'CHECKBOX' // older types, still shown if a form uses them

export const FIELD_TYPES: { type: FieldType; label: string; icon: string; hint: string }[] = [
  { type: 'TEXT', label: 'Short Text', icon: 'Aa', hint: 'Names, references, up to 255 characters' },
  { type: 'LONG_TEXT', label: 'Long Text', icon: '¶', hint: 'Notes and multi-line details' },
  { type: 'NUMBER', label: 'Number', icon: '#', hint: 'Quantities, weights, volumes' },
  { type: 'LARGE_NUMBER', label: 'Large Number', icon: '##', hint: 'Whole numbers beyond 15 digits' },
  { type: 'CURRENCY', label: 'Currency', icon: '¤', hint: 'Amount with its currency' },
  { type: 'AUTO_NUMBER', label: 'Auto Number', icon: '№', hint: 'Assigned on submit, e.g. FOU-00042' },
  { type: 'DATE', label: 'Date', icon: '▦', hint: 'ETD, ETA, cut-off' },
  { type: 'DATETIME', label: 'Date and Time', icon: '◷', hint: 'Gate-in, loading start' },
  { type: 'TIME', label: 'Time', icon: '◔', hint: 'Time of day only' },
  { type: 'YES_NO', label: 'Yes/No', icon: '☑', hint: 'Yes or no answer' },
  { type: 'HYPERLINK', label: 'Hyperlink', icon: '↗', hint: 'Tracking page, portal link' },
  { type: 'ATTACHMENT', label: 'Attachment', icon: '⎘', hint: 'One or more files: B/L, invoice, packing list' },
  { type: 'OLE_OBJECT', label: 'OLE Object', icon: '▣', hint: 'One embedded file shown inline: photo, scan' },
  { type: 'CALCULATED', label: 'Calculated', icon: 'ƒ', hint: 'Formula from other fields' },
  { type: 'MASTER_DATA', label: 'Data Lookup', icon: '⌕', hint: 'Search master data, auto-fill' },
  { type: 'DROPDOWN', label: 'Value List', icon: '▾', hint: 'Pick one from a fixed list' },
]
export const TYPE_LABEL: Record<FieldType, string> = {
  ...(Object.fromEntries(FIELD_TYPES.map(t => [t.type, t.label])) as Record<FieldType, string>),
  TABLE: 'Long Text (old)',
  FILE_UPLOAD: 'File link (old)',
  CHECKBOX: 'Checkbox (old)',
}

/** A field as the form renders it */
export interface FormFieldDef {
  field_key: string
  label: string
  field_type: string
  is_required: boolean
  default_value?: string | null
  options?: unknown
  master_data_table?: string | null
  layout?: unknown
}
/** Settings of a field (public.form_fields.options when it is an object). */
type FieldOpts = {
  expr?: string
  decimals?: number | ''
  currency?: string
  accept?: string
  digits?: number
  lockCurrency?: boolean
  maxFiles?: number
  prefix?: string
  [key: string]: unknown
}
type ListOpt = { label?: unknown; value?: unknown }

export const fieldOpts = (f: FormFieldDef): FieldOpts =>
  f.options && typeof f.options === 'object' && !Array.isArray(f.options) ? (f.options as FieldOpts) : {}
export function listOptions(options: unknown): string[] {
  if (!options) return []
  if (Array.isArray(options))
    return options
      .map(o => (o && typeof o === 'object' ? String((o as ListOpt).label ?? (o as ListOpt).value ?? '') : String(o)))
      .filter(Boolean)
  const vs = (options as { values?: unknown }).values
  if (Array.isArray(vs)) return vs.map(String)
  return []
}
