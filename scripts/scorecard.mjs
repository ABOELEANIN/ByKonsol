// Makes docs/engineering/ENGINEERING_SCORECARD.md from docs/engineering/criteria.json.
// Points: pass = all, partial = half, fail and unverified = none. Usage: node scripts/scorecard.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs'
import prettier from 'prettier'

const OUT = 'docs/engineering/ENGINEERING_SCORECARD.md'
const POINTS = { pass: 1, partial: 0.5, fail: 0, unverified: 0 }
const { areas, criteria, measuredAt, commit } = JSON.parse(readFileSync('docs/engineering/criteria.json', 'utf8'))

const sum = (list, f) => list.reduce((a, c) => a + f(c), 0)
const points = list => sum(list, c => c.weight * POINTS[c.status])
const problems = criteria.flatMap(c => [
  ...(c.status in POINTS ? [] : [`${c.id}: unknown status ${c.status}`]),
  ...(c.result && c.method && c.threshold ? [] : [`${c.id}: result, method and threshold are required`]),
])
const byArea = areas.map(a => {
  const list = criteria.filter(c => c.id.startsWith(`${a.id}-`))
  if (sum(list, c => c.weight) !== a.weight) problems.push(`${a.id}: the weights do not add up to ${a.weight}`)
  return { ...a, list, points: points(list) }
})
if (sum(areas, a => a.weight) !== 100) problems.push('The areas do not add up to 100')
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}

const total = points(criteria)
const measured = sum(criteria, c => (c.status === 'unverified' ? 0 : c.weight))
const open = criteria.filter(c => c.status !== 'pass')
const cell = s => String(s).replaceAll('|', '\\|')
const md = `<!-- Made by \`npm run scorecard\` from criteria.json. Do not edit by hand. -->

# Engineering scorecard

Measured ${measuredAt} at commit \`${commit}\`. Self-assessed: this is not a certification.

- **Verified score: ${total} of 100 (${(total / 10).toFixed(1)} of 10)**
- Evidence completeness: ${measured}% of the weight has a measured result
- Criteria met in full: ${criteria.length - open.length} of ${criteria.length}

Points: pass gives all points, partial gives half, fail and unverified give none. Work that is tested but not live is partial.
A score of 100 needs every criterion met, including an independent security assessment, a verified restore and a representative
load test.

| Area | Weight | Points |
| --- | --- | --- |
${byArea.map(a => `| ${a.name} | ${a.weight} | ${a.points} |`).join('\n')}

${byArea
  .map(
    a => `## ${a.name}

| Id | Weight | Requirement | Threshold | Measured by | Result | Status | Next step |
| --- | --- | --- | --- | --- | --- | --- | --- |
${a.list.map(c => `| ${[c.id, c.weight, c.requirement, c.threshold, c.method, c.result, c.status, c.action].map(cell).join(' | ')} |`).join('\n')}
`,
  )
  .join('\n')}`
const text = await prettier.format(md, { ...(await prettier.resolveConfig(OUT)), filepath: OUT })
if (process.argv.includes('--check')) {
  if (readFileSync(OUT, 'utf8') !== text) {
    console.error(`${OUT} is not up to date: run \`npm run scorecard\`.`)
    process.exit(1)
  }
} else writeFileSync(OUT, text)
console.log(`Verified score ${total} of 100, evidence for ${measured}% of the weight.`)
