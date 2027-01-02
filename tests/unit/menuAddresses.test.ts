// The address of a page is its place in the side menu (docs/adr/0123).
import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { addressHolds } from '@/features/navigation/server'
import { addressOf, isCurrent, missingPart, pageOf, placesOf, slugOf } from '@/features/navigation/lib/address'
import { buildTree, type LayoutRow } from '@/features/navigation/lib/menuTree'
import { openPage, visibleMenu } from '@/features/navigation/lib/visibleMenu'
import { through } from '@/infra/http/open'

const places = placesOf([])
const row = (id: string, more: Partial<LayoutRow>): LayoutRow => ({
  ...{ id, parent_id: null, kind: 'group', href: null, group_key: null, label: null, color: null },
  ...{ sort_order: 0, hidden: false },
  ...more,
})
/** SHIPMENTS moved into a group of its own inside MAIL BOX */
const MOVED = [
  row('mail', { group_key: 'mail', label: 'POST ROOM' }),
  row('new', { parent_id: 'mail', label: 'Daily work!' }),
  row('ship', { parent_id: 'new', kind: 'link', href: '/shipments' }),
  row('gone', { parent_id: 'new', kind: 'link', href: '/warehouse', hidden: true }),
]
const folders = readdirSync('src/app/(dashboard)', { recursive: true, encoding: 'utf8' })
  .filter(f => f.endsWith('page.tsx'))
  .map(f => '/' + f.replace(/\/?page\.tsx$/, ''))

it('DOCUMENT SETTINGS has no line, also when a saved layout still has one, and lights ALL SETTINGS', () => {
  const pages = visibleMenu({
    ...{ role: 'logistics_manager', canBuildProcesses: false, modulesKnown: true },
    allows: () => true,
  })
  const saved = [row('doc', { kind: 'link', href: '/document-settings' })]
  expect(JSON.stringify(buildTree(saved, pages.top, pages.groups))).not.toContain('/document-settings')
  expect(JSON.stringify(pages)).not.toContain('/document-settings')
  expect(openPage('/document-settings', pages.pages)?.href).toBe('/settings')
  const moved = [row('set', { kind: 'link', href: '/settings' }), ...saved]
  expect(addressOf(placesOf(moved), '/document-settings')).toBe('/all-settings/document-settings')
  expect(isCurrent(moved, '/settings/document-settings')).toBe(false)
})

describe('the built-in menu', () => {
  it('every line has its own address, which leads back to its page', () => {
    expect(new Set(places.values()).size).toBe(places.size)
    for (const [href, address] of places) {
      const rest = href.includes('?') ? href.slice(href.indexOf('?')) : ''
      expect(pageOf(address + rest), address).toBe(href)
      expect(addressOf(places, href), href).toBe(address + rest)
      expect(addressOf(places, address + rest), address).toBe(address + rest)
      expect(isCurrent([], address), address).toBe(true)
      if (!rest && href !== address) expect(isCurrent([], href), href).toBe(false)
    }
  })
  it('every page of the app stays itself, and its address leads back to it', () => {
    expect(folders.length).toBeGreaterThan(90)
    for (const page of folders.map(f => f.replace(/\[\w+\]/g, '5f0c-id'))) {
      expect(pageOf(page)).toBe(page)
      expect(pageOf(addressOf(places, page)), page).toBe(page)
      expect(isCurrent([], addressOf(places, page)), page).toBe(true)
    }
  })
  it.each([
    ['/my-map/full', '/my-map/full'],
    ['/shipments/5/quotations?a=1#z', '/mylogistics/shipments/5/quotations?a=1#z'],
    ['/customs/files?way=IMPORT&page=2', '/mycustoms/import-clearance/import-files?way=IMPORT&page=2'],
    ['/customs/files?way=XXX', '/mycustoms/customs-files?way=XXX'],
    ['/shipments?module=FIN&tab=ORDERS', '/mylogistics/shipments?module=FIN&tab=ORDERS'],
    ['/admin/goods%26services/setup', '/shared-data/goods&services/setup'],
    ['/customs/landed-cost', '/myfinances/landed-cost'],
    ['/inbox?thread=3', '/mail-box/inbox?thread=3'],
    ['/document-settings', '/settings/all-settings/document-settings'],
    ['/security', '/security'],
    ['/login', '/login'],
    ['?tab=x', '?tab=x'],
    ['https://example.com/shipments', 'https://example.com/shipments'],
    ['//example.com/shipments', '//example.com/shipments'],
  ])('%s -> %s', (page, address) => expect(addressOf(places, page)).toBe(address))
  it('the Logistics Director has his pages in his own group; both places hold', () => {
    expect(addressOf(placesOf([], 'logistics_director'), '/my-map')).toBe('/director/my-map')
    expect([isCurrent([], '/director/my-map'), isCurrent([], '/my-map')]).toEqual([true, true])
  })
  it('an address that opens one part of a page says which one is missing', () => {
    expect(missingPart('/mycustoms/import-clearance/import-files')).toBe('way=IMPORT')
    expect(missingPart('/mycustoms/import-clearance/import-files?way=EXPORT')).toBe('')
    expect(missingPart('/mylogistics/shipments')).toBe('')
  })
})

describe('a menu that was changed', () => {
  it('the address follows the page and the name of the group; the one from before does not hold', () => {
    const now = placesOf(MOVED)
    expect(addressOf(now, '/shipments/5')).toBe('/post-room/daily-work/shipments/5')
    expect(addressOf(now, '/warehouse')).toBe('/post-room/daily-work/warehouse')
    expect(addressOf(now, '/tariffs')).toBe('/shared-data/contracts&tariffs/tariffs')
    expect(isCurrent(MOVED, '/post-room/daily-work/shipments/5')).toBe(true)
    for (const old of ['/mylogistics/shipments/5', '/shipments/5', '/daily-work/shipments', '/warehouse'])
      expect(isCurrent(MOVED, old), old).toBe(false)
  })
  it('a name in Arabic is written in Arabic', () => {
    const rows = [row('g', { label: 'الشحن' }), row('s', { parent_id: 'g', kind: 'link', href: '/shipments' })]
    const address = addressOf(placesOf(rows), '/shipments')
    expect(decodeURIComponent(address)).toBe('/الشحن/shipments')
    expect([isCurrent(rows, address), pageOf(address)]).toEqual([true, '/shipments'])
  })
  it('nobody is turned away when the menu cannot be read, or while moving inside the app', () => {
    expect([addressHolds(null, '/shipments'), addressHolds([], null), addressHolds([], '/shipments')]).toEqual([
      ...[true, true, false],
    ])
  })
})

it('names become words of an address', () => {
  expect(['USERS & LOGINS', 'LD/LM MANAGEMENT', ' AI · LEGAL & REGULATORY ', 'RE-EXPORTS'].map(slugOf)).toEqual([
    ...['users&logins', 'ld-lm-management', 'ai-legal&regulatory', 're-exports'],
  ])
})

it('a full page load goes through /open, the steps of the sign-in do not', () => {
  expect(through('/settings?open=e-mail#fn-1')).toBe('/open?to=%2Fsettings%3Fopen%3De-mail%23fn-1')
  for (const page of ['/', '/login', '/start', '/account/password', '/login?a=1']) expect(through(page)).toBe(page)
  expect(through('/accounts')).toBe('/open?to=%2Faccounts')
})
