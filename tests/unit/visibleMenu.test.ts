import { describe, expect, it } from 'vitest'
import { buildTree } from '@/features/navigation/components/NavLayout'
import { isOpenPage, openPage, visibleMenu } from '@/features/navigation/lib/visibleMenu'
import type { Role } from '@/features/navigation/components/sidebarNav'

const menu = (role: Role, more: Partial<Parameters<typeof visibleMenu>[0]> = {}) =>
  visibleMenu({ role, canBuildProcesses: false, customsOn: true, allows: () => true, ...more })
const hrefs = (m: ReturnType<typeof visibleMenu>) => m.groups.flatMap(g => g.items.map(i => i.href))

describe('visible menu', () => {
  it('customs only where the module is on', () => {
    expect(hrefs(menu('logistics_manager'))).toContain('/customs')
    expect(hrefs(menu('logistics_manager', { customsOn: false })).filter(h => h.startsWith('/customs'))).toEqual([])
  })
  it('My MAP only for managers, directors and portal admins', () => {
    const has = (role: Role) => {
      const m = menu(role)
      return [...m.top, ...m.groups.flatMap(g => g.items)].some(i => i.href.startsWith('/my-map'))
    }
    const roles = ['super_admin', 'portal_admin', 'logistics_director', 'logistics_manager'] as const
    expect(roles.map(has)).toEqual([true, true, true, true])
    expect([has('stakeholder_admin'), has('stakeholder_user')]).toEqual([false, false])
  })
  it('SHIPMENTS also for Purchasing and Sales, who create them', () => {
    expect(hrefs(menu('stakeholder_user'))).toContain('/shipments')
    expect(hrefs(menu('logistics_manager'))).toContain('/shipments')
  })
  it('process pages by the right to build, not by the role', () => {
    expect(hrefs(menu('portal_admin'))).not.toContain('/templates')
    expect(hrefs(menu('logistics_manager', { canBuildProcesses: true }))).toContain('/templates')
  })
  it('the portal of a service provider only for the trade it has', () => {
    const portals = (provider?: string[]) =>
      hrefs(menu('stakeholder_admin', { provider })).filter(h => h.startsWith('/provider/'))
    expect(portals(['TRKR'])).toEqual(['/provider/trucker'])
    expect(portals(['FFWD', 'BRKR'])).toEqual(['/provider/forwarder', '/provider/broker'])
    expect([portals(), portals([])]).toEqual([[], []])
    expect(hrefs(menu('logistics_manager', { provider: ['FFWD'] }))).not.toContain('/provider/forwarder')
  })
  it('leaves out what a feature switch hides, and groups without a page', () => {
    const none = menu('logistics_manager', { allows: () => false })
    expect([none.top, none.groups, none.pages]).toEqual([[], [], []])
  })
  it('names the data group after whose data it is', () => {
    const name = (role: Role) => menu(role).groups.find(g => g.key === 'data')?.label
    expect(name('super_admin')).toBe('ALL ORGANIZATIONS DATA')
    expect(name('logistics_manager')).not.toBe('ALL ORGANIZATIONS DATA')
  })
  it('the open page is the longest address that fits', () => {
    const { pages } = menu('logistics_manager')
    expect(openPage('/customs/custody', pages)?.href).toBe('/customs/custody')
    expect(openPage('/shipments/42', pages)?.href).toBe('/shipments')
    expect(openPage('/shipmentsx', pages)).toBeUndefined()
  })
  it('SETTINGS is there for everybody, with its groups inside', () => {
    for (const role of ['super_admin', 'stakeholder_user'] as const) {
      const { top, groups } = menu(role)
      const tree = buildTree([], top, groups)
      const settings = tree.filter(n => n.type === 'group' && n.key.startsWith('settings'))
      expect(settings.length).toBe(1)
      expect(JSON.stringify(settings)).toContain('"/settings"')
      expect(tree.some(n => n.type === 'group' && n.key === 'platform')).toBe(false)
    }
  })
  it('of a page and the page below it only the open one is marked', () => {
    const { pages } = menu('logistics_manager')
    const marked = (path: string) => pages.filter(i => isOpenPage(path, i.href, openPage(path, pages))).map(i => i.href)
    // the setup page has no line of its own: it is opened from GOODS & SERVICES and from its card in the settings
    expect(marked('/admin/goods&services/setup')).toEqual(['/admin/goods&services'])
    expect(marked('/customs/custody')).toEqual(['/customs/custody'])
    expect(marked('/settings')).toEqual(['/settings'])
    expect(marked('/shipments/42')).toEqual(['/shipments'])
  })
})
