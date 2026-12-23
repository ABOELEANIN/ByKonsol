// ENGINEERING HEALTH (/admin/engineering-health): what is measured, its target and how a value is judged. A measure without
// a value shows NOT MEASURED; no value is ever estimated.

/** One measured value, from the database (public.fn_engineering_health) or from the build (healthCode.ts). */
export type Measured = {
  key: string
  value: number | null
  n: number | null
  measured_at: string | null
  previous: number | null
  previous_on: string | null
  trend: number[] | null
}
type Unit = '' | '%' | 'ms' | 's' | 'MB' | 'h' | 'shift'
type Risk = 'HIGH' | 'MEDIUM' | 'LOW'
type Measure = {
  key: string
  name: string
  /** null: a number to know, without a right or wrong value */
  target: number | null
  best: 'high' | 'low'
  unit: Unit
  /** how serious it is when the target is missed or nothing is measured */
  risk: Risk
  source: string
  /** what happens about it while the target is not met */
  step: string
}
export type Row = Measure & Measured & { state: State }
export type State = 'ON TARGET' | 'NOT MEASURED' | 'INFORMATION' | Risk

const high = (key: string, name: string, target: number | null, unit: Unit, risk: Risk, source: string, step: string) =>
  ({ key, name, target, best: 'high', unit, risk, source, step }) as const
const low = (key: string, name: string, target: number | null, unit: Unit, risk: Risk, source: string, step: string) =>
  ({ key, name, target, best: 'low', unit, risk, source, step }) as const

const PLANNED = 'Planned'
const BUSY = 'In progress'
const OWNER = 'Needs a decision of the owner'
const LOOK = 'Look into it'
const USE = 'Measured as soon as it is used'

const SCORECARD = 'Scorecard of the engineering programme'
const TOOLS = 'Checks of the source code'
const TESTS = 'Automated tests'
const PEOPLE = 'Browsers of signed-in people, 7 days'
const NIGHT = 'Nightly database statistics'
const DATABASE = 'Database, now'
const NOTHING = 'No source is connected'

export const SECTIONS: { title: string; measures: Measure[] }[] = [
  {
    title: 'EXECUTIVE SCORE',
    measures: [
      high('score.total', 'Verified score out of 100', 100, '', 'HIGH', SCORECARD, BUSY),
      high('score.met', 'Criteria met in full', 100, '%', 'MEDIUM', SCORECARD, BUSY),
    ],
  },
  {
    title: 'AVAILABILITY',
    measures: [
      high('uptime.pct', 'Sign-in page answers, 7 days', 99.9, '%', 'HIGH', 'Request every 5 minutes', LOOK),
      high(
        'jobs.pct',
        'Background jobs that succeed, 24 hours',
        99.5,
        '%',
        'HIGH',
        'Job history of the database',
        LOOK,
      ),
    ],
  },
  {
    title: 'REAL-USER PERFORMANCE',
    measures: [
      low('web.lcp', 'Main content shown, 3 of 4 visits within', 2500, 's', 'MEDIUM', PEOPLE, PLANNED),
      low('web.inp', 'Answer to a click, 3 of 4 within', 200, 'ms', 'MEDIUM', PEOPLE, PLANNED),
      low('web.cls', 'Layout shift, 3 of 4 visits within', 100, 'shift', 'LOW', PEOPLE, PLANNED),
    ],
  },
  {
    title: 'API RESPONSE TIMES',
    measures: [
      low('api.p75', 'Server calls, 3 of 4 within', 1000, 'ms', 'MEDIUM', PEOPLE, PLANNED),
      high('api.good', 'Server calls answered within 1 second', 95, '%', 'MEDIUM', PEOPLE, PLANNED),
    ],
  },
  {
    title: 'DATABASE PERFORMANCE',
    measures: [
      low('db.avg', 'Average time of a database call, last day', 100, 'ms', 'MEDIUM', NIGHT, PLANNED),
      low('db.slow', 'Database calls slower than 1 second on average', 0, '', 'MEDIUM', NIGHT, PLANNED),
      high('db.cache', 'Data read from memory', 99, '%', 'LOW', DATABASE, LOOK),
    ],
  },
  {
    title: 'INFRASTRUCTURE UTILIZATION',
    measures: [
      low('infra.db_mb', 'Size of the database', 500, 'MB', 'HIGH', DATABASE, OWNER),
      low('infra.connections', 'Database connections in use', 80, '%', 'HIGH', DATABASE, LOOK),
      low('infra.files_mb', 'Size of the stored files', 1000, 'MB', 'MEDIUM', DATABASE, OWNER),
      low('infra.cpu', 'Processor and memory of the database server', 80, '%', 'LOW', NOTHING, OWNER),
    ],
  },
  {
    title: 'SECURITY CONTROL STATUS',
    measures: [
      high('sec.met', 'Security criteria met in full', 100, '%', 'HIGH', SCORECARD, BUSY),
      low('sec.open_tables', 'Tables that people can read without row rules', 0, '', 'HIGH', DATABASE, LOOK),
      low(
        'sec.admins',
        'Portal admins without two-factor sign-in',
        0,
        '',
        'HIGH',
        DATABASE,
        'Asked for at their next sign-in',
      ),
      low('sec.outside', 'Open findings of an independent assessment', 0, '', 'MEDIUM', NOTHING, OWNER),
    ],
  },
  {
    title: 'CODE QUALITY',
    measures: [
      low('code.large', 'Functions over 300 lines', 0, '', 'MEDIUM', TOOLS, BUSY),
      low('code.complex', 'Functions with more than 10 decisions', 0, '', 'MEDIUM', TOOLS, BUSY),
      low('code.duplicate', 'Duplicated code', 2, '%', 'LOW', TOOLS, PLANNED),
    ],
  },
  {
    title: 'TECHNICAL DEBT',
    measures: [
      low('debt.high', 'Open debt items of high priority', 0, '', 'HIGH', 'Technical debt register', BUSY),
      low('debt.open', 'Open debt items', 0, '', 'MEDIUM', 'Technical debt register', BUSY),
    ],
  },
  {
    title: 'AUTOMATED TEST COVERAGE',
    measures: [
      high('test.lines', 'Lines reached by unit tests', 90, '%', 'HIGH', TESTS, PLANNED),
      high('test.branches', 'Branches reached by unit tests', 85, '%', 'MEDIUM', TESTS, PLANNED),
      high('test.mutation', 'Planted mistakes noticed in the main rules', 80, '%', 'MEDIUM', TESTS, PLANNED),
    ],
  },
  {
    title: 'RELEASES AND DEPLOYMENTS',
    measures: [
      high('release.count', 'Releases, 7 days', null, '', 'LOW', 'Release log', ''),
      low('release.failed', 'Releases that had to be taken back', 5, '%', 'LOW', NOTHING, PLANNED),
    ],
  },
  {
    title: 'INTEGRATION HEALTH',
    measures: [
      low('int.links', 'Switched-on data connections that do not answer', 0, '', 'MEDIUM', DATABASE, USE),
      low(
        'int.calls',
        'Failed calls to other services, last hours',
        1,
        '%',
        'MEDIUM',
        'Outgoing calls of the database',
        LOOK,
      ),
      low('int.mailboxes', 'Mailboxes with a connection error', 0, '', 'MEDIUM', DATABASE, USE),
    ],
  },
  {
    title: 'FAILED BUSINESS TRANSACTIONS',
    measures: [
      low('tx.errors', 'Errors of the app, 7 days', 0, '', 'HIGH', 'Error log of the app', LOOK),
      low('tx.emails', 'E-mails that failed, 7 days', 0, '', 'HIGH', DATABASE, USE),
      low('tx.whatsapp', 'WhatsApp messages that failed, 7 days', 0, '', 'MEDIUM', DATABASE, USE),
    ],
  },
  {
    title: 'BACKUP AND RESTORE',
    measures: [
      low('backup.age', 'Hours since the last backup before a release', 24, 'h', 'HIGH', 'Release log', LOOK),
      high('backup.pct', 'Backups that succeed, 30 days', 100, '%', 'HIGH', 'Release log', LOOK),
      high('backup.restored', 'Tables that came back in the last restore test', 100, '%', 'HIGH', TESTS, PLANNED),
      low('backup.minutes', 'Minutes until the service is back after a disaster', 60, '', 'HIGH', NOTHING, PLANNED),
    ],
  },
  {
    title: 'RESOURCES PER ORGANIZATION',
    measures: [
      high('tenant.active', 'Organizations that changed data, 7 days', null, '', 'LOW', 'Change log', ''),
      high('tenant.changes', 'Changes by all organizations, 7 days', null, '', 'LOW', 'Change log', ''),
      low('tenant.largest', 'Share of the busiest organization', null, '%', 'LOW', 'Change log', ''),
      low('tenant.cpu', 'Computing time per organization', null, 's', 'LOW', NOTHING, PLANNED),
    ],
  },
  {
    title: 'INFRASTRUCTURE COST',
    measures: [low('cost.month', 'Cost of this month', null, '', 'LOW', NOTHING, OWNER)],
  },
]

