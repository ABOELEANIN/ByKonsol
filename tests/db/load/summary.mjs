// Times of one pgbench run, per screen. Usage: node summary.mjs <people> <folder with out and log.*> <1 = fail when too slow>
import { readFileSync, readdirSync } from 'node:fs'

const [people, dir, strict] = process.argv.slice(2)
const names = [...readFileSync(`${dir}/out`, 'utf8').matchAll(/SQL script \d+: .*\/(\w+)_\d+\.sql/g)].map(m => m[1])
const times = new Map()
for (const file of readdirSync(dir).filter(f => f.startsWith('log.'))) {
  for (const line of readFileSync(`${dir}/${file}`, 'utf8').split('\n')) {
    const [, , us, script] = line.split(' ')
    if (!/^\d+$/.test(us ?? '')) continue
    times.set(names[script], [...(times.get(names[script]) ?? []), us / 1000])
  }
}
const at = (list, part) =>
  Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * part))])
const all = [...times.values()].flat()
if (!all.length) throw new Error('nothing was measured')
console.log(
  `${people} people: ${all.length} screens opened, half under ${at(all, 0.5)} ms, 95% under ${at(all, 0.95)} ms, slowest ${at(all, 1)} ms`,
)
for (const [name, list] of [...times].sort())
  console.log(`  ${name.padEnd(12)} ${at(list, 0.5)} ms, 95% under ${at(list, 0.95)} ms`)
if (strict === '1' && at(all, 0.95) > 1000) {
  console.log('Too slow: 95% has to stay under 1,000 ms.')
  process.exitCode = 1
}
