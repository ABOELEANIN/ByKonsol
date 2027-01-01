// How long the customs pages and the yearly report take for one person, on the factory year of 02_customs.sql.
// Usage: node tests/db/load/customs.mjs <database>
import { execFileSync } from 'node:child_process'

const RUNS = 5
const asked = {
  'Claims and guarantees': 'public.fn_rcv_home()',
  'Fiscal years': 'public.fn_fyr_home()',
  Settlements: 'public.fn_stl_home()',
  'Imports in custody': 'public.fn_cmp_icd_home(null)',
  Obligations: 'public.fn_obl_home()',
  'Industrial development': 'public.fn_ida_home()',
  'Industrial control': 'public.fn_ica_home()',
  Zones: 'public.fn_zone_home()',
  'Economic zones': 'public.fn_ez_home()',
  'Control tower': 'public.fn_tower_home()',
  'Material trace': "public.fn_trace_home('LD-7')",
  'Landed cost adjustments': 'public.fn_lca_home()',
  'Order lines on their way': 'public.fn_lines_report()',
  'Work in the background': 'public.fn_jobs_home()',
  'Customs finance': 'public.fn_finance_home()',
  'Key figures': "public.fn_key_figures('2016-01-01', '2016-12-31')",
  'Customs reports': "public.fn_customs_report('DAILY_IMPORT', '2016-01-01', '2016-12-31')",
  'Open steps': 'public.fn_open_steps()',
  'Rows of the whole year': "public.fn_fyr_rows('2016-01-01', '2016-12-31')",
}
const sql = [
  "set role authenticated; select t.as_person('manager');",
  ...Object.values(asked).flatMap(call => [
    ...Array.from({ length: RUNS }, () => `explain (analyze, summary, format json) select length(${call}::text);`),
  ]),
  `begin; explain (analyze, summary, format json) select public.fn_fyr_report_make(t.yr('2016')); rollback;`,
].join('\n')
const out = execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', process.argv[2]], {
  input: sql,
  maxBuffer: 1e9,
}).toString()
const times = [...out.matchAll(/"Execution Time": ([\d.]+)/g)].map(m => Number(m[1]))
const names = Object.keys(asked)
if (times.length !== names.length * RUNS + 1)
  throw new Error(`${times.length} answers instead of ${names.length * RUNS + 1}`)
console.log(`One person, ${RUNS} times each: the middle and the slowest, in milliseconds`)
names.forEach((name, i) => {
  const mine = times.slice(i * RUNS, (i + 1) * RUNS).toSorted((a, b) => a - b)
  console.log(`  ${name.padEnd(34)} ${mine[RUNS >> 1].toFixed(0).padStart(6)} ${mine.at(-1).toFixed(0).padStart(6)}`)
})
console.log(`  ${'The report of that year is made'.padEnd(34)} ${times.at(-1).toFixed(0).padStart(6)}`)

// The same report in the background: how long each step holds a connection, and that it is the same report
const run = input =>
  execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', process.argv[2]], { input, maxBuffer: 1e9 })
    .toString()
    .trim()
const asManager = "set role authenticated; select t.as_person('manager');"
run(
  `${asManager} select t.do(t.rpc('fn_fyr_report_ask', jsonb_build_object('year', t.yr('2016'), 'background', true)));`,
)
const steps = []
for (let said = 'begun'; said && steps.length < 100;) {
  const start = performance.now()
  said = run('select coalesce(cst.fn_year_work(), $$$$)')
  if (said) steps.push(`${said} ${Math.round(performance.now() - start)}`)
}
console.log(`  In the background, step by step: ${steps.join(', ')}`)
