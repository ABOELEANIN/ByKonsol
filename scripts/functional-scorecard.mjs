// Makes the functional and the module scorecard and one page per compliance module from docs/engineering/functional.json.
// Points: pass = all, partial = half, fail and unverified = none; a criterion counts equally within its dimension.
// Usage: node scripts/functional-scorecard.mjs [--check]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import prettier from 'prettier'

const DIR = 'docs/engineering'
const SOURCE = 'functional.json'
const POINTS = { pass: 1, partial: 0.5, fail: 0, unverified: 0 }
const NAMES = { pass: 'VERIFIED PASS', partial: 'PARTIAL', fail: 'FAILED', unverified: 'UNVERIFIED' }
const s = JSON.parse(readFileSync(`${DIR}/${SOURCE}`, 'utf8'))
const modules = Object.entries(s.modules)

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0)
const one = n => (Math.round(n * 10) / 10).toFixed(1)
const all = [...s.functional, ...modules.flatMap(([, m]) => m.criteria)]
const problems = [
  ...all.flatMap(c => [c.status, c.before].filter(x => x && !(x in POINTS)).map(x => `${c.id}: unknown status ${x}`)),
  ...all.filter(c => !c.evidence || !c.requirement).map(c => `${c.id}: requirement and evidence are required`),
  ...all.filter(c => c.status !== 'pass' && !c.outstanding).map(c => `${c.id}: say what is still open`),
  ...modules.flatMap(([key, m]) =>
    s.dimensions
      .filter(d => !m.criteria.some(c => c.dimension === d.id))
      .map(d => `${key}: nothing is asked about ${d.name}`),
  ),
]
for (const [name, list] of Object.entries({ dimensions: s.dimensions, functional: s.functional }))
  if (sum(list, x => x.weight) !== 100) problems.push(`The weights of ${name} do not add up to 100`)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}

/** 0 to 10 for one dimension of a module */
const dimension = (m, d, key) => {
  const list = m.criteria.filter(c => c.dimension === d.id)
  return (10 * sum(list, c => POINTS[c[key]])) / list.length
}
const score = (m, key = 'status') => sum(s.dimensions, d => (dimension(m, d, key) * d.weight) / 100)
const functional = sum(s.functional, c => c.weight * POINTS[c.status])
const engineering = readFileSync(`${DIR}/ENGINEERING_SCORECARD.md`, 'utf8').match(/Verified score: ([\d.]+) of 100/)[1]
const reached = all.every(c => c.status === 'pass') && Number(engineering) === s.target
const verdict = reached ? '**TARGET REACHED**' : '**TARGET NOT YET ACHIEVED**'

const table = (heads, rows) => {
  const line = cells => `| ${cells.map(c => String(c).replaceAll('|', '\\|')).join(' | ')} |`
  return [line(heads), line(heads.map(() => '---')), ...rows.map(line)].join('\n')
}
const made = `<!-- Made by \`npm run scorecard\` from ${SOURCE}. Do not edit by hand. -->`
const when = `Measured ${s.measuredAt} on ${s.commit}, before that at commit \`${s.baseline}\`. Self-assessed: this is not a certification.`
const HEADS = ['Id', 'Requirement', 'Status', 'Evidence', 'Still open']
const row = c => [c.id, c.requirement, NAMES[c.status], c.evidence, c.outstanding || '']

const pages = {
  'FUNCTIONAL_SCORECARD.md': `${made}

# Functional scorecard

${verdict}: the target is ${s.target} of 100 for engineering and for the functions, and 10 of 10 for every module.

${when}

- **Functions: ${functional} of 100**
- Engineering: ${engineering} of 100, see [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)
- Modules: see [MODULE_SCORECARD.md](MODULE_SCORECARD.md)

Pass gives all points, partial gives half, failed and unverified give none.

${table(
  ['Id', 'Phase', 'Weight', 'Points', 'Status', 'Evidence', 'Still open'],
  s.functional.map(c => [
    ...[c.id, c.requirement, c.weight, c.weight * POINTS[c.status], NAMES[c.status], c.evidence, c.outstanding],
  ]),
)}
`,
  'MODULE_SCORECARD.md': `${made}

# Module scorecard

${verdict}

${when}

Each dimension has 0 to 10 points. The requirements behind a number, with their evidence, are on the page of the module.

${table(
  ['Module', ...s.dimensions.map(d => `${d.name} (${d.weight} %)`), 'Before', 'Now'],
  modules.map(([key, m]) => [
    `[${key}](modules/${key}.md) ${m.name}`,
    ...s.dimensions.map(d => one(dimension(m, d, 'status'))),
    one(score(m, 'before')),
    `**${one(score(m))}**`,
  ]),
)}
`,
  ...Object.fromEntries(
    modules.map(([key, m]) => [
      `modules/${key}.md`,
      `${made}

# ${key}: ${m.name}

${m.purpose}

**${one(score(m))} of 10** (before: ${one(score(m, 'before'))}). ${when}

- Tables: ${m.objects.map(x => `\`${x}\``).join(', ')}
- Code: ${m.files.map(x => `\`${x}\``).join(', ')}

${s.dimensions
  .map(d => `## ${d.name}\n\n${table(HEADS, m.criteria.filter(c => c.dimension === d.id).map(row))}`)
  .join('\n\n')}
`,
    ]),
  ),
}

mkdirSync(`${DIR}/modules`, { recursive: true })
const check = process.argv.includes('--check')
const old = []
for (const [name, md] of Object.entries(pages)) {
  const file = `${DIR}/${name}`
  const text = await prettier.format(md, { ...(await prettier.resolveConfig(file)), filepath: file })
  if (!check) writeFileSync(file, text)
  else if (readFileSync(file, 'utf8') !== text) old.push(file)
}
if (old.length) {
  console.error(`Not up to date: ${old.join(', ')}. Run \`npm run scorecard\`.`)
  process.exit(1)
}
console.log(`Functions ${functional} of 100. ${modules.map(([key, m]) => `${key} ${one(score(m))}`).join(', ')}.`)
