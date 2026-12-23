// Which lines of src the tests reach, unit tests and browser tests together. Usage: npm run test:reach
// (scripts/test-reach.sh runs the tests first); --write also writes docs/engineering/TEST_COVERAGE.md.
// The lines that count come from Vitest (every line with something to run, in files no test opens too). The browser and the
// server write down which parts of the build ran; the source maps of the build say which lines of src these are.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mergeScriptCovs } from '@bcoe/v8-coverage'
import { convert } from 'ast-v8-to-istanbul'
import { format, resolveConfig } from 'prettier'
import { parseAstAsync } from 'vite'

const ROOT = process.cwd()
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const filesOf = folder => (existsSync(folder) ? readdirSync(folder).map(f => join(folder, f)) : [])

/** src/... of a path in a source map (webpack://_N_E/./src/x.ts?1a2b, /home/me/app/src/x.ts); null for anything else. */
const own = source => {
  const path = source.replace(/\?.*$/, '')
  const at = path.lastIndexOf('/src/')
  return at < 0 || path.includes('node_modules') ? null : path.slice(at + 1)
}

/** file -> line -> reached, from a map of Istanbul: a line is reached when something that starts on it ran. */
const lines = (map, add) => {
  for (const [path, file] of Object.entries(map)) {
    const name = own(path)
    if (!name) continue
    for (const [id, where] of Object.entries(file.statementMap)) add(name, where.start.line, file.s[id] > 0)
  }
}

/** Scripts of the build that ran, once each: path of the file -> all runs together. */
function ran() {
  const found = new Map()
  const add = (path, script) => {
    if (existsSync(`${path}.map`)) found.set(path, [...(found.get(path) ?? []), script])
  }
  for (const file of filesOf('reports/reach/browser'))
    for (const script of json(file)) add(decodeURIComponent(script.url).replace('/_next/', '.next/'), script)
  for (const file of filesOf('reports/reach/server'))
    for (const script of json(file).result)
      if (script.url.startsWith('file:') && script.url.includes('/.next/server/'))
        add(fileURLToPath(script.url).replace(`${ROOT}/`, ''), script)
  return found
}

async function linesOfBuild(path, scripts) {
  const code = readFileSync(path, 'utf8')
  const sourceMap = json(`${path}.map`)
  // the same name for a file from the browser part and the server part of the build
  sourceMap.sources = sourceMap.sources.map(s =>
    own(s) ? `file://${resolve(own(s))}` : `file:///elsewhere/${basename(s)}`,
  )
  sourceMap.sourceRoot = ''
  const coverage = { ...mergeScriptCovs(scripts.map(s => ({ ...s, url: `file://${resolve(path)}` }))) }
  return convert({ ast: parseAstAsync(code), code, wrapperLength: 0, coverage, sourceMap })
}

const reach = new Map() // file -> line -> { unit, browser }
lines(json('reports/reach/unit/coverage-final.json'), (file, line, hit) => {
  if (!reach.has(file)) reach.set(file, new Map())
  const of = reach.get(file)
  of.set(line, { unit: hit || !!of.get(line)?.unit, browser: false })
})
for (const [path, scripts] of ran())
  lines(await linesOfBuild(path, scripts), (file, line, hit) => {
    const known = reach.get(file)?.get(line)
    if (known && hit) known.browser = true
  })

const count = rows => {
  const all = rows.flatMap(([, of]) => [...of.values()])
  const part = test => Math.round((1000 * all.filter(test).length) / (all.length || 1)) / 10
  return {
    lines: all.length,
    unit: part(l => l.unit),
    browser: part(l => l.browser),
    both: part(l => l.unit || l.browser),
  }
}
const areaOf = file =>
  file.startsWith('src/features/')
    ? file.split('/').slice(0, 3).join('/')
    : dirname(file).split('/').slice(0, 2).join('/')
const files = [...reach]
const areas = [...new Set(files.map(([f]) => areaOf(f)))].sort()
const result = {
  total: count(files),
  areas: Object.fromEntries(areas.map(a => [a, count(files.filter(([f]) => areaOf(f) === a))])),
  missed: files
    .map(([file, of]) => ({ file, missed: [...of].filter(([, l]) => !l.unit && !l.browser).map(([line]) => line) }))
    .filter(f => f.missed.length)
    .sort((a, b) => b.missed.length - a.missed.length),
}
writeFileSync('reports/reach/result.json', JSON.stringify(result))
const show = (name, c) =>
  `${name.padEnd(34)} ${String(c.lines).padStart(6)} ${String(c.unit).padStart(6)}% ${String(c.browser).padStart(6)}% ${String(c.both).padStart(6)}%`
console.log(`${'Lines of'.padEnd(34)}  lines    unit  browser    both`)
for (const [name, c] of Object.entries(result.areas)) console.log(show(name, c))
console.log(show('all', result.total))

if (process.argv.includes('--write')) {
  const branches = json('reports/reach/unit/coverage-summary.json').total.branches
  const row = (name, c) => `| ${name} | ${c.lines} | ${c.unit}% | ${c.browser}% | ${c.both}% |`
  const text = `# Test coverage

Made by \`npm run test:reach\`; do not edit by hand. Every line of \`src\` that has something to run counts, also in files no test
opens. "Unit" are the Vitest tests, "browser" the signed-in screens on a rebuilt database (\`tests/screens\`). A line that ran is
not yet a line that is checked: how well the rules are checked is measured by the mutation tests (TESTING_STRATEGY.md).

- Lines reached by either: **${result.total.both}%** (goal 90%)
- Branches reached by the unit tests alone: **${Math.round(branches.pct * 10) / 10}%** (goal 85%)

| Part | Lines | Unit | Browser | Either |
| --- | ---: | ---: | ---: | ---: |
${Object.entries(result.areas)
  .map(([name, c]) => row(name, c))
  .join('\n')}
${row('**all**', result.total)}

## Files with the most lines no test reaches

| File | Lines |
| --- | ---: |
${result.missed
  .slice(0, 25)
  .map(f => `| ${f.file} | ${f.missed.length} |`)
  .join('\n')}

The database has its own tests, which run its functions inside PostgreSQL and are not counted here: see \`tests/db/README.md\`.
`
  writeFileSync(
    'docs/engineering/TEST_COVERAGE.md',
    await format(text, { ...(await resolveConfig('docs/x.md')), parser: 'markdown' }),
  )
}
