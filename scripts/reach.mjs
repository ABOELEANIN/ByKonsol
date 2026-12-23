// Which lines of src the tests reach, unit tests and browser tests together. Usage: npm run test:reach
// (scripts/test-reach.sh runs the tests first); --write also writes docs/engineering/TEST_COVERAGE.md.
// The lines that count come from Vitest (every line with something to run, in files no test opens too). The browser and the
// server write down which parts of the build ran; the source maps of the build say which lines of src these are.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mergeScriptCovs } from '@bcoe/v8-coverage'
import { format, resolveConfig } from 'prettier'

const ROOT = process.cwd()
const json = file => JSON.parse(readFileSync(file, 'utf8'))
const filesOf = folder => (existsSync(folder) ? readdirSync(folder).map(f => join(folder, f)) : [])

/** src/... of a path in a source map (webpack://_N_E/./src/x.ts?1a2b, /home/me/app/src/x.ts); null for anything else. */
const own = source => {
  const path = source.replace(/\?.*$/, '')
  const at = path.lastIndexOf('/src/')
  return at < 0 || path.includes('node_modules') ? null : path.slice(at + 1)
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

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
/** The numbers of one entry of a source map (base 64, the last bit of a number is its sign). */
function numbers(entry) {
  const out = []
  let value = 0
  let shift = 0
  for (const c of entry) {
    const digit = DIGITS.indexOf(c)
    value += (digit & 31) << shift
    shift += 5
    if (digit & 32) continue
    out.push(value & 1 ? -(value >> 1) : value >> 1)
    value = shift = 0
  }
  return out
}

/** Every place of the build that a source map knows: offset in the build, file, line and column in src. */
function* places(code, sourceMap) {
  const names = sourceMap.sources.map(own)
  let [source, line, column, at] = [0, 0, 0, 0]
  const rows = code.split('\n')
  for (const [i, row] of sourceMap.mappings.split(';').entries()) {
    let inRow = 0
    for (const entry of row.split(',')) {
      const [a, b, c, d] = numbers(entry)
      if (a !== undefined) inRow += a
      if (b === undefined) continue
      source += b
      line += c
      column += d
      if (names[source]) yield { offset: at + inRow, name: names[source], line: line + 1, column }
    }
    at += (rows[i]?.length ?? 0) + 1
  }
}

/** How often each character of the build ran: the parts of a function are listed from the outside to the inside. */
function runs(length, functions) {
  const times = new Uint32Array(length)
  const size = f => f.ranges[0].endOffset - f.ranges[0].startOffset
  for (const { ranges } of [...functions].sort((a, b) => size(b) - size(a)))
    for (const { startOffset, endOffset, count } of ranges) times.fill(count, startOffset, endOffset)
  return times
}

// The build is small: many statements of src become one there. So each statement of src is looked up by its place.
const reach = new Map() // file -> line -> { unit, browser }
const statements = new Map() // file -> its statements
for (const [path, file] of Object.entries(json('reports/reach/unit/coverage-final.json'))) {
  const name = own(path)
  if (!name) continue
  const known = new Map()
  const directive = readFileSync(name, 'utf8').split('\n').indexOf("'use client'") + 1 // tells the build something, runs nothing
  const list = Object.entries(file.statementMap).flatMap(([id, { start, end }]) => {
    if (start.line === directive) return []
    const line = known.get(start.line) ?? { unit: false, browser: false }
    line.unit ||= file.s[id] > 0
    known.set(start.line, line)
    return [{ start, end, line }]
  })
  reach.set(name, known)
  statements.set(name, list)
}
const before = (a, b) => a.line < b.line || (a.line === b.line && a.column < (b.column ?? Infinity)) // null: to the end of the line
for (const [path, scripts] of ran()) {
  const code = readFileSync(path, 'utf8')
  const times = runs(code.length, mergeScriptCovs(scripts.map(s => ({ ...s, url: path }))).functions)
  const byFile = Map.groupBy(places(code, json(`${path}.map`)), place => place.name)
  for (const [name, list] of byFile) {
    list.sort((a, b) => a.line - b.line || a.column - b.column)
    for (const { start, end, line } of statements.get(name) ?? []) {
      if (line.browser) continue
      const first = list.find(place => !before(place, start))
      if (first && before(first, end)) line.browser = times[first.offset] > 0
    }
  }
}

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
