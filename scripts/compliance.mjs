#!/usr/bin/env node
// Compliance Tests from the command line: builds a throw-away database, puts the tests on it, runs them, checks the report itself, and writes the
// evidence to a folder. Exit code 1 when the release gate stays closed. See tests/db/README.md, "Compliance tests".
//   npm run compliance                               builds the database from this repository first (some minutes)
//   npm run compliance -- --from <database>          starts from a copy of a database that is built already
//   npm run compliance -- --module EZN | --scenario P01-P30 | --test P05
//   npm run compliance -- --out <folder>             default: reports/compliance
//   npm run compliance -- --kit                      prints the SQL of the tests in one piece, for `npm run db:sql -- test -`
//   npm run compliance -- --mismatch                 changes one expected figure by a cent first: the gate must close (exit code 1)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const root = join(fileURLToPath(import.meta.url), '../..')
const dir = join(root, 'tests/db/compliance')
const { values: o } = parseArgs({
  options: {
    ...{ from: { type: 'string' }, module: { type: 'string' }, scenario: { type: 'string' }, test: { type: 'string' } },
    ...{
      out: { type: 'string', default: 'reports/compliance' },
      kit: { type: 'boolean' },
      mismatch: { type: 'boolean' },
    },
  },
})
const stop = why => {
  console.error(why)
  process.exit(2)
}

const files = readdirSync(dir)
  .filter(f => f.endsWith('.sql'))
  .sort()
const source = files.map(f => readFileSync(join(dir, f), 'utf8')).join('\n')
const digest = createHash('sha256').update(source).digest('hex').slice(0, 16)
const kit = () => {
  const sql = source.replaceAll(":'digest'", `'${digest}'`)
  if (!o.mismatch) return sql
  // F02 expects 2,016.00; with one cent more the run has to fail in sight of everybody
  const changed = sql.replace('"charge": 2016}', '"charge": 2016.01}')
  return changed === sql ? stop('The figure of F02 is not where it was') : changed
}
if (o.kit) {
  process.stdout.write(kit())
  process.exit(0)
}

const host = process.env.PGHOST ?? 'localhost'
if (!/^(localhost|127\.0\.0\.1|::1|\/.*)$/.test(host))
  stop(`Refusing: PGHOST is ${host}. This builds and drops a database, on this machine only.`)
const NAME = 'compliance_tests'
const psql = (db, sql) =>
  execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', db, '-f', '-'], {
    ...{ input: sql, encoding: 'utf8', maxBuffer: 1 << 28 },
    env: { ...process.env, PGOPTIONS: '-c client_min_messages=warning' },
  }).trim()
const quoted = v => (v == null ? 'null' : `'${String(v).replaceAll("'", "''")}'`)

if (o.from)
  psql(
    'postgres',
    `drop database if exists "${NAME}";\ncreate database "${NAME}" template "${o.from.replaceAll('"', '')}";`,
  )
else execFileSync(join(root, 'scripts/db/rebuild.sh'), [NAME], { stdio: ['ignore', 'inherit', 'inherit'] })
psql(NAME, kit())

const [kind, what] = o.module
  ? ['MODULE', o.module]
  : o.scenario
    ? ['SCENARIO', o.scenario]
    : o.test
      ? ['TEST', o.test]
      : ['ALL', null]
const id = psql(NAME, `select ops.fn_compliance_ask(${quoted(kind)}, ${quoted(what)}, 'THROW-AWAY');`)
psql(NAME, 'call qa.work();')
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim() !== ''
psql(
  NAME,
  `update ops.compliance_run set versions = versions || jsonb_build_object('commit', ${quoted(commit + (dirty ? ' with changes' : ''))}) where id = ${quoted(id)};`,
)
const pack = JSON.parse(psql(NAME, `select ops.fn_compliance_pack(${quoted(id)});`))

const out = resolve(root, o.out)
mkdirSync(out, { recursive: true })
const cell = v => `"${String(v ?? '').replaceAll('"', '""')}"`
const text = v => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v)
const lines = pack.results.flatMap(r =>
  r.steps.flatMap(s =>
    Object.entries(s.expected).map(([field, want]) => [
      r.test_id,
      r.test.module,
      r.test.rule_id,
      r.status,
      s.n,
      s.actor,
      s.action,
      field,
      text(want),
      text(s.actual[field]),
    ]),
  ),
)
const heads = ['test', 'module', 'rule', 'outcome', 'step', 'actor', 'action', 'field', 'expected', 'actual']
writeFileSync(join(out, 'evidence.json'), JSON.stringify(pack, null, 1))
writeFileSync(join(out, 'evidence.csv'), `\uFEFF${[heads, ...lines].map(l => l.map(cell).join(',')).join('\r\n')}\r\n`)

const count = s => pack.results.filter(r => r.status === s).length
const bad = pack.results.filter(r => r.status !== 'VERIFIED PASS')
for (const r of bad)
  console.log(
    `${r.test_id} ${r.status}: ${r.test.title}. ${
      r.blocked_why ??
      r.steps
        .filter(s => !s.ok)
        .map(s => s.action)
        .join('; ')
    }`,
  )
console.log(
  `${pack.results.length} tests: ${count('VERIFIED PASS')} passed, ${count('VERIFIED FAIL')} failed, ${count('BLOCKED')} not carried out.`,
)
console.log(
  `Check of the report with planted mistakes: ${pack.run.self_test.filter(p => p.ok).length} of ${pack.run.self_test.length}.`,
)
// a part of the list is good when all of it is good; only the whole list opens the gate of a release
const good = kind === 'ALL' ? pack.run.gate.open : !bad.length && pack.run.self_test.every(p => p.ok)
console.log(
  `${good ? 'GOOD' : 'NOT GOOD'}. Evidence: ${o.out}/evidence.json and evidence.csv, tests ${digest}, commit ${commit.slice(0, 8)}.`,
)
process.exit(good ? 0 : 1)
