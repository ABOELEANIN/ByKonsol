#!/usr/bin/env node
// Compares the database rebuilt from this repository (scripts/db/rebuild.sh) with the live one.
// The live side is public.fn_schema_fingerprint(): one md5 per kind and schema, taken every night. It needs only the
// public key. Exit 1 = different, 2 = the comparison could not be made. Usage: npm run db:drift [-- database name]
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const db = process.argv[2] || 'bykonsol_test'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const MAX_AGE_HOURS = 30
const md5 = s => createHash('md5').update(s).digest('hex')
const stop = (code, text) => {
  console.error(text)
  process.exit(code)
}

if (!url || !key) stop(2, 'Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.')

// The rebuilt side
const sql = readFileSync(join(root, 'supabase/schema/fingerprint.sql'), 'utf8')
const out = execFileSync('psql', ['-X', '-q', '-At', '-F', '\t', '-v', 'ON_ERROR_STOP=1', '-d', db], {
  input: `set search_path = pg_catalog;\n${sql}`,
  encoding: 'utf8',
  maxBuffer: 1 << 26,
})
const lists = new Map()
for (const line of out.split('\n').filter(Boolean)) {
  const [kind, schema, name, hash] = line.split('\t')
  const group = `${kind} ${schema}`
  if (!lists.has(group)) lists.set(group, [])
  lists.get(group).push(`${name}=${hash}`)
}
const repo = Object.fromEntries([...lists].map(([group, items]) => [group, md5(items.join(','))]))

// The live side
const res = await fetch(`${url}/rest/v1/rpc/fn_schema_fingerprint`, {
  method: 'POST',
  headers: { apikey: key, 'content-type': 'application/json' },
  body: '{}',
  signal: AbortSignal.timeout(20_000),
}).catch(e => stop(2, `The live database did not answer: ${e.message}`))
if (!res.ok) stop(2, `The live database answered HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
const live = await res.json()
const age = (Date.now() - Date.parse(live.taken_at)) / 3_600_000
if (!(age < MAX_AGE_HOURS))
  stop(2, `The live list is from ${live.taken_at}. Is the scheduled job schema-fingerprint running?`)

const groups = [...new Set([...Object.keys(repo), ...Object.keys(live.groups)])].sort()
const different = groups.filter(g => repo[g] !== live.groups[g])
const names = readdirSync(join(root, 'supabase/migrations'))
  .filter(f => f.endsWith('.sql'))
  .map(f => f.replace(/^\d+_|\.sql$/g, ''))
const notLive = names.filter(n => !live.migrations.includes(md5(n)))
const notHere = live.migrations.filter(h => !names.some(n => md5(n) === h)).length

console.log(`Compared ${groups.length} groups of objects with the live list of ${live.taken_at}.`)
for (const n of notLive) console.log(`- Migration in the repository, not on the live database: ${n}`)
if (notHere) console.log(`- Migrations on the live database, not in supabase/migrations: ${notHere}`)
for (const g of different) console.log(`- Different: ${g}`)
if (different.length || notLive.length || notHere)
  stop(
    1,
    'The live database and the repository differ. What to do: supabase/README.md, "When the check finds a difference".',
  )
console.log('The live database and the repository are the same.')
