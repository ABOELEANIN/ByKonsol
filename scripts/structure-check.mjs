// Three weaknesses that a file move does not solve, measured so that they can only shrink (docs/adr/0011-structure-limits.md):
//   functions   functions and components of more than 300 lines
//   rawAccess   places outside a data/ folder that build their own database query on a table handle (xxxTable(db).select()...)
//               or name a database function in a text (callRpc(db, 'fn_x'))
//   complexity  per file, how far its functions together go over a complexity of 10 (ESLint counts the branches of each);
//               a block nested deeper than 3 counts as one more
// A new one, or one that grew, fails. Usage: node scripts/structure-check.mjs [--update]
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { relative } from 'node:path'
import parser from '@typescript-eslint/parser'
import { ESLint } from 'eslint'
import ts from 'typescript'

const BASE = 'scripts/structure-baseline.json'
const MAX_LINES = 300
const MAX_COMPLEXITY = 10
const MAX_DEPTH = 3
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

// Own settings, without the comments in the code: nobody can switch this count off for one function
const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ['**/*.ts', '**/*.tsx'],
      languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
      linterOptions: { noInlineConfig: true },
      rules: { complexity: ['error', MAX_COMPLEXITY], 'max-depth': ['error', MAX_DEPTH] },
    },
  ],
})
const complexity = {}
let complexFunctions = 0
for (const { filePath, messages } of await eslint.lintFiles(files)) {
  const over = messages
    .filter(m => m.ruleId === 'complexity')
    .map(m => Number(m.message.match(/complexity of (\d+)/)[1]))
  const deep = messages.filter(m => m.ruleId === 'max-depth').length
  complexFunctions += over.length
  if (over.length + deep) complexity[relative('.', filePath)] = over.reduce((sum, n) => sum + n - MAX_COMPLEXITY, deep)
}

const total = o => Object.values(o).reduce((a, b) => a + b, 0)
const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)))
const now = { functions: sorted(functions), rawAccess: sorted(rawAccess), complexity: sorted(complexity) }
// the day is shown on the ENGINEERING HEALTH screen
if (process.argv.includes('--update'))
  writeFileSync(BASE, JSON.stringify({ measuredOn: new Date().toISOString().slice(0, 10), ...now }, null, 2) + '\n')

const base = JSON.parse(readFileSync(BASE, 'utf8'))
console.log(
  `Functions over ${MAX_LINES} lines: ${Object.keys(functions).length} (agreed ${Object.keys(base.functions).length}).`,
)
console.log(`Own queries outside data/: ${total(rawAccess)} (agreed ${total(base.rawAccess)}).`)
console.log(
  `Functions over a complexity of ${MAX_COMPLEXITY}: ${complexFunctions}, together ${total(complexity)} over (agreed ${total(base.complexity)}).`,
)
const worse = ['functions', 'rawAccess', 'complexity'].flatMap(k =>
  Object.entries(now[k])
    .filter(([key, n]) => n > (base[k][key] || 0))
    .map(([key, n]) => `  ${key}: ${n}, agreed ${base[k][key] || (k === 'functions' ? MAX_LINES : 0)}`),
)
if (worse.length) {
  console.log(worse.join('\n'))
  console.log(
    'Split the function, give its rules a name in lib/, or move the query to data/ (docs/adr/0011-structure-limits.md).',
  )
  process.exit(1)
}
const better = k => Object.entries(base[k]).some(([key, n]) => (now[k][key] || 0) < n)
if (['functions', 'rawAccess', 'complexity'].some(better))
  console.log('Better than agreed: run `npm run structure:update` and commit scripts/structure-baseline.json.')
