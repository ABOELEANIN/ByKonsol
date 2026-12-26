// The evidence block of one test in its fixed order, the same on the page, on paper and in Excel.
import { besides, compared, OUTCOME, shown, type Defect, type FullRun, type Result } from './evidence'

const TAKEN_BACK = 'Taken back after the test: no made-up record stays on the database'
const NONE = 'None needed'
/** Lines in the words of the app; all others are shown as they were recorded */
export const OWN_LINES = [TAKEN_BACK, NONE]
type Part = { head: string; lines: string[] }

const steps = (r: Result, line: (s: Result['steps'][number]) => string[]) =>
  r.steps.flatMap(s => line(s).map(x => `${s.n}. ${x}`))
const evidence = (run: FullRun, r: Result) => [
  [run.run_no, run.id, run.place, run.asked_name].join(' · '),
  [run.versions.commit, run.versions.kit, run.versions.rules, run.versions.migration].map(shown).join(' · '),
  [r.test.source, r.at, r.ms].join(' · '),
  TAKEN_BACK,
]
/** Number, weight, state, the runs that found and that cleared it, and in words what was wrong, what was changed and by whom */
const correction = (id: string, defects: Defect[]) =>
  defects
    .filter(d => d.test_id === id)
    .map(d =>
      [d.defect_no, d.severity, d.status, d.found_no, d.retest_no, d.cause, d.change, d.responsible]
        .filter(v => v != null)
        .join(' · '),
    )

export function blockOf(run: FullRun, r: Result, defects: Defect[]): Part[] {
  const t = r.test
  const defect = correction(r.test_id, defects)
  const fixed = defect.length ? defect : [NONE]
  const off = (s: Result['steps'][number]) => {
    const wrong = compared(s).filter(c => !c.same)
    return wrong.length ? wrong.map(c => `${c.field}: ${c.difference}`) : ['none']
  }
  return [
    { head: 'TEST', lines: [`${t.module}, ${t.requirement}, ${t.rule_id}, ${t.scenario}, ${t.owner}, ${t.kit}`] },
    { head: 'PURPOSE', lines: [t.purpose] },
    { head: 'DEMO INPUTS', lines: [t.inputs] },
    { head: 'STEPS', lines: steps(r, s => [`${s.actor}: ${s.action} (${s.channel})`]) },
    { head: 'EXPECTED', lines: steps(r, s => compared(s).map(c => `${c.field} = ${shown(c.expected)}`)) },
    {
      head: 'ACTUAL',
      lines: steps(r, s => [
        ...compared(s).map(c => `${c.field} = ${shown(c.actual)}`),
        ...besides(s).map(([k, v]) => `${k}: ${shown(v)}`),
      ]),
    },
    { head: 'DIFFERENCE', lines: steps(r, off) },
    { head: 'OUTCOME', lines: [r.status, OUTCOME[r.status], ...(r.blocked_why ? [r.blocked_why] : [])] },
    { head: 'EVIDENCE', lines: evidence(run, r) },
    { head: 'CORRECTION', lines: fixed.concat(t.earlier ?? []) },
  ]
}
