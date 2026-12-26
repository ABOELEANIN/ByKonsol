// Makes the functional and the module scorecard, one page per compliance module, the list of the 100 acceptance tests and the
// 22 scenarios from docs/engineering/functional.json, acceptance.json and scenarios.json.
// Points: pass = all, partial = half, fail and unverified = none; a criterion counts equally within its dimension or area.
// A criterion that came later (since) can only lower a share: otherwise new passes would hide what is still open.
// Usage: node scripts/functional-scorecard.mjs [--check]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import prettier from 'prettier'

const DIR = 'docs/engineering'
const SOURCE = 'functional.json'
const TESTS = 'tests/db/process'
const POINTS = { pass: 1, partial: 0.5, fail: 0, unverified: 0 }
const NAMES = {
  pass: 'VERIFIED PASS',
  partial: 'PARTIALLY IMPLEMENTED',
  fail: 'VERIFIED FAIL',
  unverified: 'EXTERNAL VERIFICATION REQUIRED',
}
const read = file => JSON.parse(readFileSync(`${DIR}/${file}`, 'utf8'))
const s = read(SOURCE)
const { tests } = read('acceptance.json')
const { scenarios } = read('scenarios.json')
const criteria = new Map(read('criteria.json').criteria.map(c => [c.id, c]))
const modules = Object.entries(s.modules)

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0)
const one = n => (Math.round(n * 10) / 10).toFixed(1)
/** Of a list of criteria, the part that is earned: 0 to 1 */
const plain = list => sum(list, c => POINTS[c.status]) / list.length
const share = list => {
  const first = list.filter(c => !c.since)
  return first.length ? Math.min(plain(first), plain(list)) : plain(list)
}
const inModules = modules.flatMap(([, m]) => m.criteria)
const all = [...s.functional.flatMap(a => a.criteria), ...inModules]

const text = new Map()
/** The words of a test file, with the quotes of SQL and of the shell as a reader sees them */
const wordsOf = file => {
  if (!text.has(file)) text.set(file, existsSync(file) ? readFileSync(file, 'utf8').replaceAll("''", "'") : '')
  return text.get(file)
}
const engineeringOf = area =>
  [...criteria.values()].filter(c => area.criteria.some(x => (x.includes('-') ? c.id === x : c.id.startsWith(`${x}-`))))
const counted = s.engineering.flatMap(engineeringOf).map(c => c.id)
const problems = [
  ...all.filter(c => !(c.status in POINTS)).map(c => `${c.id}: unknown status ${c.status}`),
  ...all.filter(c => !c.evidence || !c.requirement).map(c => `${c.id}: requirement and evidence are required`),
  ...all.filter(c => c.status !== 'pass' && !c.outstanding).map(c => `${c.id}: say what is still open`),
  ...all.flatMap(c => c.acceptance.filter(n => !tests[n - 1]).map(n => `${c.id}: there is no acceptance test ${n}`)),
  ...all.flatMap(c =>
    (c.scenarios ?? []).filter(n => !scenarios[n - 1]).map(n => `${c.id}: there is no scenario ${n}`),
  ),
  ...scenarios.flatMap(x => x.steps.filter(t => !t.proof.length).map(t => `Scenario ${x.id}, ${t.step}: no check`)),
  ...scenarios.flatMap(x =>
    x.steps.flatMap(t =>
      t.proof
        .filter(p => !wordsOf(p.file).includes(p.check))
        .map(p => `Scenario ${x.id}: "${p.check}" is not in ${p.file}`),
    ),
  ),
  ...all.flatMap(c =>
    [...c.evidence.matchAll(/\b\d\d_\w+\.sql/g)]
      .filter(([file]) => !existsSync(`${TESTS}/${file}`))
      .map(([file]) => `${c.id}: ${file} does not exist`),
  ),
  ...modules.flatMap(([key, m]) => m.files.filter(f => !existsSync(f)).map(f => `${key}: ${f} does not exist`)),
  ...modules.flatMap(([key, m]) =>
    s.dimensions
      .filter(d => !m.criteria.some(c => c.dimension === d.id))
      .map(d => `${key}: nothing is asked about ${d.name}`),
  ),
  ...tests.filter(t => !t.proof.length).map(t => `Acceptance test ${t.id} has no check`),
  ...tests.flatMap(t =>
    t.proof.filter(p => !wordsOf(p.file).includes(p.check)).map(p => `Test ${t.id}: "${p.check}" is not in ${p.file}`),
  ),
  ...[...criteria.keys()].filter(id => counted.filter(x => x === id).length !== 1).map(id => `${id}: count it once`),
]
for (const name of ['dimensions', 'functional', 'engineering'])
  if (sum(s[name], x => x.weight) !== 100) problems.push(`The weights of ${name} do not add up to 100`)
