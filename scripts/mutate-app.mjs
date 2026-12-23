// Do the unit tests notice mistakes? Stryker changes one thing at a time in the rules named in tests/unit/mutation.config.json
// (a > into a >=, a text into an empty one) and runs the tests that touch it. Fails when fewer than 80% of the mistakes are noticed.
// Usage: npm run test:mutation:app [-- "src/infra/http/*.ts"], about 5 minutes; the same for database rules: test:mutation:db.
// Stryker is installed in a copy of the repository, not in package.json: it is needed a few times a year, and the packages it
// brings along would otherwise be part of every install and every security scan.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const VERSION = '10.2.0'
const only = process.argv[2]
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
const copy = mkdtempSync(join(tmpdir(), 'mutation-'))
const run = (command, args) => execFileSync(command, args, { cwd: copy, stdio: 'inherit' })

let failed = false
try {
  const files = execFileSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  for (const f of files.split('\0').filter(Boolean)) cpSync(join(root, f), join(copy, f))
  run('npm', ['ci', '--no-audit', '--no-fund'])
  const tools = ['core', 'vitest-runner'].map(name => `@stryker-mutator/${name}@${VERSION}`)
  run('npm', ['install', '--no-save', '--no-audit', '--no-fund', ...tools])
  run('npx', ['stryker', 'run', 'tests/unit/mutation.config.json', ...(only ? ['--mutate', only] : [])])
} catch (e) {
  failed = true
  console.error(e.message)
} finally {
  rmSync(copy, { recursive: true, force: true })
}
process.exitCode = failed ? 1 : 0
