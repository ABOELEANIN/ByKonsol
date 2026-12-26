// Writes which tests ran on exactly one state of the source, read from the logs of GitHub Actions. Nothing is typed in.
// Usage: node scripts/release-evidence.mjs <repository> <commit> [other commit with the same files ...] > release-evidence.json
// A pull request is tested on its own commit, and the commit on main holds the same files: its runs count only when the
// Git tree (the fingerprint of all files) is the same. Needs the GitHub command line tool with the right to read.
import { execFileSync } from 'node:child_process'

const [repository, commit, ...others] = process.argv.slice(2)
if (!commit) throw new Error('Usage: node scripts/release-evidence.mjs <repository> <commit> [other commit ...]')

const run = (tool, ...args) => execFileSync(tool, args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).trim()
// Newer versions of the tool refuse a log with colours unless this is said; older versions do not know the word
function logOf(job) {
  const path = `repos/${repository}/actions/jobs/${job}/logs`
  const knows = run('gh', 'api', '--help').includes('--allow-escape-sequences')
  return run('gh', 'api', ...(knows ? ['--allow-escape-sequences'] : []), path)
}
const git = (...args) => run('git', ...args)
const api = path => JSON.parse(run('gh', 'api', `repos/${repository}/${path}`))
const treeOf = ref => git('rev-parse', `${ref}^{tree}`)

const sha = git('rev-parse', commit)
const tree = treeOf(sha)
const commits = [sha, ...others.map(ref => git('rev-parse', ref))]
for (const other of commits)
  if (treeOf(other) !== tree) throw new Error(`${other} does not hold the same files as ${sha}`)

// What a log says about its tests: name, then the pattern with one group per number
const COUNTS = [
  ['unitTests', /Tests\s+(?:(\d+) failed \| )?(\d+) passed(?: \| (\d+) skipped)?/, ['failed', 'passed', 'skipped']],
  ['databaseChecks', /(\d+) checks, (\d+) failed/, ['total', 'failed']],
  ['operationCases', /(\d+) operations, (\d+) of (\d+) cases proven/, ['operations', 'proven', 'total']],
  ['tenantAccess', /(\d+) tables and (\d+) functions tried as (\d+) kinds of people; (\d+) problems/, ['tables', 'functions', 'people', 'problems']], // prettier-ignore
  ['roleRights', /(\d+) table rights and (\d+) functions tried as (\d+) kinds of people; (\d+) problems/, ['rights', 'functions', 'people', 'problems']], // prettier-ignore
  ['coverageOfLines', /Lines\s+: ([\d.]+)%/, ['percent']],
  ['coverageOfBranches', /Branches\s+: ([\d.]+)%/, ['percent']],
  ['postgres', /starting PostgreSQL ([\d.]+)/, ['version']],
]
const clean = log => log.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '') // colours

function countsOf(log) {
  const found = {}
  for (const [name, pattern, fields] of COUNTS) {
    const match = log.match(pattern)
    if (match) found[name] = Object.fromEntries(fields.map((field, i) => [field, Number(match[i + 1] ?? 0)]))
  }
  // the browser tests report once per part
  const sum = word => [...log.matchAll(new RegExp(`^\\S+\\s+(\\d+) ${word}(?: \\(|$)`, 'gm'))].reduce((n, m) => n + Number(m[1]), 0) // prettier-ignore
  const browser = Object.fromEntries(['passed', 'failed', 'skipped', 'flaky'].map(word => [word, sum(word)]))
  if (browser.passed + browser.failed > 0) found.browserTests = browser
  return found
}

const jobOf = job => ({
  name: job.name,
  result: job.conclusion,
  finishedAt: job.completed_at,
  machine: job.labels?.join(', '),
  url: job.html_url,
  steps: job.steps.map(step => `${step.conclusion}: ${step.name}`),
  // a job that was skipped wrote nothing down
  counts: job.conclusion === 'skipped' ? {} : countsOf(clean(logOf(job.id))),
})

const runs = commits
  .flatMap(ref => api(`actions/runs?head_sha=${ref}&per_page=100`).workflow_runs)
  .filter(r => r.status === 'completed' && r.conclusion !== 'skipped' && r.name !== 'Release') // Release writes this file
const stopped = runs.filter(r => r.conclusion === 'cancelled')
const newest = new Map() // one run per workflow: the last one
for (const r of runs.filter(one => !stopped.includes(one)).sort((a, b) => a.created_at.localeCompare(b.created_at)))
  newest.set(r.name, r)

const migrations = git('ls-tree', '--name-only', sha, 'supabase/migrations/').split('\n')
const versionOf = JSON.parse(git('show', `${sha}:package.json`))
const lock = JSON.parse(git('show', `${sha}:package-lock.json`)).packages
const versions = Object.keys({ ...versionOf.dependencies, ...versionOf.devDependencies })
  .sort()
  .map(name => [name, lock[`node_modules/${name}`]?.version])

const evidence = {
  about:
    'Which tests ran on exactly these files. Read from the logs of GitHub Actions by scripts/release-evidence.mjs.',
  repository,
  commit: sha,
  tree,
  testedCommitsWithTheSameFiles: commits,
  applicationVersion: git('describe', '--tags', '--always', sha),
  databaseMigration: migrations
    .at(-1)
    .split('/')
    .at(-1)
    .replace(/\.sql$/, ''),
  databaseMigrations: migrations.length,
  writtenAt: new Date().toISOString(),
  dependencies: Object.fromEntries(versions),
  runs: [...newest.values()].map(r => ({
    workflow: r.name,
    result: r.conclusion,
    commit: r.head_sha,
    event: r.event,
    startedAt: r.run_started_at,
    url: r.html_url,
    jobs: api(`actions/runs/${r.id}/jobs?per_page=100`).jobs.map(jobOf),
  })),
  // Runs that were stopped before the end prove nothing; they are named so that nobody counts them
  stoppedBeforeTheEnd: stopped.map(r => ({
    workflow: r.name,
    commit: r.head_sha,
    startedAt: r.run_started_at,
    url: r.html_url,
  })),
  knownLimitations: 'docs/engineering/KNOWN_LIMITATIONS.md',
}
process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`)
