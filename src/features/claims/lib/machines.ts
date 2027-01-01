// Machinery released temporarily as the database gives it, and the windows that record it.
import type { FieldSpec } from '@/features/customs/fields'
import { minus } from '@/shared/lib/exact'

type Opt = { value: string; label: string }

export type MachinePayment = {
  id: number
  paid_on: string
  amount: number
  receipt: string
  undone_why: string | null
  by: string | null
}
export type Extension = {
  id: number
  until_day: string
  permit_no: string
  decided_on: string
  note: string | null
  undone_why: string | null
  by: string | null
}
/** Where a piece is, as somebody wrote it down; the newest first */
export type MachineMove = {
  id: number
  kind: string
  place: string | null
  happened_on: string
  paper_no: string | null
  note: string | null
  by: string | null
}
export type Machine = {
  id: string
  name: string
  kind: string
  line_id: string
  declaration_no: string | null
  line_no: number
  released_on: string
  duty: number | null
  currency: string
  /** Months that have started since the release, until today or until it left */
  months: number | null
  month_pct: number | null
  year_pct: number | null
  share_pct: number | null
  /** Empty while the duty or the rule is unknown */
  charge: number | null
  paid: number
  left_how: string | null
  left_on: string | null
  left_ref: string | null
  note: string | null
  /** Temporary admission or temporary import */
  regime: string
  serial_no: string | null
  asset_code: string | null
  permit_no: string | null
  approved_until: string | null
  /** For what customs released it, and the place that customs approved */
  purpose: string | null
  allowed_place: string | null
  /** The day by which it has to leave: of the last extension that holds, else of the permit */
  until: string | null
  /** Pieces of the import line */
  units: number
  uom: string | null
  place: string | null
  missing: boolean
  moves: MachineMove[]
  /** Guarantees used for the import declaration */
  guarantees: { no: string; issuer: string | null }[]
  extensions: Extension[]
  payments: MachinePayment[]
}
export type MachineLine = {
  line_id: string
  declaration_no: string | null
  line_no: number
  description: string | null
  released_on: string
  uom: string | null
  /** Pieces that are not in the list yet */
  left: number
}
/** One import line with its pieces: what was declared, and where all of it is */
export type MachineBalance = {
  declaration_no: string | null
  line_no: number
  regime: string
  uom: string | null
} & Record<'declared' | 'listed' | 'here' | 'missing' | 're_exported' | 'released' | 'disposed', number>
export type MachinesHome = {
  on: boolean
  /** A piece leaves with a declaration that names its import line */
  by_declaration: boolean
  machines: Machine[]
  balance: MachineBalance[]
  lines: MachineLine[]
  unconfirmed: boolean
}

export const MACHINE_KINDS: Opt[] = [
  { value: 'GENERAL', label: 'Machinery and equipment' },
  { value: 'RENEWABLE', label: 'New and renewable energy' },
]
export const PURPOSES: Opt[] = [
  { value: 'PROJECT', label: 'Project' },
  { value: 'CONSTRUCTION', label: 'Construction' },
  { value: 'EXHIBITION', label: 'Exhibition' },
  { value: 'TESTING', label: 'Testing' },
  { value: 'TOOLS', label: 'Professional tools' },
  { value: 'DEMONSTRATION', label: 'Demonstration' },
  { value: 'OTHER', label: 'Other' },
]
/** The place written down last is not the one customs approved */
export const isElsewhere = (x: Pick<Machine, 'place' | 'allowed_place'>) =>
  !!x.place && !!x.allowed_place && x.place.trim().toLowerCase() !== x.allowed_place.trim().toLowerCase()
export const WAYS_OUT: Opt[] = [
  { value: 'RE_EXPORTED', label: 'Exported again' },
  { value: 'FINAL_RELEASE', label: 'Released for good' },
  { value: 'DISPOSED', label: 'Disposed of with the approval of customs' },
]
/** A release for good comes from its own page once declarations name their sources; a piece that has it keeps it */
export const waysOut = (byDeclaration: boolean, now: string) =>
  WAYS_OUT.filter(w => !byDeclaration || w.value !== 'FINAL_RELEASE' || now === 'FINAL_RELEASE')

