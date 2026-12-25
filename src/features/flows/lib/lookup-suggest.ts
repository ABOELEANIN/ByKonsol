import type { LookupCfg } from '@/features/work/forms'

/**
 * Form fields whose answers already live in an app table. When a builder field's
 * label or key matches one of these, the Form Builder offers to turn it into a
 * Data Lookup over that table (public.mdx_tables code), so the form is filled
 * from app data instead of free text. Keep in step with
 * bykonsol/formlookups/sql/01_form_fields_to_lookups.sql.
 */
/** Transport modes and the equipment under them share one list; `only` is the ROW_TYPE a field offers. */
const RULES: { re: RegExp; code: string; value: string; show: string[]; only?: 'Mode' | 'Equipment' }[] = [
  {
    re: /\b(port|pol|pod|depot|airport)\b|port of (loading|discharge)/,
    code: 'UNL',
    value: 'UNL_CODE',
    show: ['UNL_NAME', 'CNT_NAME'],
  },
  { re: /\bcountr(y|ies)\b/, code: 'CNT', value: 'CNT_CODE', show: ['CNT_NAME'] },
  { re: /\bcurrenc(y|ies)\b/, code: 'CUR', value: 'CUR_CODE', show: ['CUR_NAME'] },
  { re: /\bincoterms?\b/, code: 'INC', value: 'INC_CODE', show: ['INC_NAME'] },
  { re: /\bpayment (terms?|method|mode)\b/, code: 'PYM', value: 'PYM_CODE', show: ['PYM_NAME'] },
  {
    re: /\b(container|equipment|truck) ?type\b|\bequipment\b/,
    code: 'MOT',
    value: 'EQU_CODE',
    show: ['MOT_NAME'],
    only: 'Equipment',
  },
  {
    re: /\b(mode|modes|shipping method|transport mode|load type)\b/,
    code: 'MOT',
    value: 'MOT_CODE',
    show: ['MOT_NAME'],
    only: 'Mode',
  },
  { re: /\bhs ?codes?\b/, code: 'HSC', value: 'HSC_CODE', show: ['HSC_DESC'] },
  { re: /\b(supplier|vendor)s?\b/, code: 'VND', value: 'VND_CODE', show: ['VND_NAME'] },
  { re: /\b(customer|consignee)s?\b/, code: 'CUS', value: 'CUS_CODE', show: ['CUS_NAME'] },
  {
    re: /\b(carrier|shipping line|line|forwarder|courier|customs broker|trucking company|provider|lsp)s?\b/,
    code: 'LSP',
    value: 'LSP_CODE',
    show: ['LSP_NAME'],
  },
  { re: /\b(item|material|product)s?\b/, code: 'ITM', value: 'ITM_CODE', show: ['ITM_DESC'] },
  { re: /\bunit of measure\b|\buom\b/, code: 'UOM', value: 'UOM_CODE', show: ['UOM_NAME'] },
]

/** Words that mean the field holds a reference number or free notes, not a table row. */
const NOT_DATA = /\b(number|no|nos|ref|reference|id|notes?|address|details|description|tracking|plate|phone)\b/

export function suggestLookup(label: string, key: string): LookupCfg | null {
  const text = `${label} ${key.replace(/_/g, ' ')}`.toLowerCase()
  if (NOT_DATA.test(text)) return null
  const r = RULES.find(x => x.re.test(text))
  if (!r) return null
  const filter = r.only ? { col: 'ROW_TYPE', field: '', is: r.only } : null
  // an equipment has a row under every mode that uses it
  const once = r.only === 'Equipment' ? { once: true } : {}
  return { table: r.code, value: r.value, show: r.show, filter, ...once, fill: [] }
}
