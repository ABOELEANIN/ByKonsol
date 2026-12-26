// Makes the functional and the module scorecard, one page per compliance module, the list of the 100 acceptance tests and the
// 33 scenarios from docs/engineering/functional.json, acceptance.json and scenarios.json. How it counts: score-rules.mjs.
// Usage: node scripts/functional-scorecard.mjs [--check]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import prettier from 'prettier'
import {
  ACCEPTANCE,
  NAMES,
  POINTS,
  SCENARIOS,
  capped,
  countsOf,
  isReady,
  missingProofs,
  pointsOf,
  sum,
  weighted,
} from './score-rules.mjs'

const DIR = 'docs/engineering'
const SOURCE = 'functional.json'
const TESTS = 'tests/db/process'
const read = file => JSON.parse(readFileSync(`${DIR}/${file}`, 'utf8'))
const s = read(SOURCE)
const { tests } = read('acceptance.json')
const { scenarios } = read('scenarios.json')
const criteria = new Map(read('criteria.json').criteria.map(c => [c.id, c]))
const modules = Object.entries(s.modules)

const one = n => (Math.round(n * 10) / 10).toFixed(1)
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
  ...scenarios.flatMap(x => x.steps.flatMap(t => missingProofs(`Scenario ${x.id}, ${t.step}`, t.proof, wordsOf))),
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
  ...tests.flatMap(t => missingProofs(`Acceptance test ${t.id}`, t.proof, wordsOf)),
  ...[...criteria.keys()].filter(id => counted.filter(x => x === id).length !== 1).map(id => `${id}: count it once`),
]
for (const name of ['dimensions', 'functional', 'engineering'])
  if (sum(s[name], x => x.weight) !== 100) problems.push(`The weights of ${name} do not add up to 100`)
if (tests.length !== ACCEPTANCE) problems.push(`${tests.length} acceptance tests instead of ${ACCEPTANCE}`)
if (scenarios.length !== SCENARIOS) problems.push(`${scenarios.length} scenarios instead of ${SCENARIOS}`)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}

/** 0 to 10 for one dimension of a module */
const dimension = (m, d, formula = weighted) => 10 * formula(m.criteria.filter(c => c.dimension === d.id))
const score = (m, formula = weighted) => sum(s.dimensions, d => (dimension(m, d, formula) * d.weight) / 100)
const averageOf = formula => sum(modules, ([, m]) => score(m, formula)) / modules.length
/** An engineering criterion has its own weight in criteria.json */
const engineeringShare = list => sum(list, c => c.weight * POINTS[c.status]) / sum(list, c => c.weight)
const engineering = sum(s.engineering, a => a.weight * engineeringShare(engineeringOf(a)))
const functional = pointsOf(s.functional, weighted)
const legacy = pointsOf(s.functional, capped)
/** The current formula over the criteria that were there before the programme that runs now */
const before = pointsOf(s.functional, weighted, c => c.since !== s.programme)
const average = averageOf(weighted)
const overallOf = f => (engineering + f) / 20
const overall = overallOf(functional)
const openGates = s.gates.filter(g => g.state !== 'met')
const ready = isReady(s.gates, [...all, ...criteria.values()])
const verdict = ready ? '**TARGET REACHED**' : '**TARGET NOT YET ACHIEVED**'
const steps = scenarios.flatMap(x => x.steps)
const RUNS = /\.sql|\.test\.ts|spec\.ts|concurrent\.sh|npm run|[Ss]cenario/
const executed = list =>
  list.filter(c => c.status === 'pass' && (c.acceptance.length || c.scenarios?.length || RUNS.test(c.evidence)))

const table = (heads, rows) => {
  const line = cells => `| ${cells.map(c => String(c).replaceAll('|', '\\|')).join(' | ')} |`
  return [line(heads), line(heads.map(() => '---')), ...rows.map(line)].join('\n')
}
const made = `<!-- Made by \`npm run scorecard\` from ${SOURCE}, acceptance.json and scenarios.json. Do not edit by hand. -->`
const when = `Measured ${s.measuredAt} on ${s.commit}. Self-assessed: this is not a certification.`
const rules =
  'A verified pass gives all points, a partial implementation half, a verified fail and what needs an external verification none. ' +
  'Every criterion counts, passed or open, at its published weight.'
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

Three questions, answered apart:

