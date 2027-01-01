// The three questions of an import (docs/adr/0092): what the goods are (purpose), which way they go through customs (procedure,
// it follows from the route), and what happens to the duty (treatment). The app proposes, a person confirms on each line.
import type { Line, Opt } from './customs'

/** cst.import_purpose */
export const PURPOSES: Opt[] = [
  { value: 'RAW', label: 'RAW · Raw materials' },
  { value: 'SFG', label: 'SFG · Semi-finished goods' },
  { value: 'CMP', label: 'CMP · Components' },
  { value: 'PKG', label: 'PKG · Packaging' },
  { value: 'SPR', label: 'SPR · Spare parts' },
  { value: 'CNS', label: 'CNS · Consumables' },
  { value: 'FGD', label: 'FGD · Finished goods for trading' },
  { value: 'EQP', label: 'EQP · Equipment' },
  { value: 'MAC', label: 'MAC · Machinery' },
  { value: 'SMP', label: 'SMP · Samples' },
  { value: 'EXP', label: 'EXP · Goods for an exhibition' },
  { value: 'RPR', label: 'RPR · Goods for repair' },
  { value: 'RET', label: 'RET · Returned goods' },
  { value: 'DON', label: 'DON · Donations' },
  { value: 'PRJ', label: 'PRJ · Project equipment' },
]
/** cst.customs_procedure */
export const PROCEDURES: Opt[] = [
  { value: 'FNL', label: 'FNL · Final Release' },
  { value: 'TAD', label: 'TAD · Temporary Admission for Processing' },
  { value: 'TMP', label: 'TMP · Temporary Release' },
  { value: 'DRW', label: 'DRW · Drawback' },
  { value: 'BWH', label: 'BWH · Customs Warehousing' },
  { value: 'TRN', label: 'TRN · Transit' },
  { value: 'RIM', label: 'RIM · Re-importation' },
  { value: 'FZI', label: 'FZI · Free Zone Inward Movement' },
  { value: 'EZI', label: 'EZI · Economic Zone Inward Movement' },
  { value: 'LRF', label: 'LRF · Local Release from Free Zone' },
  { value: 'LRE', label: 'LRE · Local Release from Economic Zone' },
]
/** cst.customs_treatment */
export const TREATMENTS: Opt[] = [
  { value: 'STANDARD', label: 'Standard duty' },
  { value: 'PREFERENTIAL', label: 'Preferential duty' },
  { value: 'FULL_EXEMPTION', label: 'Full exemption' },
  { value: 'PARTIAL_EXEMPTION', label: 'Partial exemption' },
  { value: 'CONDITIONAL_EXEMPTION', label: 'Conditional exemption' },
  { value: 'SUSPENSION', label: 'Duty suspended' },
  { value: 'REFUNDABLE', label: 'Duty paid, may be paid back' },
  { value: 'GUARANTEED', label: 'Released against a guarantee' },
]
export const wordOf = (list: Opt[], value?: string | null) => list.find(o => o.value === value)?.label ?? ''

/** What proves the treatment; empty for standard duty, which needs no paper */
const PROOF: Record<string, string> = {
  PREFERENTIAL: 'CERTIFICATE NO',
  ...{ FULL_EXEMPTION: 'DECISION OR ARTICLE', PARTIAL_EXEMPTION: 'DECISION OR ARTICLE' },
  ...{ CONDITIONAL_EXEMPTION: 'DECISION OR ARTICLE', REFUNDABLE: 'RECEIPT OF THE PAYMENT', GUARANTEED: 'GUARANTEE NO' },
}
export const proofLabel = (treatment?: string | null) => PROOF[treatment ?? ''] ?? null
/** Goods under suspension or a condition have a last day */
export const hasLastDay = (treatment?: string | null) =>
  treatment === 'SUSPENSION' || treatment === 'CONDITIONAL_EXEMPTION'

type Answers = Pick<Line, 'import_purpose' | 'treatment' | 'guaranteed' | 'proposal'>
/** What the app proposes and nobody has answered yet; null when there is nothing to take over */
export function openProposal(l: Answers): Partial<Line> | null {
  const p = l.proposal
  if (!p) return null
  const part: Partial<Line> = {}
  if (!l.import_purpose && p.purpose) part.import_purpose = p.purpose
  if (!l.treatment && p.treatment) part.treatment = p.treatment
  if (part.treatment && p.guaranteed && !l.guaranteed) part.guaranteed = true
  return Object.keys(part).length ? part : null
}
const proven = (l: Line) => !!l.treatment_proof || (l.treatment === 'PREFERENTIAL' && !!l.preference_ref)
/** What a confirmed treatment still lacks. Partial and conditional stop the saving, the others only say so */
export function lacking(l: Line): string | null {
  if (l.treatment === 'PARTIAL_EXEMPTION' && !l.treatment_share) return 'Enter the share of the duty.'
  if (l.treatment === 'CONDITIONAL_EXEMPTION' && !l.treatment_condition) return 'Enter the condition.'
  if (proofLabel(l.treatment) && !proven(l)) return 'The proof is missing.'
  return hasLastDay(l.treatment) && !l.treatment_until ? 'The last day is missing.' : null
}

export type Filter = { regime: string; procedure: string; purpose: string; treatment: string }
export const NO_FILTER: Filter = { regime: '', procedure: '', purpose: '', treatment: '' }
type Row = { regime: string; procedure?: string | null; purposes?: string[]; treatments?: string[] }
/** The declarations that fit every choice */
export const filtered = <T extends Row>(rows: T[], f: Filter) =>
  rows.filter(
    r =>
      (!f.regime || r.regime === f.regime) &&
      (!f.procedure || r.procedure === f.procedure) &&
      (!f.purpose || !!r.purposes?.includes(f.purpose)) &&
      (!f.treatment || !!r.treatments?.includes(f.treatment)),
  )
