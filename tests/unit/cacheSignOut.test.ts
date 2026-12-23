// Signing out leaves nothing of an organization in the browser; a change of rights empties the copies made with the old ones.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PRIVATE_KEYS } from '@/infra/cache/privateKeys'

/** The few parts of IndexedDB that the caches use, kept in maps: database name -> key -> value. */
const disk = new Map<string, Map<string, unknown>>()
function fakeIndexedDb() {
  const later = (f: () => void) => setTimeout(f, 0)
  return {
    open: (name: string) => {
      const rows = disk.get(name) ?? new Map<string, unknown>()
      disk.set(name, rows)
      const store = {
        get: (k: string) => ({ result: rows.get(k) }),
        put: (v: unknown, k: string) => void rows.set(k, v),
        delete: (k: string) => void rows.delete(k),
        clear: () => rows.clear(),
        getAllKeys: () => ({ result: [...rows.keys()] }),
      }
      const db = {
        close: () => {},
        transaction: () => {
          const tx = { objectStore: () => store, oncomplete: () => {} }
          later(() => tx.oncomplete())
          return tx
        },
      }
      const request = { result: db, onsuccess: () => {} }
      later(() => request.onsuccess())
      return request
    },
  }
}

const V = {
  'mdx:CUR': 1,
  'mdx:CNT': 1,
  'mdx:UOM': 1,
  'mdx:INC': 1,
  'partners:t': 1,
  'items:i': 1,
  'mdx:UNL': 1,
  'mdx:HSC': 1,
}
const local = new Map<string, string>()
const keys = (db: string) => [...(disk.get(db)?.keys() ?? [])].sort()

async function signIn(ctx: string) {
  vi.resetModules()
  const versions = { ctx, uid: 'u', tenant: 't', item_company: 'i', all: false, v: V }
  const cache = await import('@/infra/cache/bcache')
  cache.wrapClient({
    rpc: async (fn: string) => ({ data: fn === 'fn_cache_versions' ? versions : [], error: null }),
  })
  await cache.sync(true)
  await vi.waitFor(() => expect(keys('byk-cache')).toContain('hs'))
  return cache
}
function useTheApp() {
  // the databases exist: an earlier sign-in opened them
  disk.get('byk-last')!.set('orders', { uid: 'u', data: ['PO-1'] })
  disk.get('byk-map')!.set('u|en|ships', { uid: 'u', data: ['ship'] })
  disk.get('byk-cache')!.set('set:get:|/rest/v1/ui_table_layouts', { uid: 'u' })
  for (const k of PRIVATE_KEYS) local.set(k, 'PO-1')
  local.set('byk-theme', 'dark')
}

describe('what stays in the browser', () => {
  beforeEach(() => {
    disk.clear()
    local.clear()
    vi.stubGlobal('window', {})
    vi.stubGlobal('indexedDB', fakeIndexedDb())
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => local.get(k) ?? null,
      setItem: (k: string, v: string) => void local.set(k, v),
      removeItem: (k: string) => void local.delete(k),
    })
  })

  it('after signing out: reference lists only', async () => {
    const cache = await signIn('rights 1')
    expect(keys('byk-cache')).toEqual(expect.arrayContaining(['partners', 'mdx:PRT', 'items:en']))
    useTheApp()
    await cache.clearCache()
    expect(keys('byk-cache')).toEqual(
      ['__meta', 'hs', 'master:incoterms', 'master:uoms', 'mdx:CNT', 'mdx:CUR', 'mdx:INC', 'mdx:UOM', 'ports'].sort(),
    )
    expect(keys('byk-last')).toEqual([])
    expect(keys('byk-map')).toEqual([])
    expect([...local.keys()]).toEqual(['byk-theme'])
  })

  it('after a change of rights: nothing that was made with the old rights', async () => {
    await signIn('rights 1')
    useTheApp()
    await signIn('rights 2')
    expect(keys('byk-last')).toEqual([])
    expect(keys('byk-map')).toEqual([])
    expect(keys('byk-cache')).not.toContain('set:get:|/rest/v1/ui_table_layouts')
  })

  it('with the same rights: everything', async () => {
    await signIn('rights 1')
    useTheApp()
    await signIn('rights 1')
    expect(keys('byk-last')).toEqual(['orders'])
    expect(keys('byk-map')).toEqual(['u|en|ships'])
  })
})
