#!/usr/bin/env node
// Applies merged migration files to the live database, so that nobody has to confirm each one by hand.
// Run by the db-change workflow, see docs/deploy-lanes.md, "Database change". It stops before changing anything when
//   - a name is not a file of supabase/migrations,
//   - the thread does not hold the DB lane,
//   - a file rewrites or deletes data and there is no fresh backup,
//   - a file deletes data and OWNER_YES does not name the owner's message that allows it.
// Each file is one transaction, recorded in supabase_migrations.schema_migrations; a file that is already live is skipped.
// The log is public: an error shows only its code and line, never its text, which can quote a row or the address.
// Environment: DB_URL (secret), FILES (names, separated by spaces), THREAD (as in the lane), OWNER_YES (cmsg_..., optional).
// `apply-live.mjs --check <file>...` only says what a file does to data; it needs no database.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '../../supabase/migrations')
const stop = text => {
  console.log(`::error::${text}`)
  process.exit(1)
}

// What runs when the file is applied: without comments and without the bodies of functions, with or without DO blocks.
function runsNow(sql, withDo) {
  const parts = /'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\/|\$(\w*)\$[\s\S]*?\$\1\$/g
  return sql.replace(parts, (part, _tag, at) => {
    if (part[0] === "'") return withDo ? part : "''"
    const block = part[0] === '$' && /\bdo(\s+language\s+\w+)?\s*$/i.test(sql.slice(0, at))
    return withDo && block ? part.replace(/--[^\n]*/g, ' ') : ' '
  })
}
// "drop" of these takes no data with it
const NO_DATA =
  'function|procedure|routine|aggregate|trigger|event\\s+trigger|policy|index|view|constraint|rule|operator|not\\s+null|default|expression|identity|statistics'
