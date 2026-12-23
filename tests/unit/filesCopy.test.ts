import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyFiles, keyOf, lock, restoreFiles, unlock } from '../../scripts/files-copy/copy.mjs'
import { driveStore, supabaseStore } from '../../scripts/files-copy/stores.mjs'

type Item = { bucket: string; path: string; version: string; type: string }
const source = (files: Record<string, string>) => {
  const reads: string[] = []
  return {
    files,
    reads,
    list: async (): Promise<Item[]> =>
      Object.keys(files).map(k => ({
        bucket: k.split('/')[0],
        path: k.split('/').slice(1).join('/'),
        version: files[k],
        type: 'text/plain',
      })),
    get: async (f: Item) => {
      reads.push(f.path)
      return Buffer.from(files[`${f.bucket}/${f.path}`])
    },
  }
}
const store = () => {
  const kept = new Map<string, { name: string; data: Buffer }>()
  let n = 0
  return {
    kept,
    list: async () => [...kept].map(([id, e]) => ({ id, name: e.name })),
    get: async (id: string) => Buffer.from(kept.get(id)!.data),
    put: async (name: string, data: Buffer) => {
      kept.set(`id${++n}`, { name, data })
      return `id${n}`
    },
    remove: async (id: string) => void kept.delete(id),
  }
}
const night = (d: number) => new Date(Date.UTC(2027, 0, d, 1))
const restored = async (to: ReturnType<typeof store>, key: Buffer, until?: string) => {
  const files: Record<string, string> = {}
  await restoreFiles({
    to,
    key,
    until,
    save: async (f: Item, data: Buffer) => void (files[`${f.bucket}/${f.path}`] = data.toString()),
  })
  return files
}

describe('the second copy of the uploaded files', () => {
  let key: Buffer
  let from: ReturnType<typeof source>
  let to: ReturnType<typeof store>
  beforeAll(() => {
    key = keyOf('a passphrase for the tests only')
  })
  beforeEach(() => {
    from = source({
      'documents/a/invoice.pdf': 'invoice one',
      'documents/b.pdf': 'packing list',
      'whatsapp-media/c.jpg': 'picture',
    })
    to = store()
  })

  it('gives every file back as it was', async () => {
    expect(await copyFiles({ from, to, key, now: night(1) })).toMatchObject({ files: 3, added: 3, removed: 0 })
    expect(await restored(to, key)).toEqual(from.files)
  })

  it('shows neither a name nor a content in the store', async () => {
    await copyFiles({ from, to, key, now: night(1) })
    const all = [...to.kept.values()].map(e => e.name + e.data.toString('latin1')).join()
    for (const word of ['invoice', 'documents', 'packing', 'picture']) expect(all).not.toContain(word)
  })

  it('carries only what is new, and a file that was replaced', async () => {
    await copyFiles({ from, to, key, now: night(1) })
    from.reads.length = 0
    from.files['documents/b.pdf'] = 'packing list, second version'
    from.files['documents/new.pdf'] = 'new'
    expect(await copyFiles({ from, to, key, now: night(2) })).toMatchObject({ files: 4, added: 2 })
    expect(from.reads.sort()).toEqual(['b.pdf', 'new.pdf'])
    expect(await restored(to, key)).toEqual(from.files)
    expect((await restored(to, key, '2027-01-01T23'))['documents/b.pdf']).toBe('packing list')
  })

  it('makes a copy again that somebody deleted from the store', async () => {
    await copyFiles({ from, to, key, now: night(1) })
    const [id] = [...to.kept].find(([, e]) => e.name.startsWith('file-'))!
    to.kept.delete(id)
    await expect(restored(to, key)).rejects.toThrow('is missing')
    expect(await copyFiles({ from, to, key, now: night(2) })).toMatchObject({ added: 1 })
    expect(await restored(to, key)).toEqual(from.files)
  })

  it('keeps a deleted file for 30 days, then removes it', async () => {
    await copyFiles({ from, to, key, now: night(1) })
    delete from.files['documents/b.pdf']
    expect(await copyFiles({ from, to, key, now: night(20) })).toMatchObject({ files: 2, removed: 0 })
    expect(await restored(to, key, '2027-01-02')).toHaveProperty('documents/b.pdf')
    expect(await copyFiles({ from, to, key, now: night(40) })).toMatchObject({ files: 2, removed: 2 })
    expect(await restored(to, key)).toEqual(from.files)
  })

  it('changes nothing when Supabase suddenly shows no files', async () => {
    await copyFiles({ from, to, key, now: night(1) })
    const before = to.kept.size
    await expect(copyFiles({ from: source({}), to, key, now: night(40) })).rejects.toThrow('no files at all')
    expect(to.kept.size).toBe(before)
  })

  it('stops with another passphrase, and leaves the older copies', async () => {
    await copyFiles({ from, to, key, now: night(1) })
    const before = to.kept.size
    await expect(
      copyFiles({ from, to, key: keyOf('another passphrase of 24 letters'), now: night(2) }),
    ).rejects.toThrow()
    expect(to.kept.size).toBe(before)
    expect(() => keyOf('too short')).toThrow('24')
  })

  it('stops when the store does not give back what was written', async () => {
    const get = to.get
    to.get = async id => {
      const data = await get(id)
      data[data.length - 1] ^= 1
      return data
    }
    await expect(copyFiles({ from, to, key, now: night(1) })).rejects.toThrow()
    expect([...to.kept.values()].some(e => e.name.startsWith('list-'))).toBe(false)
  })

  it('notices a changed or exchanged copy', () => {
    const sealed = lock(key, 'one', Buffer.from('text'))
    expect(unlock(key, 'one', sealed).toString()).toBe('text')
    expect(() => unlock(key, 'two', sealed)).toThrow()
  })
})