if (tests.length !== 100) problems.push(`${tests.length} acceptance tests instead of 100`)
if (scenarios.length !== 22) problems.push(`${scenarios.length} scenarios instead of 22`)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}

/** 0 to 10 for one dimension of a module */
const dimension = (m, d) => 10 * share(m.criteria.filter(c => c.dimension === d.id))
const score = m => sum(s.dimensions, d => (dimension(m, d) * d.weight) / 100)
const functional = sum(s.functional, a => a.weight * share(a.criteria))
/** An engineering criterion has its own weight in criteria.json */
const engineeringShare = list => sum(list, c => c.weight * POINTS[c.status]) / sum(list, c => c.weight)
const engineering = sum(s.engineering, a => a.weight * engineeringShare(engineeringOf(a)))
const average = sum(modules, ([, m]) => score(m)) / modules.length
const overall = (engineering + functional) / 20
const openGates = s.gates.filter(g => g.state !== 'met')
const passed = [...all, ...criteria.values()].every(c => c.status === 'pass') && !openGates.length
const verdict = passed ? '**TARGET REACHED**' : '**TARGET NOT YET ACHIEVED**'

const table = (heads, rows) => {
  const line = cells => `| ${cells.map(c => String(c).replaceAll('|', '\\|')).join(' | ')} |`
  return [line(heads), line(heads.map(() => '---')), ...rows.map(line)].join('\n')
}
const made = `<!-- Made by \`npm run scorecard\` from ${SOURCE}, acceptance.json and scenarios.json. Do not edit by hand. -->`
const when = `Measured ${s.measuredAt} on ${s.commit}. Self-assessed: this is not a certification.`
const rules =
  'A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. ' +
  'A criterion added by the programme V7.0 or V7.1 can lower a score, never raise it.'
const proof = list =>
  list.map(p => `\`${p.file.split('/').at(-1)}\`: ${p.check === 'GAP: ' ? 'no gap found' : p.check}`).join('<br>')
const change = (now, before) => `${one(before)} → **${one(now)}**`
const linked = (c, numbers, file, word) =>
  numbers?.length ? `[${word}${numbers.join(', ')}](${c.up || ''}${file})` : ''
const accepted = c =>
  [linked(c, c.acceptance, 'TEST_EVIDENCE.md', ''), linked(c, c.scenarios, 'SCENARIO_EVIDENCE.md', 'scenario ')]
    .filter(Boolean)
    .join('; ')
const row = (c, points) => [c.id, c.requirement, NAMES[c.status], one(points), c.evidence, accepted(c), c.outstanding]
const HEADS = ['Id', 'Acceptance criterion', 'Status', 'Points', 'Evidence', 'Acceptance tests', 'Still open']

