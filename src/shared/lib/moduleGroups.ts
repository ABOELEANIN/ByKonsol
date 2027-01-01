// The four groups of the modules, in the owner's order (docs/adr/0120). Every list of modules shows them this way.
// A group has no switch: each module has its own, and what a module needs is in public.module_needs.
export type ModuleGroup = { code: 'LOG' | 'CST' | 'CMP' | 'FNC'; title: string; name: string; modules: string[] }

export const MODULE_GROUPS: ModuleGroup[] = [
  { code: 'LOG', title: 'LOGISTICS MODULES', name: 'Logistics', modules: ['FOU', 'FIN', 'LOU', 'LIN'] },
  {
    ...{ code: 'CST', title: 'CUSTOMS MODULES', name: 'Customs' },
    // Customs itself is the start of its group
    modules: ['CST', 'FNL', 'TAD', 'DRW', 'FZN', 'EZN', 'TMP', 'BWH', 'TRN', 'EXF', 'EXT', 'REX', 'RIM'],
  },
  { code: 'CMP', title: 'COMPLIANCE MODULES', name: 'Compliance', modules: ['IDA', 'ICA', 'QIZ', 'COO'] },
  { code: 'FNC', title: 'FINANCE MODULES', name: 'Finance', modules: ['LCM', 'EDF'] },
]

const CUSTOMS = MODULE_GROUPS[1]
/** The group of a module. A module that nobody gave a group yet stands under Customs, so that it is never lost. */
export const groupOf = (code: string) => MODULE_GROUPS.find(g => g.modules.includes(code)) ?? CUSTOMS

/** The other groups work without Customs (docs/adr/0127) */
export const needsCustoms = (code: string) => groupOf(code) === CUSTOMS

/** A list of modules in its groups, each in the order of its group; groups without a module are left out */
export function inGroups<T extends { code: string }>(list: T[]): { group: ModuleGroup; rows: T[] }[] {
  const place = (g: ModuleGroup, m: T) => (g.modules.includes(m.code) ? g.modules.indexOf(m.code) : g.modules.length)
  return MODULE_GROUPS.map(group => ({
    group,
    rows: list.filter(m => groupOf(m.code) === group).sort((a, b) => place(group, a) - place(group, b)),
  })).filter(g => g.rows.length > 0)
}
