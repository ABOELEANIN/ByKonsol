// The whole app at one commit in one JSON file, and what differs between two such files.
// The digest is made from the paths and contents only: the same files give the same digest, whatever the commit is called.
// Usage: node scripts/export-code.mjs <git ref> > export.json
//        node scripts/export-code.mjs --compare <older.json> <newer.json>
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'

const LANGUAGES = {
  ...{ ts: 'ts', tsx: 'tsx', js: 'js', mjs: 'js', mts: 'ts', css: 'css', sql: 'sql', md: 'markdown', json: 'json' },
  ...{ webmanifest: 'json', yml: 'yaml', yaml: 'yaml', sh: 'bash', py: 'python' },
}
// What a key looks like. The checks of GitHub look at every commit too; this is the last door before a file is handed on.
const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bsb_secret_[A-Za-z0-9_-]{20,}/,
  /\bgh[pousr]_[A-Za-z0-9]{36}/,
  /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{20,}/,
]
const sha = data => createHash('sha256').update(data).digest('hex')
const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
const digestOf = list => sha(list.map(f => `${f.path}\0${f.sha256}\n`).join(''))
/** Every path of an export with the digest of its content; exports from before release 42 have the text only */
const contents = doc =>
  [
    ...doc.files.map(f => ({ path: f.path, sha256: f.sha256 ?? sha(f.code) })),
    ...(doc.other_files ?? []).map(f => ({ path: f.path, sha256: f.sha256 })),
  ].sort(byPath)

/** All files of the repository at one commit: the texts in full, pictures and models with their size and digest */
export function exportOf(repository, ref) {
  const git = (args, input) =>
    execFileSync('git', ['-C', repository, ...args], { input, maxBuffer: 1024 * 1024 * 1024 })
  const commit = git(['rev-parse', `${ref}^{commit}`])
    .toString()
    .trim()
  // "<mode> blob <object>\t<path>": the objects are then read in one go, one call per file would take minutes
  const entries = git(['ls-tree', '-r', '-z', commit]).toString().split('\0').filter(Boolean)
  const blobs = entries.map(e => e.split('\t')).filter(([about]) => about.split(' ')[1] === 'blob')
  const paths = blobs.map(([, path]) => path)
  const all = git(['cat-file', '--batch'], blobs.map(([about]) => `${about.split(' ')[2]}\n`).join(''))
  let at = 0
  const [files, other] = [[], []]
  for (const path of paths) {
    const start = all.indexOf(10, at) + 1
    const size = Number(all.subarray(at, start).toString().trim().split(' ')[2])
    const data = all.subarray(start, start + size)
    at = start + size + 1
    if (data.includes(0)) {
      other.push({ path, bytes: data.length, sha256: sha(data) })
      continue
    }
    const code = data.toString('utf8')
    if (SECRETS.some(s => s.test(code)))
      throw new Error(`${path} holds something that looks like a key. Nothing is exported.`)
    const lines = code ? code.split('\n').length - (code.endsWith('\n') ? 1 : 0) : 0
    files.push({ path, language: LANGUAGES[extname(path).slice(1)] ?? '', lines, code, sha256: sha(data) })
  }
  const doc = {
    ...{
      title: 'MyLogistics by ByKONSOL: all code',
      source_commit: commit,
      date: new Date().toISOString().slice(0, 10),
    },
    ...{
      last_migration:
        paths
          .filter(p => /^supabase\/migrations\/\d+_/.test(p))
          .at(-1)
          ?.match(/\d+/)?.[0] ?? null,
    },
    ...{ file_count: files.length, line_count: files.reduce((n, f) => n + f.lines, 0) },
  }
  return { ...doc, content_digest: digestOf(contents({ files, other_files: other })), files, other_files: other }
}

/** What changed between two exports. A path that one of them could not know, because it left pictures out, is said apart. */
export function compare(older, newer) {
  const [before, now] = [older, newer].map(d => new Map(contents(d).map(f => [f.path, f.sha256])))
  const unknown = older.other_files ? [] : (newer.other_files ?? []).map(f => f.path)
  const added = [...now.keys()].filter(p => !before.has(p) && !unknown.includes(p))
  const removed = [...before.keys()].filter(p => !now.has(p))
  const changed = [...now].filter(([p, s]) => before.has(p) && before.get(p) !== s).map(([p]) => p)
  return {
    ...{ from: older.source_commit, to: newer.source_commit, sameLabel: older.source_commit === newer.source_commit },
    ...{
      sameContent: !added.length && !removed.length && !changed.length,
      added,
      removed,
      changed,
      notCompared: unknown,
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [first, ...rest] = process.argv.slice(2)
  if (!first) throw new Error('Usage: node scripts/export-code.mjs <git ref> | --compare <older.json> <newer.json>')
  const answer =
    first === '--compare'
      ? compare(...rest.map(f => JSON.parse(readFileSync(f, 'utf8'))))
      : exportOf(process.cwd(), first)
  process.stdout.write(`${JSON.stringify(answer, null, 1)}\n`)
}