const MOVES: Opt[] = [
  { value: 'MOVED', label: 'Moved' },
  { value: 'COUNTED', label: 'Counted' },
  { value: 'MISSING', label: 'Missing' },
  { value: 'FOUND', label: 'Found again' },
]
export const moveOf = (kind: string) => MOVES.find(k => k.value === kind)?.label ?? kind
/** What can happen to a piece now: a missing one can only be found */
export const moveFields = (missing: boolean): FieldSpec[] => [
  {
    ...{ key: 'kind', label: 'WHAT HAPPENED', kind: 'choice', required: true },
    options: MOVES.filter(k => (k.value === 'FOUND') === missing),
  },
  { key: 'happened_on', label: 'DAY', kind: 'day', required: true },
  { key: 'place', label: 'PLACE', required: true, when: v => v.kind !== 'MISSING' },
  { key: 'paper_no', label: 'NUMBER OF THE PAPER', max: 100 },
  { key: 'note', label: 'NOTE', max: 2000, required: true, when: v => v.kind === 'MISSING' },
  { key: 'note', label: 'NOTE', max: 2000, when: v => v.kind !== 'MISSING' },
]

export type MachineForm = Record<
  | 'id'
  | 'line_id'
  | 'name'
  | 'kind'
  | 'units'
  | 'serial_no'
  | 'asset_code'
  | 'permit_no'
  | 'approved_until'
  | 'purpose'
  | 'allowed_place'
  | 'left_how'
  | 'left_on'
  | 'left_ref'
  | 'note',
  string
>
const NEW: MachineForm = {
  ...{ id: '', line_id: '', name: '', kind: 'GENERAL', units: '', note: '' },
  ...{ serial_no: '', asset_code: '', permit_no: '', approved_until: '', purpose: '', allowed_place: '' },
  ...{ left_how: '', left_on: '', left_ref: '' },
}
/** A machine as its window shows it; without one, an empty one */
export function machineForm(m?: Machine): MachineForm {
  if (!m) return NEW
  const text = (key: keyof MachineForm) => [key, String(m[key] ?? '')]
  return Object.fromEntries((Object.keys(NEW) as (keyof MachineForm)[]).map(text))
}
export const longerFields: FieldSpec[] = [
  { key: 'until_day', label: 'NEW LAST DAY', kind: 'day', required: true },
  { key: 'permit_no', label: 'NUMBER OF THE APPROVAL', required: true, max: 100 },
  { key: 'decided_on', label: 'DAY OF THE APPROVAL', kind: 'day', required: true },
  { key: 'note', label: 'NOTE', max: 2000 },
]
export type ChargeForm = { machine: Machine; paid_on: string; amount: string; receipt: string }
/** A new payment starts with what is open */
export const chargeForm = (machine: Machine, today: string): ChargeForm => ({
  machine,
  paid_on: today,
  amount: (openCharge(machine) || 0) > 0 ? String(openCharge(machine)) : '',
  receipt: '',
})

/** The charge less what was paid; null while the charge is unknown. Below 0: more was paid than the app works out. */
export const openCharge = (m: Pick<Machine, 'charge' | 'paid'>) =>
  m.charge === null ? null : minus(m.charge, [m.paid])

export const machinesFile = (list: Machine[]) =>
  list.map(m => ({
    ...{ NAME: m.name, IMPORT: m.declaration_no, LINE: m.line_no, 'RELEASED ON': m.released_on, 'LEFT ON': m.left_on },
    ...{ DECLARATION: m.left_ref, DUTY: m.duty, MONTHS: m.months, 'SHARE OF THE DUTY %': m.share_pct },
    ...{ 'SERIAL NUMBER': m.serial_no, 'ASSET CODE': m.asset_code, PERMIT: m.permit_no, 'HAS TO LEAVE BY': m.until },
    ...{
      PIECES: m.units,
      UNIT: m.uom,
      PLACE: m.place,
      'APPROVED PLACE': m.allowed_place,
      MISSING: m.missing ? 'YES' : '',
    },
    ...{ CHARGE: m.charge, PAID: m.paid, OPEN: openCharge(m), CURRENCY: m.currency, NOTE: m.note },
  }))
