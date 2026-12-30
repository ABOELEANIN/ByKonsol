// The way back into Supabase for the daily copy of the uploaded files (files-copy.py of the backup repository makes the copy).
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { restore } from '../../scripts/files-copy/restore.mjs'

const files: Record<string, string> = {
  'documents/a/invoice.pdf': 'invoice one',
  'documents/b.pdf': 'packing list',
  'mail/صورة 1.jpg': 'picture',
}

it('puts the uploaded files back into Supabase, and a damaged copy not', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'files copy '))
  mkdirSync(path.join(folder, 'current'))
  const list = Object.entries(files).map(([name, content], i) => {
    writeFileSync(path.join(folder, 'current', `${i}.pdf`), content)
    const [bucket, ...rest] = name.split('/')
    const sha256 = createHash('sha256').update(content).digest('hex')
    return { bucket, path: rest.join('/'), version: '1', type: null, size: content.length, sha256, place: `${i}.pdf` }
  })
  writeFileSync(path.join(folder, 'list.json'), JSON.stringify({ made: '2026-12-30T01:00:00Z', files: list }))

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
  try {
    const to = { folder, url: `http://127.0.0.1:${(supabase.address() as AddressInfo).port}`, serviceKey: 'k' }
    expect(await restore(to)).toContain('2 files, 1 were there already')
    expect(back).toEqual({ 'documents/a/invoice.pdf': 'invoice one', 'mail/صورة 1.jpg': 'picture' })
    writeFileSync(path.join(folder, 'current', '1.pdf'), 'changed')
    await expect(restore(to)).rejects.toThrow('is not what was copied')
  } finally {
    supabase.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
