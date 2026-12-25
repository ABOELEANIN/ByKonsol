// How long the customs pages and the yearly report take for one person, on the factory year of 02_customs.sql.
// Usage: node tests/db/load/customs.mjs <database>
import { execFileSync } from 'node:child_process'

const RUNS = 5
const asked = {
  'Claims and guarantees': 'public.fn_rcv_home()',
  'Fiscal years': 'public.fn_fyr_home()',
  Settlements: 'public.fn_stl_home()',
  Obligations: 'public.fn_obl_home()',
  'Industrial development': 'public.fn_ida_home()',
  'Industrial control': 'public.fn_ica_home()',
  Zones: 'public.fn_zone_home()',
  'Control tower': 'public.fn_tower_home()',
  'Material trace': "public.fn_trace_home('LD-7')",
  'Landed cost adjustments': 'public.fn_lca_home()',
  'Rows of a year with 500 imports': "public.fn_fyr_rows('2017-01-01', '2017-12-31')",
}
const sql = [
  "set role authenticated; select t.as_person('manager');",
  ...Object.values(asked).flatMap(call => [
    ...Array.from({ length: RUNS }, () => `explain (analyze, summary, format json) select length(${call}::text);`),
  ]),
  `begin; explain (analyze, summary, format json) select public.fn_fyr_report_make(t.yr('2017')); rollback;`,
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
