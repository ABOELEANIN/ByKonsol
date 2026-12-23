// The nightly copy of the uploaded files on the owner's computer: the real Windows script against a small server that answers
// like the function files-copy, and the way back into Supabase. The machines of GitHub have PowerShell; a computer without it
// leaves these tests out.
import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { restore } from '../../scripts/files-copy/restore.mjs'

const PWSH = process.env.PWSH || 'pwsh'
const there = process.env.CI || !spawnSync(PWSH, ['-v']).error
const KEY = 'ab'.repeat(32)
const md5 = (s: string) => createHash('md5').update(s).digest('hex')

describe.runIf(there)('the copy of the uploaded files', { timeout: 60_000 }, () => {
  let files: Record<string, string>
  let broken: string[]
  let reads: string[]
  let done: unknown[]
  let server: Server
  let base: string
  let root: string

  beforeEach(async () => {
    files = {
      'documents/a/invoice.pdf': 'invoice one',
      'documents/b.pdf': 'packing list',
      'mail/صورة 1.jpg': 'picture',
    }
    broken = []
    reads = []
    done = []
    server = createServer(async (req, res) => {
      if (req.method === 'GET') {
        const name = decodeURIComponent(req.url!.slice(1))
        reads.push(name)
        return res.end(broken.includes(name) ? 'half' : files[name])
      }
      let text = ''
      for await (const part of req) text += part
      const body = JSON.parse(text)
      res.setHeader('content-type', 'application/json; charset=utf-8')
      if (body.key !== KEY) return res.writeHead(404).end('{"ok":false}')
      if (body.done) return res.end(JSON.stringify({ ok: !!done.push(body.done) }))
      const list = Object.entries(files).map(([name, content]) => ({
        bucket: name.split('/')[0],
        path: name.split('/').slice(1).join('/'),
        version: md5(content),
        md5: md5(content),
        size: Buffer.byteLength(content),
        type: 'text/plain',
        url: `${base}/${encodeURIComponent(name)}`,
      }))
      res.end(JSON.stringify({ ok: true, files: list }))
    })
    await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    root = mkdtempSync(path.join(tmpdir(), 'files copy '))
    cpSync('scripts/files-copy/files-copy.ps1', path.join(root, 'files-copy.ps1'))
    writeFileSync(path.join(root, 'key.txt'), lock(KEY))
  })
  afterEach(() => {
    server.close()
    rmSync(root, { recursive: true, force: true })
  })

  let locked = ''
  const lock = (key: string) => {
    if (key === KEY && locked) return locked
    const made = spawnSync(PWSH, [
      '-NoProfile',
      '-Command',
      `ConvertTo-SecureString ${key} -AsPlainText -Force | ConvertFrom-SecureString`,
    ])
    const text = made.stdout.toString().trim()
    if (key === KEY) locked = text
    return text
  }
  const night = () =>
    new Promise<{ code: number; said: string }>(end =>
      execFile(
        PWSH,
        ['-NoProfile', '-NonInteractive', '-File', path.join(root, 'files-copy.ps1'), '-Address', base],
        (e, out, err) => end({ code: e ? Number(e.code) : 0, said: out + err }),
      ),
    )
  const inFolder = (dir: string) =>
    existsSync(path.join(root, dir))
      ? Object.fromEntries(
          readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })
            .filter(e => e.isFile())
            .map(e => {
              const full = path.join(e.parentPath, e.name)
              return [path.relative(path.join(root, dir), full), readFileSync(full, 'utf8')]
            }),
        )
      : {}
  const old = () => Object.entries(inFolder('old')).map(([k, v]) => [k.replace(/^[^/]+\//, ''), v])

  it('is the same as in Supabase, carries only what is new, and keeps what was replaced or deleted', async () => {
    expect(await night()).toMatchObject({ code: 0, said: expect.stringContaining('3 files') })
    expect(inFolder('current')).toEqual(files)
    expect(done).toEqual([{ files: 3, bytes: 30 }])

    reads.length = 0
    files['documents/b.pdf'] = 'packing list, second version'
    delete files['mail/صورة 1.jpg']
    expect((await night()).code).toBe(0)
    expect(reads).toEqual(['documents/b.pdf'])
    expect(inFolder('current')).toEqual(files)
    expect(old().sort()).toEqual([
      ['documents/b.pdf', 'packing list'],
      ['mail/صورة 1.jpg', 'picture'],
    ])
  })

  it('fetches a damaged or lost copy again, and throws old files away after 30 days', async () => {
    await night()
    writeFileSync(path.join(root, 'current/documents/b.pdf'), 'packing lisX')
    rmSync(path.join(root, 'current/documents/a/invoice.pdf'))
    mkdirSync(path.join(root, 'old/2020-01-01_010000/documents'), { recursive: true })
    writeFileSync(path.join(root, 'old/2020-01-01_010000/documents/x.pdf'), 'x')
    expect(await night()).toMatchObject({ code: 0, said: expect.stringContaining('2 new') })
    expect(inFolder('current')).toEqual(files)
    expect(old()).toEqual([['documents/b.pdf', 'packing lisX']])
  })

  it('says so when a file does not arrive whole, copies the others, and is not counted as done', async () => {
    await night()
    files['documents/a/invoice.pdf'] = 'invoice two'
    files['documents/c.pdf'] = 'new one'
    broken = ['documents/a/invoice.pdf']
    const bad = await night()
    expect(bad).toMatchObject({ code: 1, said: expect.stringContaining('documents/a/invoice.pdf') })
    expect(existsSync(path.join(root, 'COPY FAILED.txt'))).toBe(true)
    expect(inFolder('current')).toEqual({ ...files, 'documents/a/invoice.pdf': 'invoice one' })
    expect(done).toHaveLength(1)
    broken = []
    expect((await night()).code).toBe(0)
    expect(existsSync(path.join(root, 'COPY FAILED.txt'))).toBe(false)
    expect(inFolder('current')).toEqual(files)
  })

  it('changes nothing when Supabase shows no files at all, or refuses the key', async () => {
    await night()
    const before = inFolder('current')
    files = {}
    expect(await night()).toMatchObject({ code: 1, said: expect.stringContaining('no files at all') })
    writeFileSync(path.join(root, 'key.txt'), lock('cd'.repeat(32)))
    expect((await night()).code).toBe(1)
    expect(inFolder('current')).toEqual(before)
  })

  it('gives names that Windows cannot keep a short name, and never leaves its folder', async () => {
    const long = `documents/${'long '.repeat(45)}name.pdf`
    files = {
      'documents/../../outside.pdf': 'a',
      'documents/what?.pdf': 'b',
      [long]: 'c',
      'documents/A.pdf': 'd',
      'documents/a.pdf': 'e',
    }
    expect((await night()).code).toBe(0)
    const kept = inFolder('current')
    expect(Object.values(kept).sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(Object.keys(kept).filter(k => !k.startsWith('short names/'))).toHaveLength(1)
    expect(Object.keys(kept).every(k => path.join(root, 'current', k).length < 245)).toBe(true)
    expect(existsSync(path.join(root, '..', 'outside.pdf'))).toBe(false)
    const list = readFileSync(path.join(root, 'list of files.csv'), 'utf8')
    for (const name of Object.keys(files)) expect(list).toContain(name.slice(name.indexOf('/') + 1))
  })

  it('goes back into Supabase, and a damaged copy does not', async () => {
    await night()
    const back: Record<string, string> = {}
    const supabase = createServer(async (req, res) => {
      const name = decodeURIComponent(req.url!.replace('/storage/v1/object/', ''))
      let text = ''
      for await (const part of req) text += part
      if (name === 'documents/b.pdf') return res.writeHead(400).end('{"error":"Duplicate"}')
      back[name] = text
      res.end('{}')
    })
    await new Promise<void>(ready => supabase.listen(0, '127.0.0.1', ready))
    const to = { folder: root, url: `http://127.0.0.1:${(supabase.address() as AddressInfo).port}`, serviceKey: 'k' }
    expect(await restore(to)).toContain('2 files, 1 were there already')
    expect(back).toEqual({ 'documents/a/invoice.pdf': 'invoice one', 'mail/صورة 1.jpg': 'picture' })
    writeFileSync(path.join(root, 'current/documents/b.pdf'), 'changed')
    await expect(restore(to)).rejects.toThrow('is not what was copied')
    supabase.close()
  })
})
