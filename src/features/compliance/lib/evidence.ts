// What the page COMPLIANCE TESTS knows about tests, runs and results, and how two figures are compared for the reader.
export type Status = 'VERIFIED PASS' | 'VERIFIED FAIL' | 'BLOCKED'
type Fields = Record<string, unknown>
export type Step = {
  n: number
  actor: string
  action: string
  channel: string
  expected: Fields
  actual: Fields
  ok: boolean
  records: unknown
}
export type Test = {
  id: string
  module: string
  rule_id: string
  requirement: string
  scenario: string
  title: string
  purpose: string
  inputs: string
  owner: string
  severity: string
  earlier: string | null
  source: string
  kit: string
}
type Last = { status: Status; at: string; run_no: number; run_id: string }
export type ListedTest = Test & { last: Last | null }
export type Rule = {
  id: string
  module: string
  title: string
  formula: string
  rounding: string
  source: string
  valid_from: string
  decides: string
  movements: string
  depends_on: string[]
  not_covered: string
  tests: string[]
}
export type Gate = { open: boolean; why: { code: string; count: number | null }[] }
export type Run = {
  id: string
  run_no: number
  place: string
  kind: string
  what: string | null
  status: 'QUEUED' | 'RUNNING' | 'DONE' | 'STOPPED'
  asked_name: string
  asked_at: string
  started_at: string | null
  finished_at: string | null
  taken_up: number
  versions: Record<string, string>
  gate: Gate | null
  review: string | null
  reviewed_name: string | null
  reviewed_at: string | null
  review_note: string | null
  mine: boolean
  tests: number
  passed: number
  failed: number
  blocked: number
  modules: string[]
}
export type Result = {
  test_id: string
  test: Test
  status: Status
  blocked_why: string | null
  steps: Step[]
  ms: number
  at: string
}
type Probe = { id: string; title: string; expected: string; actual: string; ok: boolean }
export type FullRun = Run & { self_test: Probe[] | null; asked_for: string[]; results: Result[] }
export type Defect = {
  id: string
  defect_no: number
  test_id: string
  title: string | null
  severity: string
  status: 'OPEN' | 'RETESTED' | 'CLOSED'
  found_no: number
  found_at: string
  retest_no: number | null
  cause: string | null
  change: string | null
  responsible: string | null
  closed_name: string | null
  closed_at: string | null
}
export type HistoryLine = {
  id: number
  at: string
  person: string
  what: string
  note: string | null
  run_no: number | null
}
export type Person = { id: string; name: string | null; rights: string[] }
export type Home = {
  barred: 'LIVE' | 'NO_KIT' | null
  may: { run: boolean; reset: boolean; review: boolean; give: boolean }
  tests: ListedTest[]
  rules: Rule[]
  runs: Run[]
  defects: Defect[]
  events: HistoryLine[]
  people: Person[]
}

/** A value as it is shown and exported: 1600, true, a list as text */
export const shown = (v: unknown): string => (v == null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))

type Compared = { field: string; expected: unknown; actual: unknown; same: boolean; difference: string }
/** Expected against actual, field by field; a number shows how far it is off, everything that was not expected is left out */
export function compared(s: Pick<Step, 'expected' | 'actual'>): Compared[] {
  return Object.entries(s.expected).map(([field, expected]) => {
    const actual = s.actual[field]
    const numbers = typeof expected === 'number' && typeof actual === 'number'
    const same = numbers ? expected === actual : JSON.stringify(expected) === JSON.stringify(actual)
    // through 10 decimals, so that 0.1 + 0.2 shows no difference that is not there
    const off = numbers ? String(Number((actual - expected).toFixed(10))) : same ? '0' : 'DIFFERENT'
    return { field, expected, actual, same, difference: off }
  })
}
/** What was read back beside the expected fields: messages, codes, records */
export const besides = (s: Step): [string, unknown][] =>
  Object.entries(s.actual).filter(([k, v]) => !(k in s.expected) && v != null)

export const OUTCOME: Record<Status, string> = {
  'VERIFIED PASS': 'Every expected figure and decision was read back as it should be.',
  'VERIFIED FAIL': 'At least one step gave something else than expected. This blocks a release.',
  BLOCKED: 'The test could not be carried out, so it proves nothing. This blocks a release.',
}
export const GATE: Record<string, string> = {
  NOT_FINISHED: 'The run is not finished',
  FAILED: 'Tests failed',
  BLOCKED: 'Tests could not be carried out',
  NOT_RUN: 'Tests of the list were not part of this run',
  REPORT_NOT_PROVEN: 'The check of the report itself did not notice a planted mistake',
}

export type Filter = { module: string; rule: string; scenario: string; status: string; words: string; from: string }
export const NO_FILTER: Filter = { module: '', rule: '', scenario: '', status: '', words: '', from: '' }
type Line = { test: Test; status: Status | 'NOT RUN'; at: string | null }
const has = (chosen: string, value: string) => !chosen || chosen === value
export const fits =
  (f: Filter) =>
  ({ test, status, at }: Line): boolean =>
    [has(f.module, test.module), has(f.rule, test.rule_id), has(f.scenario, test.scenario)].every(Boolean) &&
    has(f.status, status) &&
    (!f.from || (at ?? '') >= f.from) &&
    `${test.id} ${test.title}`.toLowerCase().includes(f.words.trim().toLowerCase())

/** The choices of one filter, in the order of the list */
export const choices = (tests: Test[], key: 'module' | 'rule_id' | 'scenario') => [...new Set(tests.map(t => t[key]))]

const at = (run: FullRun) => new Map(run.results.map(r => [r.test_id, r]))
type Change = { id: string; title: string; before: string; after: string; figures: string }
const figures = (r?: Result) => JSON.stringify(r?.steps.map(s => [s.action, compared(s)]) ?? [])
const status = (r?: Result) => r?.status ?? 'NOT RUN'
const changeOf = (id: string, was?: Result, is?: Result): Change => ({
  ...{ id, title: (is ?? was)?.test.title ?? '', before: status(was), after: status(is) },
  figures: was && is && figures(was) !== figures(is) ? 'OTHER FIGURES' : '—',
})
/** What is different between two runs: another outcome, or other figures with the same outcome */
export function changes(before: FullRun, after: FullRun): Change[] {
  const [a, b] = [at(before), at(after)]
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter(id => status(a.get(id)) !== status(b.get(id)) || figures(a.get(id)) !== figures(b.get(id)))
    .map(id => changeOf(id, a.get(id), b.get(id)))
}

type Cells = Record<string, string | number | boolean>
const NO_FIELD: Cells = { field: '', expected: '', actual: '', difference: '', same: '' }
const fieldCells = (s: Step): Cells[] =>
  compared(s).map(c => ({ ...c, expected: shown(c.expected), actual: shown(c.actual) }))
const stepCells = (s: Step): Cells[] => fieldCells(s).map(c => ({ step: s.n, actor: s.actor, action: s.action, ...c }))
/** One line for each compared field: for filters and for other programs */
export const flatRows = (run: FullRun, results: Result[]): Cells[] =>
  results.flatMap(r => {
    const { module, rule_id: rule, scenario, title } = r.test
    const head = { run: run.run_no, test: r.test_id, module, rule, scenario, title, outcome: r.status }
    const none = { step: '', actor: '', action: r.blocked_why ?? '', ...NO_FIELD }
    return (r.steps.length ? r.steps.flatMap(stepCells) : [none]).map(c => ({ ...head, ...c, at: r.at }))
  })
