// The export of all code: the same files give the same digest whatever the commit is called, one changed file is one change.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { compare, exportOf } from '../../scripts/export-code.mjs'

let folder: string
const git = (...args: string[]) =>
  execFileSync('git', ['-C', folder, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args])
const put = (path: string, data: string | Buffer) => {
  writeFileSync(join(folder, path), data)
  git('add', path)
}
const commit = (message: string) => {
  git('commit', '-q', '--allow-empty', '--no-gpg-sign', '-m', message)
  return exportOf(folder, 'HEAD')
}
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'export-'))
  git('init', '-q')
  mkdirSync(join(folder, 'supabase/migrations'), { recursive: true })
  put('supabase/migrations/20260101000000_first.sql', 'select 1;\n')
  put('app.ts', 'export const a = 1\nexport const b = 2\n')
  put('sea.bin', Buffer.from([1, 0, 2]))
})
afterAll(() => rmSync(folder, { recursive: true, force: true }))

it('scenario 33: another commit with the same files is the same content', () => {
  const first = commit('first')
  const second = commit('only a new name')
  expect(first).toMatchObject({ file_count: 2, line_count: 3, last_migration: '20260101000000' })
  expect(first.other_files).toMatchObject([{ path: 'sea.bin', bytes: 3 }])
  expect(second.source_commit).not.toBe(first.source_commit)
  expect(second.content_digest).toBe(first.content_digest)
  expect(compare(first, second)).toMatchObject({ sameLabel: false, sameContent: true, changed: [] })
  expect(compare(first, { ...first, source_commit: 'another label' })).toMatchObject({ sameContent: true })
})

it('scenario 33: one changed file is exactly one change, also in a picture', () => {
  const before = exportOf(folder, 'HEAD')
  put('app.ts', 'export const a = 1\nexport const b = 3\n')
  const text = commit('one line')
  expect(compare(before, text)).toMatchObject({ sameContent: false, changed: ['app.ts'], added: [], removed: [] })
  put('sea.bin', Buffer.from([1, 0, 3]))
  expect(compare(text, commit('one byte')).changed).toEqual(['sea.bin'])
})

it('an older export without pictures says what it could not compare', () => {
  const now = exportOf(folder, 'HEAD')
  const old = {
    source_commit: now.source_commit,
    files: now.files.map((f: { path: string; code: string }) => ({ path: f.path, code: f.code })),
  }
  expect(compare(old, now)).toMatchObject({ sameContent: true, notCompared: ['sea.bin'] })
})

it('scenario 33: something that looks like a key stops the export', () => {
  put('keys.ts', `export const key = '${['sb', 'secret', 'x'.repeat(24)].join('_')}'\n`)
  expect(() => commit('a key')).toThrow('keys.ts holds something that looks like a key')
})
