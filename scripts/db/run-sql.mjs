#!/usr/bin/env node
// Runs a file of SQL on the test or the live database without anybody confirming it. See docs/deploy-lanes.md, "Other SQL".
//   npm run db:sql -- test <file.sql>                      anything: the test database holds invented data only
//   npm run db:sql -- test <migration.sql> --migration     and records it under its own version
//   npm run db:sql -- live <file.sql>                      reading only
//   npm run db:sql -- live <file.sql> --thread <cmsg_...> [--owner-yes <cmsg_...>]
//       changing: only while that thread holds the DB lane, with a fresh backup when data is rewritten or deleted, and
//       with the id of the owner's message that allows it when data is deleted
// "-" instead of a file reads the SQL from the input. --show prints the request and sends nothing.
// The file runs as one transaction. The answer is what the last statement returns.
// It calls the Supabase Management API. The key is not here: the cloud environment adds it to requests to api.supabase.com.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'
import { effect, endsTransaction } from './sql-effect.mjs'

const PROJECTS = { test: 'wszrntucswljfncauzuo', live: 'ffbdbvfbcayxmemqddxd' }
const stop = text => {
  console.error(text)
  process.exit(1)
}
const text = value => {
  const tag = `$q${randomBytes(8).toString('hex')}$`
  return tag + value + tag
}

function record(file, sql) {
  const [, version, name] = basename(file).match(/^(\d{14})_([a-z0-9_]+)\.sql$/) ?? []
  if (!version) stop('A migration is called like 20261223120000_what_it_does.sql')
  return `insert into supabase_migrations.schema_migrations (version, name, statements, created_by)
values ('${version}', '${name}', array[${text(sql)}], 'db:sql');\n`
}

// Runs before the change, in the same transaction: an error here means nothing changes
function guards(thread, needsBackup) {
  const backup = `do $$ begin if not ops.fn_backup_fresh() then raise exception
  'There is no fresh backup. Release the lane, make a backup, take it again'; end if; end $$;\n`
  return `select ops.fn_lane_keep('DB', ${text(thread)});\n${needsBackup ? backup : ''}`
}

function request(target, file, options) {
  const sql = readFileSync(file === '-' ? 0 : file, 'utf8')
  if (target === 'test') return { query: options.migration ? record(file, sql) + sql : sql }
  if (options.migration) stop('A migration goes to the live database with the db-change workflow, not with this script')
  if (!options.thread) return { query: sql, read_only: true }

  if (!/^\w+$/.test(options.thread)) stop('--thread is the id of the thread that holds the DB lane')
  if (endsTransaction(sql)) stop('The SQL has its own begin, commit or rollback. Take it out')
  const does = effect(sql)
  if (does === 'deletes data' && !/^cmsg_\w+$/.test(options['owner-yes'] ?? ''))
    stop("This deletes data. Give the id of the owner's message that allows it (--owner-yes)")
  return { query: guards(options.thread, does !== 'adds only') + sql }
}

function send(target, body) {
  const url = `https://api.supabase.com/v1/projects/${PROJECTS[target]}/database/query`
  const run = spawnSync(
    'curl',
    ['-sS', '-X', 'POST', url, '-H', 'Content-Type: application/json', '--data-binary', '@-', '-w', '\n%{http_code}'],
    { input: JSON.stringify(body), encoding: 'utf8', maxBuffer: 1 << 28 },
  )
  if (run.status !== 0) stop(`No connection to api.supabase.com: ${run.stderr.trim()}`)
  const at = run.stdout.lastIndexOf('\n')
  const status = run.stdout.slice(at + 1)
  const answer = run.stdout.slice(0, at)
  if (status === '401') stop('Supabase does not accept the key, or the environment has none. See docs/deploy-lanes.md')
  if (!status.startsWith('2')) stop(`Not done (${status}): ${answer}`)
  console.log(answer)
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    thread: { type: 'string' },
    'owner-yes': { type: 'string' },
    migration: { type: 'boolean' },
    show: { type: 'boolean' },
  },
})
const [target, file] = positionals
if (!Object.hasOwn(PROJECTS, target ?? '') || !file)
  stop('Say test or live, and a file: npm run db:sql -- test <file.sql>')
const body = request(target, file, values)
if (values.show) console.log(JSON.stringify({ project: PROJECTS[target], body }))
else send(target, body)
