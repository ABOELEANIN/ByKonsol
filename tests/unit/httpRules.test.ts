// Exact limits and refusals of the request helpers, and what the middleware hands on (security framework ASC-01, 08, 18, 19).
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const outside = vi.hoisted(() => ({ request: vi.fn(), lookup: vi.fn(), client: vi.fn() }))
vi.mock('node:https', () => ({ request: outside.request, default: { request: outside.request } }))
vi.mock('node:dns', () => ({ lookup: outside.lookup, default: { lookup: outside.lookup } }))
vi.mock('@supabase/ssr', () => ({ createServerClient: outside.client }))
import { jsonBody, textBody } from '@/infra/http/body'
import { callPublic, fetchPublic, publicHttpsUrl } from '@/infra/http/fetchPublic'
import { fields, readCookie, text } from '@/infra/http/input'
import { publicLookup } from '@/infra/http/publicAddress'
import { readLimited } from '@/infra/http/readLimited'
import { middleware } from '@/middleware'

async function* bytes(...sizes: number[]) {
  for (const [i, n] of sizes.entries()) yield new Uint8Array(n).fill(i + 1)
}

describe('size limits', () => {
  it('reads up to the limit and joins the parts in order', async () => {
    expect(await readLimited(bytes(2, 3, 1), 6)).toEqual(new Uint8Array([1, 1, 2, 2, 2, 3]))
    expect(await readLimited(bytes(2, 3, 2), 6)).toBeNull()
    expect(await readLimited(null, 6)).toEqual(new Uint8Array(0))
  })
  const post = (body: string, length: string) =>
    new Request('http://localhost/api/x', { method: 'POST', body, headers: { 'content-length': length } })
  it('goes by the announced length first, without reading', async () => {
    const over = post('{}', '101')
    expect(await textBody(over, 100)).toBeNull()
    expect(over.bodyUsed).toBe(false)
    expect(await textBody(post('{}', '100'), 100)).toBe('{}')
  })
  it('does not try to read an empty body as JSON', async () => {
    const parse = vi.spyOn(JSON, 'parse')
    expect(await jsonBody(new Request('http://localhost/api/x', { method: 'POST' }))).toEqual({})
    expect(parse).not.toHaveBeenCalled()
    parse.mockRestore()
  })
})

describe('addresses from user data', () => {
  it.each([
    'https://metadata/',
    'https://metadata.example.com/',
    'https://printer.local/',
    'https://db.internal/',
    'https://127.0.0.1/',
  ])('refuses %s', raw => expect(publicHttpsUrl(raw)).toBeNull())
  it.each([
    'https://1password.com/',
    'https://files2.example.com/',
    'https://local.example.com/',
    'https://internal.example.com/',
    'https://my-metadata.example.com/',
  ])('accepts %s', raw => expect(publicHttpsUrl(raw)?.href).toBe(raw))

  let res: Readable & { statusCode?: number; headers?: Record<string, string> }
  const answer = (statusCode: number, headers: Record<string, string> = {}) => {
    res = Object.assign(Readable.from([Buffer.from('x')]), { statusCode, headers })
    outside.request.mockImplementation((_u: URL, _o: object, done: (r: unknown) => void) =>
      Object.assign(new EventEmitter(), { end: () => done(res) }),
    )
  }
  beforeEach(() => void outside.request.mockReset())
  const get = () => fetchPublic('https://files.example.com/a', { maxBytes: 100, timeoutMs: 1234 })

  it.each([
    [199, false],
    [200, true],
    [299, true],
    [300, false],
  ])('status %i is a file: %s', async (status, yes) => {
    answer(status)
    expect((await get()) !== null).toBe(yes)
    expect(res.destroyed).toBe(true)
  })
  it('takes a file of exactly the limit and closes the connection for a longer one', async () => {
    answer(200, { 'content-length': '100' })
    expect(await get()).not.toBeNull()
    answer(200, { 'content-length': '101' })
    expect(await get()).toBeNull()
    expect(res.destroyed).toBe(true)
  })
  it('asks with GET, on a connection of its own, within the given time', async () => {
    const limit = vi.spyOn(AbortSignal, 'timeout')
    answer(200)
    await get()
    expect(outside.request.mock.calls[0][1]).toMatchObject({ method: 'GET', agent: false })
    await callPublic('https://files.example.com/a', { maxBytes: 100 })
    expect(limit.mock.calls).toEqual([[1234], [15_000]])
    limit.mockRestore()
  })
  it('is null when the connection fails', async () => {
    outside.request.mockImplementation(() => {
      const req = new EventEmitter()
      return Object.assign(req, { end: () => req.emit('error', new Error('ECONNRESET')) })
    })
    expect(await get()).toBeNull()
  })
  it('asks for every address of the host, not only the first', () => {
    publicLookup()('files.example.com', {}, () => {})
    expect(outside.lookup.mock.calls[0].slice(0, 2)).toEqual(['files.example.com', { all: true }])
  })
  it('gives no address with a refusal', () => {
    const got = vi.fn()
    publicLookup((_h, cb) => cb(new Error('ENOTFOUND'), []))('x.example.com', {}, got)
    expect(got).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: 'ENOTFOUND' }), '', 0)
  })
})

describe('fields', () => {
  it('reads a function or a text as an object without fields', () => {
    expect(fields({ length: text })('abc')).toEqual({ length: '' })
    expect(fields({ a: text })(Object.assign(() => {}, { a: 'x' }))).toEqual({ a: '' })
  })
  it.each([undefined, '', '{bad', '[]', 'null'])('a cookie of %j has no fields', v =>
    expect(readCookie(v, { a: text })).toEqual({ a: '' }),
  )
})

describe('middleware', () => {
  type Cookies = { setAll: (c: { name: string; value: string; options: object }[]) => void; getAll: () => unknown[] }
  /** The sign-in service answers with these claims and, when given, a renewed cookie. */
  const signIn = (claims: object | null, renewed?: string) =>
    outside.client.mockImplementation((_url: string, _key: string, { cookies }: { cookies: Cookies }) => ({
      auth: {
        getClaims: async () => {
          if (renewed) cookies.setAll([{ name: 'token', value: renewed, options: { path: '/', httpOnly: true } }])
          return { data: claims }
        },
      },
    }))
  const open = (path: string) =>
    middleware(new NextRequest(`http://localhost:3000${path}`, { headers: { cookie: 'token=old; a=1' } }))
  afterEach(() => void outside.client.mockReset())

  it.each([undefined, 'new'])('hands the nonce to the page, with the renewed cookie %s', async renewed => {
    signIn({ sub: 'u1' }, renewed)
    const res = await open('/inbox')
    const csp = res.headers.get('content-security-policy')!
    expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(csp)
    expect(csp).toContain(`'nonce-${res.headers.get('x-middleware-request-x-nonce')}'`)
    expect(res.cookies.get('token')).toEqual(renewed && { name: 'token', value: renewed, path: '/', httpOnly: true })
  })
  it('reads the renewed cookie itself after renewing it', async () => {
    const req = new NextRequest('http://localhost:3000/inbox', { headers: { cookie: 'token=old' } })
    signIn({ sub: 'u1' }, 'new')
    await middleware(req)
    expect(req.cookies.get('token')?.value).toBe('new')
  })
  it('opens every sign-in address to visitors, and no page that only ends like one', async () => {
    signIn(null)
    expect((await open('/login/code')).status).toBe(200)
    expect((await open('/admin/login')).status).toBe(307)
  })
})
