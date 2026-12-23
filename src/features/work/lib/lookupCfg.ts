/** Settings of a "Data lookup" form field, stored in step_form_fields.options */
export interface LookupCfg {
  table: string // master-data table code, e.g. CUS
  value: string // column whose value is saved, e.g. CUS_CODE
  show: string[] // columns shown to the user, e.g. [CUS_NAME]
  filter?: { col: string; field: string } | null // only rows where col = value of another form field
  fill?: { col: string; field: string }[] // copy these columns into other fields when a row is picked
}

export function lookupCfg(options: unknown, table?: string | null): LookupCfg | null {
  const o =
    options && !Array.isArray(options) && typeof options === 'object'
      ? (options as { table?: unknown; value?: string; show?: unknown; filter?: LookupCfg['filter']; fill?: unknown })
      : null
  const t = (o?.table || table || '').toString()
  if (!t) return null
  return {
    table: t,
    value: o?.value || '',
    show: Array.isArray(o?.show) ? (o.show as string[]) : [],
    filter: o?.filter || null,
    fill: Array.isArray(o?.fill) ? (o.fill as NonNullable<LookupCfg['fill']>) : [],
  }
}
