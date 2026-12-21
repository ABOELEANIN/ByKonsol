// Prints a changelog section, grouped by Conventional Commits type, for the commits since a tag.
// Usage: node scripts/changelog.mjs [from-ref] [to-ref]
// Without from-ref it starts at the latest tag (or the first commit when there is none).
import { execFileSync } from 'node:child_process'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

let [from, to = 'HEAD'] = process.argv.slice(2)
if (!from) {
  try {
    from = git('describe', '--tags', '--abbrev=0', to)
  } catch {
    from = ''
  }
}
const range = from ? `${from}..${to}` : to

const GROUPS = [
  ['feat', 'New features'],
  ['fix', 'Fixes'],
  ['perf', 'Speed'],
  ['refactor', 'Code structure'],
  ['docs', 'Documentation'],
  ['test', 'Tests'],
  ['build', 'Build and dependencies'],
  ['ci', 'Checks'],
]
const PATTERN = /^(\w+)(?:\(([^)]+)\))?(!?): (.+)$/

const lines = git('log', '--no-merges', '--format=%h%x09%s', range)
const entries = lines ? lines.split('\n').map(l => l.split('\t')) : []
const byType = new Map()
const breaking = []
const other = []
for (const [sha, subject] of entries) {
  const m = PATTERN.exec(subject)
  if (!m) {
    other.push(`- ${subject} (${sha})`)
    continue
  }
  const [, type, area, bang, summary] = m
  const line = `- ${area ? `**${area}:** ` : ''}${summary} (${sha})`
  if (bang) breaking.push(line)
  if (!byType.has(type)) byType.set(type, [])
  byType.get(type).push(line)
}

const out = [`## ${to} (${new Date().toISOString().slice(0, 10)})`, '']
if (breaking.length) out.push('### Breaking changes', '', ...breaking, '')
for (const [type, title] of GROUPS) {
  const list = byType.get(type)
  if (list?.length) out.push(`### ${title}`, '', ...list, '')
}
if (other.length) out.push('### Other', '', ...other, '')
console.log(out.join('\n'))
