// The layouts of tables are kept in the browser: shown at once, read again when they changed, and never kept after a change.
import { beforeEach, expect, it, vi } from 'vitest'
import { disk, fakeIndexedDb } from './support/fakeDisk'

const URL_OF = (more: string) => `https://db.example.com/rest/v1/${more}`
const LAYOUT = URL_OF('ui_table_layouts?select=*')
let settings: number
let layout: string
let status: number
let asked: string[]
const signedInListeners: ((event: string) => void)[] = []

async function open() {
  vi.resetModules()
  const rest = {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      asked.push(`${init?.method ?? 'GET'} ${url.split('/v1/')[1]}`)
      return new Response(layout, { status, headers: { 'content-type': 'application/json', 'content-range': '0-0/1' } })
    },
  }
  const client = {
    ...{ rest, calls: [] as string[] },
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u' } } } }),
      onAuthStateChange: (f: (event: string) => void) => void signedInListeners.push(f),
    },
    rpc: async (fn: string) => {
      client.calls.push(fn)
      if (fn !== 'fn_cache_versions') return { data: [], error: null }
      return { data: { ctx: 'c', uid: 'u', tenant: 't', item_company: null, all: true, v: { settings } }, error: null }
    },
  }
  const { calls } = client
  const cache = await import('@/infra/cache/bcache')
  const wrapped = cache.wrapClient(client)
  expect(cache.wrapClient(wrapped)).toBe(wrapped)
  await cache.sync(true)
  asked = []
  const get = async (url: RequestInfo | URL = LAYOUT, init?: RequestInit) => (await rest.fetch(url, init)).text()
  return { cache, get, rest, calls, rpc: (fn: string) => wrapped.rpc(fn) }
}
beforeEach(() => {
  disk.clear()
  signedInListeners.length = 0
  ;[settings, layout, status, asked] = [1, '["wide"]', 200, []]
  const local = new Map<string, string>()
  vi.stubGlobal('window', {})
  vi.stubGlobal('indexedDB', fakeIndexedDb())
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => local.get(k) ?? null,
    setItem: (k: string, value: string) => void local.set(k, value),
    removeItem: (k: string) => void local.delete(k),
  })
})

it('a layout is asked for once, also as an address or a request, with its number of rows', async () => {
  const { get, rest } = await open()
  expect(await get()).toBe('["wide"]')
  expect(await get(new URL(LAYOUT))).toBe('["wide"]')
  const again = await rest.fetch(new Request(LAYOUT))
  expect([again.status, again.headers.get('content-range')]).toEqual([200, '0-0/1'])
  expect(asked).toEqual(['GET ui_table_layouts?select=*'])
  await get(URL_OF('orders?select=*'))
  await get(URL_OF('orders?select=*'))
  expect(asked).toHaveLength(3)
})

it('after the layout was changed the new one is read', async () => {
  const { get } = await open()
  await get()
  layout = '["narrow"]'
  await get(LAYOUT, { method: 'PATCH' })
  expect(await get()).toBe('["narrow"]')
  expect(asked).toHaveLength(3)
})

it('a refused answer is passed on and not kept', async () => {
  const { get, rest } = await open()
  status = 500
  expect((await rest.fetch(LAYOUT)).status).toBe(500)
  status = 200
  expect(await get()).toBe('["wide"]')
  expect(asked).toHaveLength(2)
})

it('changed on another computer: the kept one at once, the new one from then on', async () => {
  await (await open()).get()
  ;[settings, layout] = [2, '["other"]']
  const next = await open()
  expect(await next.get()).toBe('["wide"]')
  await vi.waitFor(async () => expect(await next.get()).toBe('["other"]'))
})

it('a new sign-in forgets who the person was; a renewed one does not', async () => {
  const { rpc, calls } = await open()
  const asks = () => calls.filter(fn => fn === 'fn_my_profile').length
  await rpc('fn_my_profile')
  signedInListeners.forEach(f => f('TOKEN_REFRESHED'))
  await rpc('fn_my_profile')
  expect(asks()).toBe(1)
  signedInListeners.forEach(f => f('SIGNED_IN'))
  await rpc('fn_my_profile')
  expect(asks()).toBe(2)
})

it('without a kept list the database answers, and progress is told until somebody stops listening', async () => {
  const { cache, calls, rpc } = await open()
  const seen: number[] = []
  const stop = cache.onProgress(p => void seen.push(p.done))
  cache.onProgress(() => {
    throw new Error('a listener that fails does not stop the others')
  })
  await cache.clearCache()
  calls.length = 0
  await rpc('fn_partner_list_v2')
  expect(calls).toContain('fn_partner_list_v2')
  const told = seen.length
  stop()
  await cache.clearCache()
  await cache.sync(true)
  expect(seen).toHaveLength(told)
})
