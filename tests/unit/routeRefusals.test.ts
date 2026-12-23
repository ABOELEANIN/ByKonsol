import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { describe, expect, it, vi } from 'vitest'
import { refuse } from '@/infra/http/refuse'

// Every server route is called as a visitor who is not signed in and sends nothing. Whatever it refuses has to have
// the one shape of ADR 0014.

/** A database that knows nobody and answers every question with nothing. */
const nobody = () => {
  const nothing = Promise.resolve({ data: null, error: null, count: 0 })
  const query: object = new Proxy(() => query, {
    get: (_, name) => (name === 'then' ? nothing.then.bind(nothing) : query),
  })
  return {
    auth: { getUser: async () => ({ data: { user: null }, error: null }), admin: query },
    from: () => query,
    rpc: () => query,
    schema: () => ({ from: () => query, rpc: () => query }),
    storage: { from: () => query },
  }
}
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => nobody() }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => nobody() }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => null }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }),
  headers: async () => new Headers(),
}))

const root = join(process.cwd(), 'src/app/api')
const routes = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter(f => f.endsWith('route.ts'))
  .map(f => f.replaceAll('\\', '/'))
  .sort()
/** Plain text on purpose (ADR 0014). */
const PLAIN = ['intel/export/route.ts', 'wecom/callback/route.ts', 'whatsapp/webhook/route.ts']

describe('refuse', () => {
  it('has a reason, a status and what the caller needs beside them', async () => {
    const plain = refuse('Sign in first', 401)
    expect(plain.status).toBe(401)
    expect(await plain.json()).toEqual({ ok: false, error: 'Sign in first' })
    expect(await refuse('Later', 503, { code: 'mail_off' }).json()).toEqual({
      ok: false,
      error: 'Later',
      code: 'mail_off',
    })
  })
})

describe('a visitor who is not signed in', () => {
  it.each(routes)('%s', async file => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', async () => Response.json({}))
    const route = (await import(join(root, file))) as Record<string, unknown>
    const seen: string[] = []
    for (const method of ['GET', 'POST', 'PATCH', 'PUT', 'DELETE']) {
      const handler = route[method] as ((req: NextRequest, ctx: object) => Promise<Response>) | undefined
      if (!handler) continue
      const body = method === 'GET' ? undefined : '{}'
      const req = new NextRequest('https://example.com/api', { method, body })
      const res = await handler(req, { params: Promise.resolve({ token: 'none' }) })
      seen.push(`${method} ${res.status}`)
      if (res.status < 400 || PLAIN.includes(file)) continue
      const sent = await res.json()
      expect(sent.ok, method).toBe(false)
      expect(sent.error, method).toMatch(/\S/)
    }
    expect(seen).toMatchSnapshot()
  })
})
