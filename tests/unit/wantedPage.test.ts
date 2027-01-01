// @vitest-environment jsdom
// A bookmark or a link opened while signed out: the person signs in, in any way, and stands on the page they wanted.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { middleware } from '@/middleware'
import { openStart } from '@/infra/session/openStart'
import { takeWantedPage, WANTED, wantedCookie, wantedPage } from '@/infra/session/wantedPage'
import { fakeDb } from './support/fakeDb'

const forget = () => void (document.cookie = `${WANTED}=; path=/; max-age=0`)
const keep = (page: string) => void (document.cookie = `${WANTED}=${encodeURIComponent(page)}; path=/`)
afterEach(forget)

describe('the wanted page', () => {
  it.each(['/shipments/42?tab=a%20b', '/customs/claims', '/my-map/full'])('keeps %s', page => {
    expect(wantedCookie(page, true)).toMatchObject({ name: WANTED, value: page, path: '/', maxAge: 600, secure: true })
    expect(wantedPage(page)).toBe(page)
  })
  it.each([
    ...['//evil.example', '/\\evil.example', 'https://evil.example', '/x\nSet-Cookie: a', '/a\\b', ''],
    ...[
      '/',
      '/login',
      '/login?x=1',
      '/start',
      '/mfa',
      '/onboarding',
      '/account/password',
      '/map-sw.js',
      '/map/a.json?v=2',
      `/${'a'.repeat(600)}`,
    ],
  ])('never opens %j', page => {
    expect(wantedCookie(page, true)).toBeNull()
    expect(wantedPage(page)).toBe('')
  })
  it('keeps a page with a dot in its number', () => {
    expect(wantedPage('/orders/PO-1.25?file=a.json')).toBe('/orders/PO-1.25?file=a.json')
  })
  it('keeps a page whose name only begins like a step of the sign-in', () => {
    expect(wantedPage('/started/7')).toBe('/started/7')
  })
  it('is taken once, and a broken cookie is nothing', () => {
    expect(takeWantedPage()).toBe('')
    keep('/orders/PO?no=7')
    expect([takeWantedPage(), takeWantedPage()]).toEqual(['/orders/PO?no=7', ''])
    document.cookie = `${WANTED}=%E0%A4%A; path=/`
    expect(takeWantedPage()).toBe('')
  })
})

describe('the way to the sign-in and back', () => {
  const visit = (path: string, headers: Record<string, string> = {}) =>
    middleware(new NextRequest(new URL(path, 'https://mylogistics.bykonsol.app'), { headers }))

  it('a signed-out visitor goes to the sign-in, and the page waits', async () => {
    const res = await visit('/shipments/42?tab=papers')
    expect(new URL(res.headers.get('location')!).pathname).toBe('/login')
    expect(res.cookies.get(WANTED)).toMatchObject({ value: '/shipments/42?tab=papers', secure: true, sameSite: 'lax' })
  })
  it('what the app fetches by itself does not count, nor a step of the sign-in', async () => {
    expect((await visit('/orders/PO', { rsc: '1' })).cookies.get(WANTED)).toBeUndefined()
    expect((await visit('/map-sw.js')).cookies.get(WANTED)).toBeUndefined()
    expect((await visit('/orders/PO', { 'sec-fetch-dest': 'serviceworker' })).cookies.get(WANTED)).toBeUndefined()
    expect((await visit('/orders/PO', { 'sec-fetch-dest': 'document' })).cookies.get(WANTED)?.value).toBe('/orders/PO')
    expect((await visit('/start')).cookies.get(WANTED)).toBeUndefined()
  })
  it('a script that an earlier visit left waiting is not opened after the sign-in', () => {
    keep('/map-sw.js')
    expect(takeWantedPage()).toBe('')
  })
  it('after the password the page opens instead of the start page', async () => {
    const { db } = fakeDb({ 'rpc.fn_nav_start_page': '/admin' })
    const router = { push: vi.fn(), refresh: vi.fn() }
    const assign = vi.fn()
    vi.stubGlobal('location', { assign })
    keep('/shipments/42')
    // the code of the authenticator app is still to come: the page goes on waiting
    await openStart(db as never, router, true)
    expect(assign).not.toHaveBeenCalled()
    await openStart(db as never, router)
    expect(assign).toHaveBeenLastCalledWith('/shipments/42')
    router.push.mockClear()
    await openStart(db as never, router)
    expect(assign).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenLastCalledWith('/open?to=%2Fadmin')
  })
})
