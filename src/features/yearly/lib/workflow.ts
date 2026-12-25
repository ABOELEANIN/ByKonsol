// The 33 steps of a fiscal year with customs. Each is found where it really happened: in the periods, the report, the
// settlements or a step that a person wrote down. Nothing counts as done because something after it was done.
import type { Step, Year } from './yearly'

export type Done = 'YES' | 'NO' | 'PARTLY'
type WorkStep = { nr: number; label: string; done: Done; by?: string; step?: string }

/** What a person writes down about the current report */
export const WRITTEN: { value: string; label: string; paper?: boolean }[] = [
  { value: 'INVESTIGATION', label: 'Technical investigation' },
  { value: 'PRODUCTION_REVIEW', label: 'Production review' },
  { value: 'INVENTORY_REVIEW', label: 'Inventory review' },
  { value: 'ICA_EVIDENCE', label: 'Evidence of the Industrial Control Authority checked' },
  { value: 'CUSTOMS_REVIEW', label: 'Review by the customs department' },
  { value: 'FINANCE_REVIEW', label: 'Review by Finance' },
  { value: 'APPROVAL', label: 'Approval by management' },
  { value: 'SUBMITTED', label: 'Report sent to customs', paper: true },
  { value: 'ACKNOWLEDGED', label: 'Receipt confirmed by customs', paper: true },
  { value: 'EXAMINED', label: 'Examined by customs', paper: true },
  { value: 'EVIDENCE_GIVEN', label: 'More evidence given', paper: true },
  { value: 'ASSESSED', label: 'Assessment of customs received', paper: true },
  { value: 'GUARANTEE_ADJUSTED', label: 'Guarantee adjusted', paper: true },
  { value: 'FINANCE_ACKNOWLEDGED', label: 'Confirmed by Finance' },
  { value: 'POSTING_CHECKED', label: 'Entries in the books checked' },
  { value: 'CUSTOMS_CLOSED', label: 'Closed by customs', paper: true },
]

const yes = (is: boolean): Done => (is ? 'YES' : 'NO')
const share = (some: number, all: number): Done => (all && some === all ? 'YES' : some ? 'PARTLY' : 'NO')
const current = (y: Year) => y.reports.find(r => r.status === 'CURRENT')
/** The step as it counts now, not one that was taken back */
const stepOf = (y: Year, step: string): Step | undefined =>
  current(y)?.steps.findLast(s => s.step === step && !s.undone_why)

export function workflow(y: Year, today: string): WorkStep[] {
  const { all, open, assessed, authorised, adjusted, informed } = y.settlements
  const report = current(y)
  const months = y.periods.filter(p => p.kind === 'MONTH')
  const locked = share(months.filter(p => p.locked_on).length, months.length)
  const written = (step: string): Omit<WorkStep, 'nr'> => {
    const s = stepOf(y, step)
    const label = WRITTEN.find(w => w.value === step)?.label ?? step
    return { step, label, done: yes(!!s), by: s && [s.done_on, s.reference, s.by].filter(Boolean).join(' · ') }
  }
  const plain = (label: string, done: Done, by?: string) => ({ label, done, by })
  const list: Omit<WorkStep, 'nr'>[] = [
    plain('Fiscal year opened', 'YES', y.starts_on),
    plain('Production and movements written down', report ? 'YES' : yes(today > y.starts_on)),
    plain('Every month reconciled and closed', locked),
    plain('Differences found', yes(!!report)),
    written('INVESTIGATION'),
    plain('Fiscal year ended', yes(today > y.ends_on), y.ends_on),
    plain(
      'Yearly reconciliation prepared',
      yes(!!report),
      report && [report.day, report.by].filter(Boolean).join(' · '),
    ),
    ...['PRODUCTION_REVIEW', 'INVENTORY_REVIEW', 'ICA_EVIDENCE', 'CUSTOMS_REVIEW', 'FINANCE_REVIEW', 'APPROVAL'].map(
      written,
    ),
    plain('Report to customs prepared', yes(!!stepOf(y, 'APPROVAL'))),
    ...['SUBMITTED', 'ACKNOWLEDGED', 'EXAMINED', 'EVIDENCE_GIVEN', 'ASSESSED'].map(written),
    plain('Duty that is due determined', yes(all > 0)),
    plain('Additional monthly charge calculated', yes(all > 0)),
    plain('VAT on the monthly charge calculated', yes(all > 0)),
    plain('Assessment accepted or disputed', share(assessed, all)),
    plain('Settlement allowed', share(authorised, all)),
    plain('Payment written down', share(all - open, all)),
    written('GUARANTEE_ADJUSTED'),
    plain('Landed cost of the import lines adjusted', share(adjusted, all)),
    plain('Report of the landed cost before and after', share(adjusted, all)),
    plain('Finance informed', share(informed, all)),
    ...['FINANCE_ACKNOWLEDGED', 'POSTING_CHECKED', 'CUSTOMS_CLOSED'].map(written),
    plain('Fiscal year closed', yes(y.status === 'CLOSED')),
  ]
  return list.map((s, i) => ({ nr: i + 1, ...s }))
}
