// Which regimes, claims and assessments may use the same export, as the database gives it, with the words of their codes.
type Opt = { value: string; label: string }

export type Pair = {
  id: string
  module_a: string
  module_b: string
  answer: string
  why: string
  source_id: string | null
  source: string
  verified_on: string | null
}
export type SharedExport = {
  id: string
  declaration_no: string | null
  item_code: string | null
  uses: { module: string; refs: string[] }[]
  pairs: { module_a: string; module_b: string; answer: string }[]
}
export type PairHome = { is_admin: boolean; pairs: Pair[]; exports: SharedExport[] }

export const REGIMES: Opt[] = [
  { value: 'TAD', label: 'Temporary admission' },
  { value: 'DRW', label: 'Duty back (drawback)' },
  { value: 'QIZ', label: 'Qualified zones' },
  { value: 'EDF', label: 'Export support' },
  { value: 'FZN', label: 'Free zone' },
  { value: 'EZN', label: 'Economic zone' },
  { value: 'LCM', label: 'Landed cost' },
  { value: 'COO', label: 'Proof of origin' },
]
export const ANSWERS: Opt[] = [
  { value: 'COMPATIBLE', label: 'Go together' },
  { value: 'CONDITIONAL', label: 'Go together under a condition' },
  { value: 'EXCLUSIVE', label: 'Exclude each other' },
  { value: 'INDEPENDENT', label: 'Have nothing to do with each other' },
  { value: 'REVIEW', label: 'Has to be checked' },
  { value: 'NOT_APPLICABLE', label: 'Does not occur' },
]
/** An answer in law needs the legal source that gives it */
export const needsSource = (answer: string) => ['COMPATIBLE', 'CONDITIONAL', 'EXCLUSIVE'].includes(answer)

const WEIGHT = ['EXCLUSIVE', 'REVIEW', 'CONDITIONAL', 'NOT_APPLICABLE', 'COMPATIBLE']
/** The pairs of an export that somebody has to look at, the heaviest first */
export const openPairs = (x: SharedExport) =>
  x.pairs.filter(p => p.answer !== 'COMPATIBLE').sort((a, b) => WEIGHT.indexOf(a.answer) - WEIGHT.indexOf(b.answer))