1. **What the app does: ${one(functional)} of 100** for the functions, **${one(engineering)} of 100** for engineering (by the weights of the programmes;
   by the weights of the engineering programme in [ENGINEERING_SCORECARD.md](ENGINEERING_SCORECARD.md)), together **${one(overall)} of 10**. The modules
   have **${one(average)} of 10** on average, see [MODULE_SCORECARD.md](MODULE_SCORECARD.md).
2. **What was really run:** ${executed(all).length} of the ${countsOf(all).pass} criteria that pass name a check that runs; ${tests.length} of ${ACCEPTANCE} acceptance tests
   ([TEST_EVIDENCE.md](TEST_EVIDENCE.md), ${sum(tests, t => t.proof.length)} checks) and ${scenarios.length} of ${SCENARIOS} scenarios
   ([SCENARIO_EVIDENCE.md](SCENARIO_EVIDENCE.md), ${steps.length} steps, ${sum(steps, t => t.proof.length)} checks). All of it with invented records: none of it is an acceptance by users.
3. **Whether it is ready for official use: ${ready ? 'YES' : 'NO'}.** ${openGates.length} of ${s.gates.length} gates are open, and ${all.filter(c => c.status !== 'pass').length} criteria are not passed.

## The numbers

${table(
  ['', 'Criteria', ...Object.values(NAMES).slice(0, 4), 'Points'],
  [
    ...s.functional.map(a => {
      const n = countsOf(a.criteria)
      return [
        a.name,
        a.criteria.length,
        n.pass,
        n.partial,
        n.fail,
        n.unverified,
        `${one(a.weight * weighted(a.criteria))} of ${a.weight}`,
      ]
    }),
    ...[s.functional.flatMap(a => a.criteria)].map(list => {
      const n = countsOf(list)
      return [
        '**All functions**',
        list.length,
        n.pass,
        n.partial,
        n.fail,
        n.unverified,
        `**${one(functional)} of 100**`,
      ]
    }),
    ...[inModules].map(list => {
      const n = countsOf(list)
      return ['The twelve modules', list.length, n.pass, n.partial, n.fail, n.unverified, `${one(average)} of 10`]
    }),
    ...[[...criteria.values()]].map(list => {
      const n = countsOf(list)
      return ['Engineering', list.length, n.pass, n.partial, n.fail, n.unverified, `${one(engineering)} of 100`]
    }),
  ],
)}

No criterion has another status (${Object.values(NAMES).slice(4).join(', ')}): ${sum(Object.keys(NAMES).slice(4), k => countsOf([...all, ...criteria.values()])[k])}.

## Compared with before

The programmes V6.0 to V7.1 used a formula in which a later criterion could lower a share and never raise it. It is kept here to
compare, and is no result of its own.

${table(
  ['Formula until V7.1 (to compare only)', ...s.history.map(h => h.on), 'Now'],
  [
    ['Engineering', ...s.history.map(h => one(h.engineering)), one(engineering)],
    ['Functions', ...s.history.map(h => one(h.functional)), one(legacy)],
    ['Overall, of 10', ...s.history.map(h => one((h.engineering + h.functional) / 20)), one(overallOf(legacy))],
    ['Modules, average of 10', ...s.history.map(h => one(h.modules)), one(averageOf(capped))],
  ],
)}

Why the functions moved from ${one(legacy)} to ${one(functional)}: ${one(before - legacy)} comes from the formula alone (the criteria of V7.0 and V7.1 count in full), and
${one(functional - before)} from the criteria that the programme ${s.programme.toUpperCase()} added. Only the second part is new work.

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
  s.functional.map(a => [a.name, a.weight, one(a.weight * weighted(a.criteria))]),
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
  ['Module', ...s.dimensions.map(d => `${d.name} (${d.weight} %)`), 'V7.1', 'Same formula', 'Score', 'Not passed'],
  modules.map(([key, m]) => [
    `[${key}](modules/${key}.md) ${m.name}`,
    ...s.dimensions.map(d => one(dimension(m, d))),
    one(m.previous),
    one(score(m, capped)),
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

# The 33 scenarios

Section 41 of the programme V7.2 (1 to 15 come from V7.0, 16 to 22 from V7.1): every step with the checks that prove it. All numbers are invented. The checks run in every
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

Before (programme V7.1) and now, by the formula until V7.1: ${change(score(m, capped), m.previous)}

What the programmes V7.0 to V7.2 corrected:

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
