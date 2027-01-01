// ASC-01 (security framework): only a sign-in token made by our own sign-in service, and still valid, opens a page.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { middleware } from '@/middleware'

const b64 = (x: string | ArrayBuffer) => Buffer.from(x as string).toString('base64url')
const ES = { name: 'ECDSA', namedCurve: 'P-256' }
const newKey = () => crypto.subtle.generateKey(ES, true, ['sign', 'verify'])
let ours: CryptoKeyPair, jwk: JsonWebKey
const asked: string[] = []

async function token(key: CryptoKey, exp: number) {
  const body = `${b64(JSON.stringify({ alg: 'ES256', kid: 'k1', typ: 'JWT' }))}.${b64(JSON.stringify({ sub: 'u1', role: 'authenticated', exp }))}`
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body))
  return `${body}.${b64(sig)}`
}
/** opens /inbox with this token kept in the browser */
async function open(access_token: string, exp: number, path = '/inbox', more = '') {
  const kept = { access_token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: {} }
  const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0]
  const cookie = `sb-${ref}-auth-token=base64-${b64(JSON.stringify(kept))}`
  return middleware(new NextRequest(`http://localhost:3000${path}`, { headers: { cookie: cookie + more } }))
}
const inOneHour = () => Math.floor(Date.now() / 1000) + 3600

describe('middleware, with a sign-in token', () => {
  beforeAll(async () => {
    ours = await newKey()
    jwk = await crypto.subtle.exportKey('jwk', ours.publicKey)
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'dummy')
    vi.stubGlobal('fetch', async (url: string | URL) => {
      asked.push(new URL(url).pathname)
      return String(url).includes('jwks')
        ? Response.json({ keys: [{ ...jwk, kid: 'k1', alg: 'ES256', key_ops: ['verify'] }] })
        : Response.json({ code: 'refresh_token_not_found', message: 'no' }, { status: 400 })
    })
  })
  afterEach(() => void (asked.length = 0))

  it('lets a valid token in, without asking the sign-in service about the user', async () => {
    const exp = inOneHour()
    expect((await open(await token(ours.privateKey, exp), exp)).status).toBe(200)
    expect(asked).not.toContain('/auth/v1/user')
  })
  it('after Google or a new password, /start leads to the page that was wanted, never to another site', async () => {
    const exp = inOneHour()
    const signedIn = await token(ours.privateKey, exp)
    const wanted = await open(signedIn, exp, '/start', '; byk_wanted=%2Fshipments%2F42%3Ftab%3Da')
    expect(wanted.headers.get('location')).toBe('http://localhost:3000/shipments/42?tab=a')
    expect((await open(signedIn, exp, '/start', '; byk_wanted=%2F%2Fevil.example')).status).toBe(200)
    expect((await open(signedIn, exp, '/inbox', '; byk_wanted=%2Fshipments%2F42')).status).toBe(200)
    expect((await open(signedIn, exp, '/start')).status).toBe(200)
  })
  it('an address of the menu opens its page, and the pages are told the address that was asked for', async () => {
    const exp = inOneHour()
    const key = await token(ours.privateKey, exp)
    const page = await open(key, exp, '/mylogistics/shipments/42/quotations?a=1')
    expect(page.headers.get('x-middleware-rewrite')).toBe('http://localhost:3000/shipments/42/quotations?a=1')
    expect(page.headers.get('x-middleware-request-x-byk-address')).toBe('/mylogistics/shipments/42/quotations')
    const own = await open(key, exp, '/security')
    expect(own.headers.get('x-middleware-rewrite')).toBeNull()
    const part = await open(key, exp, '/mylogistics/import-logistics/foreign-inbound?tab=ORDERS')
    expect(part.headers.get('location')).toMatch(/foreign-inbound\?tab=ORDERS&module=FIN$/)
  })
  it('asks once more for the key when the connection was closed', async () => {
    const answers = globalThis.fetch
    const once = vi.fn(answers).mockRejectedValueOnce(new TypeError('fetch failed'))
    vi.stubGlobal('fetch', once)
    // another address of the sign-in service: its key is not known yet
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://second.supabase.co')
    const exp = inOneHour()
    const res = await open(await token(ours.privateKey, exp), exp)
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubGlobal('fetch', answers)
    expect(res.status).toBe(200)
    expect(once).toHaveBeenCalledTimes(2)
  })
  it('sends a token signed by somebody else to /login', async () => {
    const exp = inOneHour()
    const res = await open(await token((await newKey()).privateKey, exp), exp)
    expect(res.status).toBe(307)
    expect(new URL(res.headers.get('location')!).pathname).toBe('/login')
  })
  it('sends a token that has ended to /login, also when the browser claims it is fresh', async () => {
    const past = inOneHour() - 7200
    const old = await token(ours.privateKey, past)
    expect((await open(old, past)).status).toBe(307)
    expect((await open(old, inOneHour())).status).toBe(307)
  })
})
