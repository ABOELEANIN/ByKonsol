// The profile of a company as public.fn_company_profile_get gives it, and what it reminds of (docs/adr/0083).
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

/** Every answer as the boxes hold it: text, and empty when it is not known */
const FIELDS = [
  ...(['org_type', 'regime', 'zone', 'licence', 'legal_structure', 'legal_structure_other'] as const),
  ...(['importers_no', 'importers_until', 'exporters_no', 'exporters_until'] as const),
]
type Key = (typeof FIELDS)[number]
/** First and last day of a capacity; empty = no first or no last day */
type Days = { from: string; to: string }
export type ProfileForm = Record<Key, string> & { capacities: string[]; capacity_days: Record<string, Days> }
export type Profile = Record<Key, string | null> & {
  egypt: boolean
  capacities: string[]
  capacity_days: Record<string, Days>
}

export const formOf = (p: Profile): ProfileForm => ({
  ...(Object.fromEntries(FIELDS.map(k => [k, p[k] ?? ''])) as Record<Key, string>),
  ...{ capacities: p.capacities, capacity_days: p.capacity_days },
})

/** Another main business proposes its capacities, unless the company chose its own */
export const withType = (f: ProfileForm, code: string, lists: CompanyLists): ProfileForm => ({
  ...f,
  org_type: code,
  capacities: f.capacities.length ? f.capacities : (lists.types.find(t => t.code === code)?.capacities ?? []),
})
export const withCapacity = (f: ProfileForm, code: string): ProfileForm => ({
  ...f,
  capacities: f.capacities.includes(code) ? f.capacities.filter(c => c !== code) : [...f.capacities, code],
})
export const daysOf = (f: ProfileForm, code: string): Days => f.capacity_days[code] ?? { from: '', to: '' }
export const withDays = (f: ProfileForm, code: string, part: Partial<Days>): ProfileForm => ({
  ...f,
  capacity_days: { ...f.capacity_days, [code]: { ...daysOf(f, code), ...part } },
})
/** One of the list, or typed: never both */
export const withStructure = (f: ProfileForm, code: string): ProfileForm => ({
  ...f,
  legal_structure: code,
  legal_structure_other: code ? '' : f.legal_structure_other,
})

const REGISTERS = {
  IMPORTERS: {
    of: (f: ProfileForm) => ({ no: f.importers_no, until: f.importers_until }),
    missing: 'Importing for trading needs the number of the importers register.',
    expired: 'The entry in the importers register has expired.',
  },
  EXPORTERS: {
    of: (f: ProfileForm) => ({ no: f.exporters_no, until: f.exporters_until }),
    missing: 'Exporting needs the number of the exporters register.',
    expired: 'The entry in the exporters register has expired.',
  },
}
/** The chosen capacities that do not count today: new shipments are not offered them */
export const resting = (f: ProfileForm, today: string): string[] =>
  f.capacities.filter(code => {
    const { from, to } = daysOf(f, code)
    return from > today || (to !== '' && to < today)
  })
/** What the registers still need for these capacities. Reminders only: the rules are not confirmed by a customs broker. */
export function reminders(f: ProfileForm, lists: CompanyLists, today: string): string[] {
  const asked = new Set(lists.capacities.filter(c => f.capacities.includes(c.code)).flatMap(c => c.registers))
  const said = [...asked].flatMap(code => {
    const { of, missing, expired } = REGISTERS[code]
    const { no, until } = of(f)
    if (!no.trim()) return [missing]
    return until && until < today ? [expired] : []
  })
  const capital = lists.structures.find(s => s.code === f.legal_structure)?.capital
  if (asked.has('IMPORTERS') && capital)
    said.push('The importers register asks this legal structure for a paid-up capital of at least EGP 2 million.')
  return said
}
