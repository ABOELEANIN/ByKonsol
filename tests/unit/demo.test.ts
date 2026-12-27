// @vitest-environment jsdom
// TRY A DEMO: who is a visitor and what the server refuses, the sign-in route, the list on the sign-in page, and RESET DEMO.
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { demoMayNot, isDemoVisitor, signOutScope } from '@/infra/session/demo'
import { DemoSignIn } from '@/components/login/DemoSignIn'
import DemoReset from '@/features/admin/components/DemoReset'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ admin: {} as object, own: {} as object, claims: {} as object | null }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.own }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.own }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: now.claims && { claims: now.claims } }) } }),
}))
const { GET, POST } = await import('@/app/api/demo/route')
const { middleware } = await import('@/middleware')

const ORG = '00000000-0000-4000-8000-000000000001'
const demo = { app_metadata: { demo: true } }
const visitor = { ...demo, amr: [{ method: 'otp' }] }

describe('who is a visitor', () => {
  it('is a demo account that came in without the password', () => {
    expect([visitor, demo, { ...demo, amr: [{ method: 'password' }] }, { amr: [] }, null].map(isDemoVisitor)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ])
  })
  it('signing out ends only the own visit', () =>
    expect([signOutScope(demo), signOutScope({}), signOutScope(null)]).toEqual(['local', 'global', 'global']))
  it.each([
    ['GET', '/api/search', false],
    ['POST', '/api/assistant', false],
    ['POST', '/api/email/send', true],
    ['PATCH', '/api/admin/logins', true],
    ['GET', '/api/email/oauth/google/start', true],
  ])('%s %s refused: %s', (method, path, refused) => expect(demoMayNot(method, path)).toBe(refused))
})

describe('the server routes', () => {
  const call = (cookie?: string) =>
    middleware(
      new NextRequest('http://localhost:3000/api/email/send', { method: 'POST', headers: cookie ? { cookie } : {} }),
    )
  it('refuses a visitor and lets everybody else through', async () => {
    now.claims = visitor
    const refused = await call('sb-x-auth-token=1')
    expect([refused.status, await refused.json()]).toEqual([
      403,
      { ok: false, error: 'This is switched off in the demo.' },
    ])
    expect((await call()).status).toBe(200)
    now.claims = { ...demo, amr: [{ method: 'password' }] }
    expect((await call('sb-x-auth-token=1')).status).toBe(200)
  })
})

describe('/api/demo', () => {
  const verifyOtp = vi.fn()
  const generateLink = vi.fn()
  const server = (answers: Record<string, unknown>) => {
    now.admin = {
      ...fakeDb({ 'rpc.fn_auth_rate_ok': true, 'rpc.fn_demo_open': 'manager@example.com', ...answers }).db,
      auth: { admin: { generateLink } },
    }
    now.own = { auth: { verifyOtp } }
  }
  const enter = async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/demo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ organization: ORG }),
      }),
    )
    return [res.status, await res.json()]
  }
  beforeEach(() => {
    verifyOtp.mockReset().mockResolvedValue({ error: null })
    generateLink.mockReset().mockResolvedValue({ data: { properties: { hashed_token: 'h' } } })
  })
  it('lists the demo organizations', async () => {
    server({ 'rpc.fn_demo_list': [{ id: ORG, name: 'Demo' }] })
    expect(await (await GET()).json()).toEqual({ ok: true, demos: [{ id: ORG, name: 'Demo' }] })
    server({ 'rpc.fn_demo_list': { error: { message: 'no' } } })
    expect((await GET()).status).toBe(503)
  })
  it('signs in, and tries once more when another visitor came between', async () => {
    server({})
    verifyOtp.mockResolvedValueOnce({ error: { message: 'expired' } })
    expect(await enter()).toEqual([200, { ok: true }])
    expect(verifyOtp).toHaveBeenLastCalledWith({ type: 'magiclink', token_hash: 'h' })
    verifyOtp.mockResolvedValue({ error: { message: 'expired' } })
    expect((await enter())[0]).toBe(503)
  })
  it('refuses a demo that is closed, a database without answer and too many tries', async () => {
    server({ 'rpc.fn_demo_open': null })
    expect((await enter())[0]).toBe(404)
    server({ 'rpc.fn_demo_open': { error: { message: 'no' } } })
    expect((await enter())[0]).toBe(503)
    server({ 'rpc.fn_auth_rate_ok': false })
    expect((await enter())[0]).toBe(429)
    expect(generateLink).not.toHaveBeenCalled()
  })
})

const press = (button: HTMLButtonElement | undefined) => act(async () => button?.click())

it('the sign-in page: the list opens and closes, and says when a demo does not open', async () => {
  const answers = [
    { ok: true, demos: [{ id: ORG, name: 'Demo Mills' }] },
    { ok: false, error: 'This demo is not open any more.' },
  ]
  const fetched = vi.fn(async () => Response.json(answers.shift() ?? {}))
  vi.stubGlobal('fetch', fetched)
  const page = await partOf(DemoSignIn, {})
  await press(page.button('Try a demo'))
  await press(page.button('Demo Mills'))
  expect(fetched).toHaveBeenLastCalledWith(
    '/api/demo',
    expect.objectContaining({ body: JSON.stringify({ organization: ORG }) }),
  )
  expect(page.at.querySelector('[role=alert]')?.textContent).toBe('This demo is not open any more.')
  await press(page.button('Try a demo'))
  expect(page.button('Demo Mills')).toBeUndefined()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  await press(page.button('Try a demo'))
  expect(page.at.textContent).toContain('The demo could not be opened')
  await page.leave()
  vi.unstubAllGlobals()
})

it('RESET DEMO asks first, resets, and shows a refusal', async () => {
  const fake = fakeDb({
    'rpc.fn_demo_state': { changes: 12, reset_at: null, next_at: '2026-12-29T03:00:00Z' },
    'rpc.fn_demo_reset': 12,
  })
  now.own = fake.db
  const card = await partOf(DemoReset, {})
  const resets = () => fake.calls.filter(c => c.on === 'rpc.fn_demo_reset').length
  await press(card.button('RESET DEMO'))
  await press(card.button('CANCEL'))
  expect(resets()).toBe(0)
  await press(card.button('RESET DEMO'))
  fake.answers['rpc.fn_demo_state'] = { changes: 0, reset_at: '2026-12-25T00:00:00Z', next_at: '2026-12-29T03:00:00Z' }
  await press(card.button('YES, RESET THE DEMO'))
  expect(resets()).toBe(1)
  expect(card.at.textContent).toContain('The demo is back at its starting point.')
  expect(card.at.textContent).toContain(new Date('2026-12-29T03:00:00Z').toLocaleString())
  expect(card.button('RESET DEMO')?.disabled).toBe(true)
  await card.leave()

  Object.assign(fake.answers, {
    'rpc.fn_demo_state': { changes: 3, reset_at: null, next_at: '2026-12-29T03:00:00Z' },
    'rpc.fn_demo_reset': { error: { message: 'Only a Portal Admin can reset the demo.' } },
  })
  const other = await partOf(DemoReset, {})
  await press(other.button('RESET DEMO'))
  await press(other.button('YES, RESET THE DEMO'))
  expect(other.at.textContent).toContain('Only a Portal Admin can reset the demo.')
  await other.leave()
})