const pages = {
  'FUNCTIONAL_SCORECARD.md': `${made}

# Functional scorecard

${verdict}: the target is ${s.target} of 100 for engineering and for the functions, and 10 of 10 for every module.

${when}

- **Overall: ${one(overall)} of 10**, engineering and functions together divided by 20
- **Functions: ${one(functional)} of 100**
- **Engineering, by the weights of the programme V7.1: ${one(engineering)} of 100**. The same criteria by the weights of the
  engineering programme are in [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)
- **Modules: ${one(average)} of 10 on average**, see [MODULE_SCORECARD.md](MODULE_SCORECARD.md)
- The 100 acceptance tests: [TEST_EVIDENCE.md](TEST_EVIDENCE.md); the 22 scenarios: [SCENARIO_EVIDENCE.md](SCENARIO_EVIDENCE.md)

${table(
  ['', ...s.history.map(h => h.on), 'Now'],
  [
    ['Engineering', ...s.history.map(h => one(h.engineering)), one(engineering)],
    ['Functions', ...s.history.map(h => one(h.functional)), one(functional)],
    ['Modules, average of 10', ...s.history.map(h => one(h.modules)), one(average)],
  ],
)}

${rules}

## What a release has to pass

The average says nothing about these: one that is open keeps the app from being called ready for official use.

${table(
  ['Must not exist', 'State', 'Evidence'],
  s.gates.map(g => [g.gate, g.state === 'met' ? 'PASSED' : '**OPEN**', g.evidence]),
)}

## Functions

${table(
  ['Area', 'Weight', 'Points'],
  s.functional.map(a => [a.name, a.weight, one(a.weight * share(a.criteria))]),
)}

${s.functional
  .map(a => {
    const each = a.weight / a.criteria.length
    return `### ${a.name}\n\n${table(
      HEADS,
      a.criteria.map(c => row(c, each * POINTS[c.status])),
    )}`
  })
  .join('\n\n')}

## Engineering

${table(
  ['Area', 'Weight', 'Points', 'Not passed'],
  s.engineering.map(a => {
    const list = engineeringOf(a)
    const open = list.filter(c => c.status !== 'pass').map(c => `${c.id} ${c.requirement}`)
    return [a.name, a.weight, one(a.weight * engineeringShare(list)), open.join('; ')]
  }),
)}
`,
  'MODULE_SCORECARD.md': `${made}

# Module scorecard

${verdict}: **${one(average)} of 10** on average over ${modules.length} modules.

${when}

Each dimension has 0 to 10 points. The criteria behind a number, with their evidence, are on the page of the module.

${table(
  ['Module', ...s.dimensions.map(d => `${d.name} (${d.weight} %)`), 'Before', 'Score', 'Not passed'],
  modules.map(([key, m]) => [
    `[${key}](modules/${key}.md) ${m.name}`,
    ...s.dimensions.map(d => one(dimension(m, d))),
    one(m.previous),
    `**${one(score(m))}**`,
    m.criteria.filter(c => c.status !== 'pass').length,
  ]),
)}

## What stands between a module and 10

${table(
  ['Id', 'Criterion', 'Status', 'Needed'],
  modules.flatMap(([, m]) =>
    m.criteria.filter(c => c.status !== 'pass').map(c => [c.id, c.requirement, NAMES[c.status], c.outstanding]),
  ),
)}
`,
  'TEST_EVIDENCE.md': `${made}

# The 100 acceptance tests

Section 79 of the programme V6.0, with the check that proves each. All numbers are invented. The checks run in every pull
request (\`npm run test:process\` and \`npm run test:tenant\`): when one fails, or when a name below is no longer in its file, the
pull request is refused.

${table(
  ['Test', 'Expected', 'Proven by'],
  tests.map(t => [`${t.id}. ${t.name}`, t.expected, proof(t.proof)]),
)}
`,
  'SCENARIO_EVIDENCE.md': `${made}

# The 22 scenarios

Section 41 of the programme V7.1 (1 to 15 come from V7.0): every step with the checks that prove it. All numbers are invented. The checks run in every
pull request, and a check whose name is no longer in its file stops this page.

${scenarios
  .map(
    x =>
      `## ${x.id}. ${x.name}\n\n${table(
        ['Step', 'Proven by'],
        x.steps.map(t => [t.step, proof(t.proof)]),
      )}`,
  )
  .join('\n\n')}
`,
  ...Object.fromEntries(
    modules.map(([key, m]) => [
      `modules/${key}.md`,
      `${made}

# ${key}: ${m.name}

${m.purpose}

**${one(score(m))} of 10**, target 10. ${when} ${rules}

Before (programme V7.0) and now: ${change(score(m), m.previous)}

What the programmes V7.0 and V7.1 corrected:

${m.corrections.map(x => `- ${x}`).join('\n')}

- Tables: ${m.objects.map(x => `\`${x}\``).join(', ')}
- Code: ${m.files.map(x => `\`${x}\``).join(', ')}

${s.dimensions
  .map(d => {
    const list = m.criteria.filter(c => c.dimension === d.id)
    const each = d.weight / 10 / list.length
    return `## ${d.name} (${d.weight} %)\n\n${table(
      HEADS,
      list.map(c => row({ ...c, up: '../' }, each * POINTS[c.status])),
    )}`
  })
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
  const wanted = await prettier.format(md, { ...(await prettier.resolveConfig(file)), filepath: file })
  if (!check) writeFileSync(file, wanted)
  else if (!existsSync(file) || readFileSync(file, 'utf8') !== wanted) old.push(file)
}
if (old.length) {
  console.error(`Not up to date: ${old.join(', ')}. Run \`npm run scorecard\`.`)
  process.exit(1)
}
console.log(`Overall ${one(overall)} of 10. Functions ${one(functional)}, engineering ${one(engineering)} of 100.`)
console.log(`${modules.map(([key, m]) => `${key} ${one(score(m))}`).join(', ')}; ${one(average)} on average.`)
