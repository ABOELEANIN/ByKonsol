// Lists interface texts that are translated in some built-in languages but missing in others.
// Usage: npm run i18n:check   (exit code 1 when something is missing)
import { readFileSync, readdirSync } from 'node:fs'

const dir = new URL('../src/infra/i18n/dict/', import.meta.url)
const langs = readdirSync(dir)
  .filter(f => f.endsWith('.json'))
  .map(f => f.slice(0, -5))
const dicts = Object.fromEntries(langs.map(l => [l, JSON.parse(readFileSync(new URL(l + '.json', dir), 'utf8'))]))
const all = new Set(langs.flatMap(l => Object.keys(dicts[l])))

let missing = 0
for (const l of langs) {
  const gaps = [...all].filter(k => !dicts[l][k])
  missing += gaps.length
  console.log(`${l}: ${Object.keys(dicts[l]).length} texts, ${gaps.length} missing`)
  for (const k of gaps.slice(0, 20)) console.log('   - ' + k)
  if (gaps.length > 20) console.log(`   ... and ${gaps.length - 20} more`)
}
console.log(`${all.size} texts in ${langs.length} built-in languages. de, hi, pt, ja, ru, ko come from the database.`)
process.exit(missing ? 1 : 0)
