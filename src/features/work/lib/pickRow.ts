// What a form holds after a row was picked in a lookup field.
import type { FormFieldDef } from './fieldTypes'
import { lookupCfg, type LookupCfg } from './lookupCfg'

/**
 * The picked value, the columns that are copied into other fields, and nothing any more in the lookups that showed only
 * the rows of the value before: also in those that hang on them in their turn (country, city, port).
 */
export function withPicked(
  fields: FormFieldDef[],
  before: Record<string, string>,
  field: string,
  cfg: LookupCfg,
  value: string,
  row: Record<string, unknown> | null | undefined,
): Record<string, string> {
  const now = { ...before, [field]: value }
  const set = new Set([field])
  for (const { col, field: to } of cfg.fill || []) {
    if (!col || !to) continue
    now[to] = String(row?.[col] ?? '')
    set.add(to)
  }
  const lookups = fields
    .filter(o => o.field_type === 'MASTER_DATA' && !set.has(o.field_key))
    .map(o => ({ key: o.field_key, by: lookupCfg(o.options, o.master_data_table)?.filter?.field || '' }))
  const isStale = ({ key, by }: { key: string; by: string }) =>
    !!by && !!now[key] && (now[by] ?? '') !== (before[by] ?? '')
  for (let next = lookups.find(isStale); next; next = lookups.find(isStale)) now[next.key] = ''
  return now
}
