// Two weaknesses that a file move does not solve, measured so that they can only shrink (docs/adr/0011-structure-limits.md):
//   functions   functions and components of more than 300 lines
//   rawAccess   places outside a data/ folder that build their own database query on a table handle (xxxTable(db).select()...)
//               or name a database function in a text (callRpc(db, 'fn_x'))
// A new one, or one that grew, fails. Usage: node scripts/structure-check.mjs [--update]
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import ts from 'typescript'

const BASE = 'scripts/structure-baseline.json'
const MAX_LINES = 300
const files = execSync("git ls-files -co --exclude-standard 'src/*.ts' 'src/*.tsx'", { encoding: 'utf8' })
  .split('\n')
  .filter(f => f && !f.endsWith('database.types.ts'))

const functions = {}
const rawAccess = {}
for (const file of files) {
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  // only what comes from a data/ folder (directly, or through a feature's api.ts or pages.ts) is a query; a function with such
  // a name that a screen declares draws a table
  const handles = new Set()
  for (const node of src.statements) {
    if (!ts.isImportDeclaration(node) || !/\/(data(\/.*)?|api|pages)$/.test(node.moduleSpecifier.text)) continue
    const names = node.importClause?.namedBindings
    if (names && ts.isNamedImports(names)) names.elements.forEach(e => handles.add(e.name.text))
  }
  const line = pos => src.getLineAndCharacterOfPosition(pos).line
  const visit = node => {
    if (ts.isFunctionLike(node) && node.body) {
      const name = node.name?.getText() ?? (ts.isVariableDeclaration(node.parent) ? node.parent.name.getText() : '')
      const lines = line(node.end) - line(node.getStart()) + 1
      if (name && lines > MAX_LINES) functions[`${file} ${name}`] = lines
    }
    if (ts.isCallExpression(node) && /^(\w+(Table|Bucket)|callRpc)$/.test(node.expression.getText())) {
      if (!file.includes('/data/') && handles.has(node.expression.getText()))
        rawAccess[file] = (rawAccess[file] || 0) + 1
    }
    ts.forEachChild(node, visit)
  }
  visit(src)
}
const total = o => Object.values(o).reduce((a, b) => a + b, 0)
const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)))
const now = { functions: sorted(functions), rawAccess: sorted(rawAccess) }
// the day is shown on the ENGINEERING HEALTH screen
if (process.argv.includes('--update'))
  writeFileSync(BASE, JSON.stringify({ measuredOn: new Date().toISOString().slice(0, 10), ...now }, null, 2) + '\n')

const base = JSON.parse(readFileSync(BASE, 'utf8'))
console.log(
  `Functions over ${MAX_LINES} lines: ${Object.keys(functions).length} (agreed ${Object.keys(base.functions).length}).`,
)
console.log(`Own queries outside data/: ${total(rawAccess)} (agreed ${total(base.rawAccess)}).`)
const worse = ['functions', 'rawAccess'].flatMap(k =>
  Object.entries(now[k])
    .filter(([key, n]) => n > (base[k][key] || 0))
    .map(([key, n]) => `  ${key}: ${n}, agreed ${base[k][key] || (k === 'functions' ? MAX_LINES : 0)}`),
)
if (worse.length) {
  console.log(worse.join('\n'))
  console.log(
    'Split the function, or move the query to the data/ folder of the feature (docs/adr/0011-structure-limits.md).',
  )
  process.exit(1)
}
const better = k => Object.entries(base[k]).some(([key, n]) => (now[k][key] || 0) < n)
if (better('functions') || better('rawAccess'))
  console.log('Better than agreed: run `npm run structure:update` and commit scripts/structure-baseline.json.')
