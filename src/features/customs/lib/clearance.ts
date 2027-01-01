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
  { value: 'EXF', label: 'EXF · Permanent Export' },
  { value: 'EXT', label: 'EXT · Temporary Export' },
  { value: 'REX', label: 'REX · Re-export' },
  { value: 'EAD', label: 'EAD · Export against Temporary Admission' },
  { value: 'EDR', label: 'EDR · Export against Drawback' },
  { value: 'EFR', label: 'EFR · Export from Free Zone' },
  { value: 'EEZ', label: 'EEZ · Export from Economic Zone' },
]
/** cst.export_scenario: why goods leave when it is no normal sale of own goods (docs/adr/0099) */
export const SCENARIOS: Opt[] = [
  { value: 'ERT', label: 'ERT · Return to Foreign Supplier' },
  { value: 'ERP', label: 'ERP · Export for Repair' },
  { value: 'EPR', label: 'EPR · Export for Processing' },
  { value: 'ESM', label: 'ESM · Commercial Samples' },
  { value: 'EEX', label: 'EEX · Exhibition and Demonstration' },
  { value: 'ETP', label: 'ETP · Third-Party Export' },
]
/** What an export does for the duty of its materials */
export const EFFECTS: Record<string, string> = {
  SETTLES_TAD: 'It settles goods under temporary admission.',
  PROVES_DRW: 'It proves the export for a drawback.',
  MAY_GET_EDF: 'It may get export support.',
}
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

/** Imports and exports, as the menu names them */
export const WAYS: Opt[] = [
  { value: 'IMPORT', label: 'Import' },
  { value: 'EXPORT', label: 'Export' },
]
/** The way that an address asks for; empty for both */
export const wayAsked = (v?: string | string[]) => WAYS.find(w => w.value === v)?.value ?? ''

export type Filter = {
  way: string
  regime: string
  procedure: string
  scenario: string
  purpose: string
  treatment: string
}
export const NO_FILTER: Filter = { way: '', regime: '', procedure: '', scenario: '', purpose: '', treatment: '' }
/** Nothing chosen but the way that the address asks for */
export const filterFor = (way = ''): Filter => ({ ...NO_FILTER, way })
type Row = {
  direction?: string
  regime: string
  procedure?: string | null
  scenario?: string | null
  purposes?: string[]
  treatments?: string[]
}
const has = (chosen: string, values: (string | null | undefined)[]) => !chosen || values.includes(chosen)
/** Rows with the chosen procedure and export scenario, in the list of declarations and in the list of customs files */
export const ofExport = (r: Pick<Row, 'procedure' | 'scenario'>, f: Pick<Filter, 'procedure' | 'scenario'>) =>
  has(f.procedure, [r.procedure]) && has(f.scenario, [r.scenario])
/** The declarations that fit every choice */
export const filtered = <T extends Row>(rows: T[], f: Filter) =>
  rows.filter(
    r =>
      has(f.way, [r.direction]) &&
      has(f.regime, [r.regime]) &&
      ofExport(r, f) &&
      has(f.purpose, r.purposes ?? []) &&
      has(f.treatment, r.treatments ?? []),
  )
