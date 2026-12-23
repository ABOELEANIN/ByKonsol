// The speed measurement must never send who, which record or what somebody searched for.
import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { APP_ROUTES } from '@/features/admin/lib/appRoutes'
import { callName, pagePattern, speedText, wholeValue } from '@/features/admin/lib/realSpeed'

const APP = 'https://app.example'
const DB = 'https://db.example'

describe('pagePattern', () => {
  it.each([
    ['/', '/'],
    ['/orders/purchase', '/orders/[kind]'],
    ['/shipments/5f0c1a52-7a77-4a07-9d1e-0c5b6b1f2a11/quotations', '/shipments/[id]/quotations'],
    ['/external-organizations/12345/edit', '/external-organizations/[id]/edit'],
    ['/shipments/PO-20261222', '/shipments/[id]'],
    ['/shipments/new', '/shipments/new'],
    // a name in plain letters in the place of an id
    ['/external-organizations/acme-trading/edit', '/external-organizations/[id]/edit'],
    ['/shipments/acme', '/shipments/[id]'],
    ['/reports/acme', '/reports/[view]'],
    ['/partners/شركة', '/other'],
    ['/acme/secret', '/other'],
    ['/api/flow/trigger/plainsecret', '/api/flow/trigger/[token]'],
    ['/inbox?q=secret#x', '/inbox'],
    ['/admin/goods&services/setup', '/admin/goods-services/setup'],
  ])('%s -> %s', (path, pattern) => expect(pagePattern(path)).toBe(pattern))
  it('knows every address of the app, and no other (a new page: add it to appRoutes.ts)', () => {
    const inApp = readdirSync('src/app', { recursive: true, encoding: 'utf8' })
      .filter(f => /(^|\/)(page\.tsx|route\.tsx?)$/.test(f))
      .map(f => '/' + f.replace(/\([^)]*\)\//g, '').replace(/\/?(page\.tsx|route\.tsx?)$/, ''))
    expect([...APP_ROUTES].sort()).toEqual([...new Set(inApp)].sort())
  })
  it('stays within what the database accepts', () => {
    for (const r of [...APP_ROUTES, '/a'.repeat(200)]) expect(pagePattern(r)).toMatch(/^[\]A-Za-z0-9/_[ -]{1,80}$/)
  })
})

describe('callName', () => {
  it.each([
    [`${DB}/rest/v1/rpc/fn_companies?select=name&id=eq.5`, 'db fn_companies'],
    [`${DB}/rest/v1/shipments?reference=eq.SECRET`, 'db shipments'],
    [`${DB}/auth/v1/user`, 'sign-in'],
    [`${DB}/storage/v1/object/documents/secret-name.pdf`, 'files'],
    [`${APP}/api/search?q=secret`, '/api/search'],
    [`${APP}/api/speed`, null],
    [`${APP}/orders/purchase`, null],
    ['https://tiles.example/1/2/3.png', null],
    ['not an address', null],
  ])('%s -> %s', (url, name) => expect(callName(url, APP, DB)).toBe(name))
})

describe('values', () => {
  it('sends whole numbers, a layout shift times 1,000', () => {
    expect(wholeValue('LCP', 1234.6)).toBe(1235)
    expect(wholeValue('CLS', 0.1)).toBe(100)
    expect(wholeValue('TIME', 9e9)).toBe(600_000)
    expect(wholeValue('TIME', -1)).toBeNull()
    expect(wholeValue('TIME', NaN)).toBeNull()
  })
  it('shows them again', () => {
    expect(speedText('LCP', 2500)).toBe('2.50 s')
    expect(speedText('CLS', 100)).toBe('0.10')
    expect(speedText('TIME', 600_000)).toBe('> 10 s')
  })
})
