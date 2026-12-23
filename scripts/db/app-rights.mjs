#!/usr/bin/env node
// A screen that reads or changes a table directly needs the right to do so. Without it the database answers "permission
// denied", and a screen that does not look at the error simply shows nothing. This finds every .from('table') that runs with
// the rights of the signed-in person (parameter "db: Db") and asks the rebuilt database whether that person may do it.
// The rows somebody sees are tested elsewhere (test:roles, test:tenant). Usage: node scripts/db/app-rights.mjs [database name]
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const db = process.argv[2] || 'bykonsol_test'
const NEEDS = {
  select: ['SELECT'],
  insert: ['INSERT'],
  update: ['UPDATE'],
  delete: ['DELETE'],
  upsert: ['INSERT', 'UPDATE'],
}

const files = execFileSync('git', ['ls-files', 'src/features/*/data/*.ts', 'src/infra'], { encoding: 'utf8' })
  .split('\n')
  .filter(f => /\.tsx?$/.test(f) && !f.endsWith('.server.ts'))
const uses = new Map()
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  for (const m of text.matchAll(/\.from\('(\w+)'\)\s*\.(select|insert|update|delete|upsert)\b/g)) {
    const params = [...text.slice(0, m.index).matchAll(/\bdb: (\w+)/g)]
    if (params.at(-1)?.[1] !== 'Db') continue // the key of the server, which may do everything
    for (const right of NEEDS[m[2]]) uses.set(`${m[1]} ${right}`, file)
  }
}
if (uses.size < 50) {
  console.error(`Only ${uses.size} uses found: the way screens read tables has changed, correct this script.`)
  process.exit(2)
}

const values = [...uses.keys()].map(k => `('${k.replace(' ', "','")}')`).join(',')
// one column is enough: secret columns are left out on purpose
const query = `select t || ' ' || r from (values ${values}) v (t, r)
  where to_regclass('public.' || t) is null or not (has_table_privilege('authenticated', 'public.' || t, r)
    or (r <> 'DELETE' and has_any_column_privilege('authenticated', 'public.' || t, r)))`
const missing = execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', db, '-c', query], {
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean)
for (const k of missing) console.error(`A signed-in person has no right for: ${k} (${uses.get(k)})`)
if (missing.length) process.exit(1)
console.log(`${uses.size} rights that the screens need are there.`)
