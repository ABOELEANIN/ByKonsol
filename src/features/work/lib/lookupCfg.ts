/** Only the rows where col has the value of another form field, or the fixed value in `is` (then field is empty) */
export interface LookupFilter {
  col: string
  field: string
  is?: string
}

/** Settings of a "Data lookup" form field, stored in step_form_fields.options */
export interface LookupCfg {
  table: string // Master Data list, e.g. CUS, or a table of the app, e.g. public.purchase_orders
  value: string // column whose value is saved, e.g. CUS_CODE
  show: string[] // columns shown to the user, e.g. [CUS_NAME]
  filter?: LookupFilter | null
  once?: boolean // offer each saved value one time, also when several rows have it
  fill?: { col: string; field: string }[] // copy these columns into other fields when a row is picked
  column?: string // an organization's own column: the database knows its list, the screen only names the column
}

/** A table of the app has its schema in its code; a Master Data list has a short code without a dot. */
export const isAppTable = (code: string) => code.includes('.')

/** The settings as they come from the database: older ones may miss a part */
type Stored = {
  table?: unknown
  value?: string
  show?: unknown
  filter?: LookupCfg['filter']
  fill?: unknown
  once?: boolean
}
const listIn = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : [])

const storedIn = (options: unknown): Stored =>
  options && !Array.isArray(options) && typeof options === 'object' ? options : {}

export function lookupCfg(options: unknown, table?: string | null): LookupCfg | null {
  const o = storedIn(options)
  const t = (o.table || table || '').toString()
  if (!t) return null
  return {
    table: t,
    value: o.value || '',
    show: listIn<string>(o.show),
    filter: o.filter || null,
    ...(o.once ? { once: true } : {}),
    fill: listIn<{ col: string; field: string }>(o.fill),
  }
}

/** Does the field show only some of the rows? Not while the builder still has to choose the value */
export const isFiltered = ({ filter }: LookupCfg) => !!filter?.col && !!(filter.is || filter.field)

/** The value the rows must have in the filter column: the fixed one, or what the form holds now */
export const filterValue = ({ filter }: LookupCfg, form: Record<string, string>) =>
  filter?.is || (filter?.field ? form[filter.field] : undefined)

/** A Master Data list or another table of the app, as the builder offers it */
export interface SourceTable {
  code: string
  title: string
  grp: string
  cols: { n: string }[]
  key_cols: string[]
  access?: { lm: string; int: string; ext: string } | null
  show_cols?: string[]
}

/** The settings a field starts with when its table is chosen: the key is saved, the name is shown */
export function startCfg({ code, cols, key_cols: [key], show_cols }: SourceTable): LookupCfg {
  const others = cols.map(c => c.n).filter(c => c !== key)
  const name = others.find(c => /_(NAME|DESC)$/.test(c)) || others[0]
  return { table: code, value: key, show: show_cols || [name].filter(Boolean), filter: null, fill: [] }
}
const NONE: LookupCfg = { table: '', value: '', show: [], filter: null, fill: [] }

/** The same for the table that was picked in the list, or for none */
export const cfgFor = (tables: SourceTable[], code: string) => {
  const table = tables.find(t => t.code === code)
  return table ? startCfg(table) : NONE
}