describe('the two places of the copy', () => {
  afterEach(() => vi.unstubAllGlobals())
  const service = (answer: (url: URL, init: RequestInit) => unknown) => {
    const calls: string[] = []
    vi.stubGlobal('fetch', async (to: string, init: RequestInit = {}) => {
      const url = new URL(to)
      calls.push(`${init.method ?? 'GET'} ${url.pathname}`)
      const said = answer(url, init)
      return said instanceof Response
        ? said
        : new Response(said instanceof Buffer ? new Uint8Array(said) : JSON.stringify(said))
    })
    return calls
  }

  it('finds the files of every bucket, also in folders and beyond the first thousand', async () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ name: `f${i}`, id: `${i}`, updated_at: 't' }))
    service((url, init) => {
      if (url.pathname.endsWith('/bucket')) return [{ id: 'documents' }, { id: 'empty' }]
      const { prefix, offset } = JSON.parse(String(init.body))
      if (url.pathname.endsWith('/empty')) return []
      if (prefix === 'org')
        return [{ name: 'a b.pdf', id: 'x', updated_at: 't', metadata: { mimetype: 'application/pdf' } }]
      return offset ? [{ name: 'org', id: null }] : many
    })
    const files = await supabaseStore({ url: 'https://s.test', serviceKey: 'k' }).list()
    expect(files).toHaveLength(1001)
    expect(files.at(-1)).toEqual({ bucket: 'documents', path: 'org/a b.pdf', version: 'x t', type: 'application/pdf' })
  })

  it('names a copy in Drive only when its content is there', async () => {
    const calls = service(url =>
      url.pathname === '/token'
        ? { access_token: 't' }
        : url.search.includes('q=')
          ? { files: [{ id: 'home', name: 'x' }] }
          : { id: 'new' },
    )
    const drive = await driveStore({ clientId: 'c', clientSecret: 's', refreshToken: 'r' })
    calls.length = 0
    expect(await drive.put('file-1', Buffer.from('sealed'))).toBe('new')
    expect(calls).toEqual(['POST /drive/v3/files', 'PATCH /upload/drive/v3/files/new', 'PATCH /drive/v3/files/new'])
  })

  it('says which step was refused, without the answer of the service', async () => {
    service(() => new Response('secret-name.pdf', { status: 403 }))
    await expect(supabaseStore({ url: 'https://s.test', serviceKey: 'k' }).list()).rejects.toThrow(
      /^List of buckets: 403$/,
    )
  })
})
