// Mutation test of the business rules in the database: puts one deliberate mistake at a time into a rule (a function), runs the
// business-process tests and sees whether a test notices. A mistake that nobody notices shows a rule without a test.
// Usage: npm run test:mutation:db [-- schema.function ...]   Needs rebuild.sh first; works on copies, on this machine only.
// The rules, and the share that has to be noticed, are in tests/db/mutation.json. See tests/db/README.md.
import { execFile, execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'

const host = process.env.PGHOST || 'localhost'
if (!/^(localhost|127\.0\.0\.1|::1|\/.*)$/.test(host)) throw new Error(`Refusing: PGHOST is ${host}, not this machine`)

const { functions, tests, atLeast } = JSON.parse(readFileSync('tests/db/mutation.json', 'utf8'))
const chosen = process.argv.slice(2)
const names = chosen.length ? chosen : functions
const SOURCE = process.env.DB || 'bykonsol_test'
const WORKERS = Number(process.env.WORKERS) || Math.max(1, availableParallelism() - 1)
const psqlArgs = (db, args) => ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', db, ...args]
const psql = (db, ...args) => execFileSync('psql', psqlArgs(db, args), { encoding: 'utf8' })
const psqlLater = (db, ...args) =>
  new Promise((done, failed) => {
    const env = { ...process.env, PGOPTIONS: '-c statement_timeout=20s -c client_min_messages=error' }
    execFile('psql', psqlArgs(db, args), { env, maxBuffer: 1e8 }, (e, out, err) =>
      e ? failed(new Error(String(err).split('\n')[0])) : done(out),
    )
  })

// What is written, and the mistakes made of it
const MISTAKES = [
  [/<>|!=/g, ['=']],
  [/<=/g, ['<']],
  [/>=/g, ['>']],
  [/(?<![:<>!=])=(?![=>])/g, ['<>']],
  [/(?<![-=<>])>(?![>=])/g, ['>=']],
  [/(?<![<@])<(?![<=>@])/g, ['<=']],
  [/(?<=\s)\+(?=\s)/g, ['-']],
  [/(?<=\s)-(?=\s)/g, ['+']],
  [/(?<=\s)\*(?=\s)/g, ['/']],
  [/(?<=\s)\/(?=\s)/g, ['*']],
  [/\band\b/gi, ['or']],
  [/\bor\b(?! replace)/gi, ['and']],
  [/\bis not null\b/gi, ['is null']],
  [/\bis null\b/gi, ['is not null']],
  [/\bnot (exists|in)\b/gi, ['$1']],
  [/(?<!not )\bexists\b/gi, ['not exists']],
  [/\bif not (?!exists)/gi, ['if ']],
  [/\bis distinct from\b/gi, ['is not distinct from']],
  [/\btrue\b/gi, ['false']],
  [/\bfalse\b/gi, ['true']],
  [/\braise exception [^;]*;/gi, ['null;']],
]

/** The same text with spaces instead of what stands between quotes or in a comment, so that places stay the same */
const codeOnly = text => text.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'/g, m => m.replace(/[^\n]/g, ' '))

function mutantsOf(name) {
  const texts = JSON.parse(
    psql(
      SOURCE,
      '-c',
      `select coalesce(json_agg(pg_get_functiondef(p.oid)), '[]') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname || '.' || p.proname = '${name.replace(/'/g, "''")}'`,
    ),
  )
  if (!texts.length) throw new Error(`No function ${name}`)
  return texts.flatMap(text => {
    const start = text.indexOf('$function$')
    const code = ' '.repeat(start) + codeOnly(text.slice(start))
    return MISTAKES.flatMap(([find, replacements]) =>
      [...code.matchAll(find)].flatMap(m => {
        const whole = text.slice(m.index, m.index + m[0].length)
        return replacements.map(r => {
          const wrong = r.includes('$1') ? r.replace('$1', m[1]) : r
          return {
            name,
            line: text.slice(0, m.index).split('\n').length,
            was: whole.slice(0, 80),
            became: wrong,
            around: text.slice(Math.max(0, m.index - 50), m.index + 50).replace(/\s+/g, ' '),
            sql: text.slice(0, m.index) + wrong + text.slice(m.index + m[0].length),
          }
        })
      }),
    )
  })
}

/** Runs the process tests on a fresh copy; answers how many checks passed and the first thing that went wrong */
async function run(copy, sql) {
  await psqlLater(
    'postgres',
    '-c',
    `drop database if exists "${copy}" with (force)`,
    '-c',
    `create database "${copy}" template "${SOURCE}"`,
  )
  if (sql) {
    try {
      await psqlLater(copy, '-c', sql)
    } catch (e) {
      return { invalid: e.message }
    }
  }
  try {
    for (const f of tests) await psqlLater(copy, '-o', '/dev/null', '-f', `tests/db/process/${f}.sql`)
    const [passed, first] = (
      await psqlLater(
        copy,
        '-c',
        `select count(*) filter (where ok) || '|' || coalesce(min(area || ': ' || what) filter (where not ok), '') from t.checks`,
      )
    )
      .trim()
      .split('|')
    return { passed: Number(passed), wrong: first }
  } catch (e) {
    return { passed: 0, wrong: e.message }
  }
}

const mutants = names.flatMap(mutantsOf)
const good = await run(`${SOURCE}_mut0`, null)
if (good.wrong) throw new Error(`The tests fail without a mistake: ${good.wrong}`)
console.log(`${mutants.length} mistakes in ${names.length} rules, ${good.passed} checks, ${WORKERS} at a time`)

const queue = [...mutants]
await Promise.all(
  Array.from({ length: WORKERS }, async (_, i) => {
    const copy = `${SOURCE}_mut${i}`
    for (let m = queue.shift(); m; m = queue.shift()) {
      const r = await run(copy, m.sql)
      m.result = r.invalid ? 'invalid' : r.wrong || r.passed !== good.passed ? 'noticed' : 'missed'
      m.by = r.invalid || r.wrong
    }
    await psqlLater('postgres', '-c', `drop database if exists "${copy}" with (force)`)
  }),
)

const real = mutants.filter(m => m.result !== 'invalid')
const share = list =>
  Math.round((1000 * list.filter(m => m.result === 'noticed').length) / Math.max(1, list.length)) / 10
for (const name of names) {
  const mine = real.filter(m => m.name === name)
  console.log(`${name}: ${share(mine)}% of ${mine.length}`)
  for (const m of mine.filter(x => x.result === 'missed'))
    console.log(`   line ${m.line}: ${m.was} -> ${m.became}   ...${m.around}...`)
}
mkdirSync('reports', { recursive: true })
writeFileSync(
  'reports/mutation-db.json',
  JSON.stringify(
    mutants.map(({ sql: _sql, ...m }) => m),
    null,
    1,
  ),
)
console.log(
  `Noticed: ${share(real)}% of ${real.length} mistakes (${mutants.length - real.length} were not valid SQL). Agreed: ${atLeast}%.`,
)
process.exit(!chosen.length && share(real) < atLeast ? 1 : 0)
