import { expect, test } from '@playwright/test'

// Security smoke tests (docs/security/framework.md ASC-08, ASC-10). They run against the production build
// with placeholder Supabase settings, so no real data is touched.

test('sign-in page sends a strict script-src and every script carries the nonce', async ({ page }) => {
  const res = await page.goto('/login')
  const csp = res?.headers()['content-security-policy'] ?? ''
  expect(csp).toContain("'strict-dynamic'")
  const nonce = csp.match(/'nonce-([^']+)'/)?.[1]
  expect(nonce).toBeTruthy()
  const scripts = await page
    .locator('script')
    .evaluateAll(els => els.map(e => ({ src: e.getAttribute('src'), nonce: (e as HTMLScriptElement).nonce })))
  expect(scripts.length).toBeGreaterThan(0)
  expect(scripts.filter(s => s.nonce !== nonce)).toEqual([])
})

test('no X-Powered-By header', async ({ request }) => {
  const res = await request.get('/login')
  expect(res.headers()['x-powered-by']).toBeUndefined()
})

test('admin login API refuses a signed-out caller', async ({ request }) => {
  const res = await request.post('/api/admin/logins', { data: { full_name: 'x' } })
  expect(res.status()).toBe(401)
})

test('WhatsApp dispatch refuses a call without the shared secret', async ({ request }) => {
  const res = await request.post('/api/whatsapp/dispatch', { data: {} })
  expect([401, 403]).toContain(res.status())
})
