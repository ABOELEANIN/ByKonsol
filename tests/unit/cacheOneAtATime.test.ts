import { beforeEach, describe, expect, it, vi } from 'vitest'

// The lists of the browser cache must load one at a time: six at once kept the database so busy that
// pages opened meanwhile waited many seconds (23 Dec 2026).
const versions = {
  ctx: 'c',
  uid: 'u',
  tenant: 't',
  item_company: 'i',
  all: false,
  v: {
    'mdx:CUR': 1,
    'mdx:CNT': 1,
    'mdx:UOM': 1,
    'mdx:INC': 1,
    'partners:t': 1,
    'items:i': 1,
    'mdx:UNL': 1,
    'mdx:HSC': 1,
  },
}

async function start(fails: string[] = []) {
  vi.resetModules()
  const seen = { calls: [] as string[], running: 0, most: 0 }
  const client = {
    rpc: async (fn: string, args?: { p_code?: string }) => {
      if (fn === 'fn_cache_versions') return { data: versions, error: null }
      const name = args?.p_code ? `${fn}:${args.p_code}` : fn
      seen.calls.push(name)
      seen.running++
      seen.most = Math.max(seen.most, seen.running)
      await new Promise(r => setTimeout(r, 2))
      seen.running--
      return fails.includes(name) ? { data: null, error: { message: 'timeout' } } : { data: [], error: null }
    },
  }
  const cache = await import('@/infra/cache/bcache')
  cache.wrapClient(client)
  return { seen, cache }
}

describe('browser cache', () => {
  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('window', {})
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    })
  })

  it('loads every list, never two at the same time', async () => {
    const { seen, cache } = await start()
    expect(await cache.sync(true)).toBe(true)
    await vi.waitFor(() => expect(seen.calls).toContain('fn_cache_hs'))
    expect(seen.calls).toContain('fn_cache_items')
    expect(seen.calls).toContain('fn_partner_list_v2')
    expect(new Set(seen.calls).size).toBe(seen.calls.length)
    expect(seen.most).toBe(1)
  })

  it('goes on after a list that failed, and the next tab does not ask for that list again', async () => {
    const first = await start(['fn_cache_items'])
    expect(await first.cache.sync(true)).toBe(true)
    await vi.waitFor(() => expect(first.seen.calls).toContain('fn_cache_hs'))
    const second = await start()
    await second.cache.sync(true)
    await vi.waitFor(() => expect(second.seen.calls).toContain('fn_cache_hs'))
    expect(second.seen.calls).not.toContain('fn_cache_items')
  })
})