/** Where a value stands against its target. */
export function stateOf(m: Pick<Measure, 'target' | 'best' | 'risk'>, value: number | null | undefined): State {
  if (value == null) return 'NOT MEASURED'
  if (m.target == null) return 'INFORMATION'
  return (m.best === 'high' ? value >= m.target : value <= m.target) ? 'ON TARGET' : m.risk
}

/** Every measure of every section, with its value where there is one. */
export function healthRows(measured: Measured[]): { title: string; rows: Row[] }[] {
  const none = { value: null, n: null, measured_at: null, previous: null, previous_on: null, trend: null }
  return SECTIONS.map(s => ({
    title: s.title,
    rows: s.measures.map(m => {
      const found = measured.find(x => x.key === m.key)
      return { ...none, ...found, ...m, state: stateOf(m, found?.value) }
    }),
  }))
}

const ORDER: State[] = ['HIGH', 'MEDIUM', 'LOW', 'NOT MEASURED', 'ON TARGET', 'INFORMATION']
/** The most serious state in a section, for the overview. */
export const worstOf = (rows: Row[]): State => ORDER.find(s => rows.some(r => r.state === s)) ?? 'NOT MEASURED'
export const countOf = (rows: Row[], states: State[]) => rows.filter(r => states.includes(r.state)).length

/** 2500 ms as "2.50 s", a layout shift of 100 as "0.10", 99.95 % as "99.95%". */
export function healthText(unit: Unit, value: number | null): string {
  if (value == null) return '—'
  if (unit === 's') return `${(value / 1000).toFixed(2)} s`
  if (unit === 'shift') return (value / 1000).toFixed(2)
  const n = value.toLocaleString('en-US', { maximumFractionDigits: 2 })
  return unit === '%' ? `${n}%` : unit ? `${n} ${unit}` : n
}

/** The points of a small line, 0 to 100 wide and 0 to 20 high; empty with fewer than two values. */
export function trendLine(values: (number | null)[]): string {
  const v = values.filter(x => x != null)
  if (v.length < 2) return ''
  const min = Math.min(...v)
  const span = Math.max(...v) - min
  return v
    .map((x, i) => `${Math.round((i * 100) / (v.length - 1))},${span ? Math.round(18 - ((x - min) / span) * 16) : 10}`)
    .join(' ')
}