const DELETES = [
  new RegExp(`\\bdrop\\s+(?!(${NO_DATA})\\b)`, 'i'),
  /\bdelete\s+from\b/i,
  /\btruncate\b(?!\s*(,|on\b|or\b|to\b))/i,
  /\bthen\s+delete\b/i,
]
const REWRITES = [
  /\bupdate\s+(only\s+)?[\w."]+(\s+(as\s+)?\w+)?\s+set\b/i,
  /\bmerge\s+into\b/i,
  /\balter\s+(column\s+)?[\w"]+\s+(set\s+data\s+)?type\b/i,
]
function effect(sql) {
  const now = runsNow(sql, true)
  if (DELETES.some(r => r.test(now))) return 'deletes data'
  return REWRITES.some(r => r.test(now)) ? 'rewrites data' : 'adds only'
}

function read(names) {
  if (!names.length) stop('Name at least one file of supabase/migrations')
  return names.map(raw => {
    const name = raw.replace(/\.sql$/, '')
    if (!/^\d{14}_[a-z0-9_]+$/.test(name)) stop('A name must look like 20261223120000_what_it_does')
    const file = join(DIR, `${name}.sql`)
    if (!existsSync(file)) stop(`${name} is not in supabase/migrations of main. Merge its pull request first`)
    const sql = readFileSync(file, 'utf8')
    // the transaction belongs to this script: a commit in the file would leave half a change behind after an error
    if (/(^|;)\s*(begin|commit|rollback|abort|end|start\s+transaction)\b(?!\s+to\b)/i.test(runsNow(sql, false)))
      stop(`${name} has its own begin, commit or rollback. Take it out`)
    return { name, version: name.slice(0, 14), title: name.slice(15), sql, effect: effect(sql) }
  })
}

const vars = values => Object.entries(values).flatMap(([k, v]) => ['-v', `${k}=${v}`])
const psql = (input, values = {}) =>
  spawnSync(
    'psql',
    [
      '-X',
      '-q',
      '-At',
      ...vars({ ON_ERROR_STOP: 1, VERBOSITY: 'sqlstate', ...values }),
      '-d',
      process.env.DB_URL,
      '-f',
      '-',
    ],
    { input, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, PGOPTIONS: '-c client_min_messages=error' } },
  )
// psql:<stdin>:12: ERROR:  23505
const code = run => run.stderr?.match(/ERROR:\s+([0-9A-Z]{5})\b/)?.[1]
function ask(what, sql, values) {
  const run = psql(sql, values)
  if (run.status !== 0) stop(`${what} failed (${code(run) ?? 'no connection'})`)
  return run.stdout.trim()
}

function isLive(file) {
  const found = ask(
    'Reading the list of live migrations',
    `select coalesce((select case when name = :'apply_name' then 'same' else 'other' end from supabase_migrations.schema_migrations
       where name = :'apply_name' or version = :'apply_version' order by name = :'apply_name' desc limit 1), 'no');`,
    { apply_name: file.title, apply_version: file.version },
  )
  if (found === 'other') stop(`Another live migration already has the version ${file.version}`)
  return found === 'same'
}

function keepLane() {
  const run = psql(`select ops.fn_lane_keep('DB', :'apply_thread', 20);`, { apply_thread: process.env.THREAD })
  if (run.status === 0) return
  if (code(run) === 'P0001') stop('This thread does not hold the DB lane. Take it first with ops.fn_lane_take')
  stop(`Asking for the DB lane failed (${code(run) ?? 'no connection'})`)
}

function apply(file) {
  // \restrict switches off the commands of psql, so the file can only be SQL
  const key = randomBytes(16).toString('hex')
  const head = [
    'begin;',
    "set local lock_timeout = '5s';",
    "set local statement_timeout = '10min';",
    '\\o /dev/null',
    `\\restrict ${key}`,
    '',
  ]
  const tail = [
    '',
    `\\unrestrict ${key}`,
    'insert into supabase_migrations.schema_migrations (version, name, statements, created_by)',
    `values (:'apply_version', :'apply_name', array[$m${key}$${file.sql}$m${key}$], 'db-change workflow');`,
    'commit;',
  ]
  const run = psql(head.join('\n') + file.sql + tail.join('\n'), {
    apply_version: file.version,
    apply_name: file.title,
  })
  if (run.status !== 0) {
    const line = Number(run.stderr?.match(/<stdin>:(\d+):/)?.[1]) - (head.length - 1)
    const where = line > 0 && line <= file.sql.split('\n').length ? `, in the statement that ends on line ${line}` : ''
    stop(`${file.name} was not applied: ${code(run) ?? 'no answer, check the list of live migrations'}${where}`)
  }
  console.log(`::notice::${file.name} is live`)
}

function main() {
  const { DB_URL, FILES = '', THREAD = '', OWNER_YES = '' } = process.env
  const files = read(FILES.split(/\s+/).filter(Boolean))
  if (!DB_URL) stop('The secret with the database address is missing')
  if (!THREAD.trim()) stop('Name the thread that holds the DB lane')

  const todo = files.filter(file => {
    const live = isLive(file)
    console.log(`${file.name}: ${live ? 'already live, skipped' : file.effect}`)
    return !live
  })
  if (!todo.length) return
  if (todo.some(f => f.effect === 'deletes data') && !/^cmsg_\w+$/.test(OWNER_YES))
    stop("A file deletes data. Give the id of the owner's message that allows it (owner_yes)")
  keepLane()
  if (
    todo.some(f => f.effect !== 'adds only') &&
    ask('Reading the last backup', 'select ops.fn_backup_fresh();') !== 't'
  )
    stop('A file changes or deletes data and there is no fresh backup. Release the lane, make a backup, take it again')

  for (const file of todo) {
    keepLane()
    apply(file)
  }
  ask('Renewing the list of database objects', 'select audit.fn_schema_fingerprint_take();')
}

if (process.argv[2] === '--check') for (const f of read(process.argv.slice(3))) console.log(`${f.name}: ${f.effect}`)
else main()
