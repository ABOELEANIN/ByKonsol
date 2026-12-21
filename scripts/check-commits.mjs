// Checks commit messages against Conventional Commits 1.0 (see CONTRIBUTING.md).
// Usage: node scripts/check-commits.mjs <base-ref> [head-ref]
// Merge commits are skipped. Set COMMITS_STRICT=1 to fail on a bad message;
// otherwise each bad message is reported as a GitHub warning and the check passes.
import { execFileSync } from 'node:child_process'

const TYPES = ['feat', 'fix', 'refactor', 'perf', 'docs', 'test', 'build', 'ci', 'chore', 'revert', 'style']
const PATTERN = new RegExp(`^(${TYPES.join('|')})(\\([a-z0-9][a-z0-9-]*\\))?!?: \\S.{0,99}$`)

const [base, head = 'HEAD'] = process.argv.slice(2)
if (!base) {
  console.error('Usage: node scripts/check-commits.mjs <base-ref> [head-ref]')
  process.exit(2)
}

const log = execFileSync('git', ['log', '--no-merges', '--format=%h%x09%s', `${base}..${head}`], {
  encoding: 'utf8',
}).trim()
const commits = log ? log.split('\n').map(line => line.split('\t')) : []
const bad = commits.filter(([, subject]) => !PATTERN.test(subject))
const strict = process.env.COMMITS_STRICT === '1'

for (const [sha, subject] of bad) {
  const text = `Commit ${sha} "${subject}" does not follow <type>(<area>): <summary> (see CONTRIBUTING.md)`
  console.log(process.env.GITHUB_ACTIONS ? `::${strict ? 'error' : 'warning'}::${text}` : text)
}
console.log(`${commits.length} commit(s) checked, ${bad.length} not in Conventional Commits format.`)
process.exit(strict && bad.length ? 1 : 0)
