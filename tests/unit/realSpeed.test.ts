// The speed measurement must never send who, which record or what somebody searched for.
import { describe, expect, it } from 'vitest'
import { callName, pagePattern, speedText, wholeValue } from '@/features/admin/lib/realSpeed'

const APP = 'https://app.example'
const DB = 'https://db.example'

describe('pagePattern', () => {
  it.each([
    ['/', '/'],
    ['/orders/purchase', '/orders/purchase'],
    ['/shipments/5f0c1a52-7a77-4a07-9d1e-0c5b6b1f2a11/quotations', '/shipments/[id]/quotations'],
    ['/external-organizations/12345/edit', '/external-organizations/[id]/edit'],
    ['/shipments/PO-20261222', '/shipments/[id]'],
    ['/partners/شركة', '/partners/[id]'],
    ['/inbox?q=secret#x', '/inbox'],
  ])('%s -> %s', (path, pattern) => expect(pagePattern(path)).toBe(pattern))
  it('stays within what the database accepts', () => {
    expect(pagePattern('/a'.repeat(200))).toHaveLength(80)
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
