// ASC-08 and ASC-01 (security framework): strict CSP with a fresh nonce on every response,
// and a signed-out visitor is sent to sign-in.
import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { config, middleware } from '@/middleware'

const req = (path: string) => new NextRequest(new URL(path, 'http://localhost:3000'))
const nonceOf = (csp: string | null) => csp?.match(/'nonce-([^']+)'/)?.[1]

describe('middleware', () => {
  it('sets a strict script-src with a nonce on public pages', async () => {
    const res = await middleware(req('/login'))
    const csp = res.headers.get('content-security-policy')
    expect(csp).toContain("'strict-dynamic'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'self'")
    expect(nonceOf(csp)).toBeTruthy()
  })
  it('uses a different nonce for every request', async () => {
    const a = nonceOf((await middleware(req('/login'))).headers.get('content-security-policy'))
    const b = nonceOf((await middleware(req('/login'))).headers.get('content-security-policy'))
    expect(a).not.toBe(b)
  })
  it('sends a signed-out visitor from a portal page to /login, with the CSP', async () => {
    const res = await middleware(req('/orders/PO'))
    expect(res.status).toBe(307)
    expect(new URL(res.headers.get('location')!).pathname).toBe('/login')
    expect(nonceOf(res.headers.get('content-security-policy'))).toBeTruthy()
  })
  it.each(['/signup', '/forgot', '/reset'])('lets a signed-out visitor open %s', async path => {
    expect((await middleware(req(path))).status).toBe(200)
  })
  it.each(['/onboarding', '/signup/x'])('keeps %s for signed-in people', async path => {
    expect((await middleware(req(path))).status).toBe(307)
  })
  it('leaves the flag pictures to the file server and checks every page', () => {
    const runs = (path: string) => new RegExp('^' + config.matcher[0] + '$').test(path)
    expect(runs('/flags/32/eg.png')).toBe(false)
    expect(runs('/admin/locations')).toBe(true)
  })
})
