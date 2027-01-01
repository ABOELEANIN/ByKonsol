import { describe, expect, it } from 'vitest'
import { moduleAllows } from '@/features/company/features'
import { buildTree } from '@/features/navigation/components/NavLayout'
import { isOpenPage, openPage, visibleMenu } from '@/features/navigation/lib/visibleMenu'
import type { Role } from '@/features/navigation/components/sidebarNav'

const menu = (role: Role, more: Partial<Parameters<typeof visibleMenu>[0]> = {}) =>
  visibleMenu({ role, canBuildProcesses: false, modulesKnown: true, allows: () => true, ...more })
const hrefs = (m: ReturnType<typeof visibleMenu>) => m.groups.flatMap(g => g.items.map(i => i.href))

describe('visible menu', () => {
  it('no page of customs before it is known which modules are off', () => {
    expect(hrefs(menu('logistics_manager'))).toContain('/customs')
    expect(hrefs(menu('logistics_manager', { modulesKnown: false })).filter(h => h.startsWith('/customs'))).toEqual([])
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
  it('the five areas in the order of the owner, each with its groups inside', () => {
    const { top, groups } = menu('logistics_manager')
    const areas = buildTree([], top, groups).flatMap(n => (n.type === 'group' ? [n] : []))
    const five = ['SHARED DATA', 'MYLOGISTICS', 'MYCUSTOMS', 'MYCOMPLIANCE', 'MYFINANCES']
    expect(areas.map(a => a.label).filter(l => five.includes(l))).toEqual(five)
    const inside = (label: string) =>
      areas.find(a => a.label === label)?.children.flatMap(c => (c.type === 'group' ? [c.label] : []))
    expect(inside('MYLOGISTICS')).toEqual(['IMPORT LOGISTICS', 'EXPORT LOGISTICS', 'MAINLAND LOGISTICS'])
    expect(inside('MYCUSTOMS')).toEqual([
      ...['IMPORT CLEARANCE', 'EXPORT CLEARANCE', 'SPECIAL PROCEDURES', 'ZONE MOVEMENTS'],
    ])
    expect(inside('MYCOMPLIANCE')).toEqual(['ORIGIN AND QIZ', 'CUSTOMS RECONCILIATION', 'REGULATORY COMPLIANCE'])
    expect(inside('MYFINANCES')).toEqual(['LANDED COST', 'GUARANTEES AND REFUNDS', 'EXPORT SUBSIDIES'])
  })
  it('a module that is off takes its line away, and an area without a module does not show', () => {
    const keys = (off: string[]) =>
      menu('logistics_manager', { allows: href => moduleAllows(href, off) }).groups.map(g => g.key)
    expect(keys([])).toContain('subsidies')
    expect(keys(['EDF'])).not.toContain('subsidies')
    expect(keys(['LIN', 'LOU'])).not.toContain('mainland-logistics')
    expect(keys(['FZN', 'EZN'])).not.toContain('zones')
    const logistics = keys(['CST', 'IDA', 'ICA', 'QIZ', 'COO', 'LCM', 'EDF'])
    expect(logistics).toContain('operations')
    expect(logistics.filter(k => ['customs', 'compliance', 'finances'].includes(k))).toEqual([])
    expect(keys(['CST']).filter(k => ['customs', 'compliance', 'finances'].includes(k))).toEqual([
      ...['compliance', 'finances'],
    ])
  })
  it('without Customs compliance and finance keep their own pages', () => {
    const pages = hrefs(menu('logistics_manager', { allows: href => moduleAllows(href, ['CST']) }))
    expect(pages.filter(h => h.startsWith('/customs')).sort()).toEqual([
      ...['/customs/books', '/customs/claims', '/customs/claims?tab=FORECAST', '/customs/claims?tab=PROGRAMMES'],
      ...['/customs/cost-adjustments', '/customs/custody', '/customs/ica', '/customs/ida', '/customs/jobs'],
      ...['/customs/landed-cost', '/customs/origin', '/customs/qiz', '/customs/settlements', '/customs/yearly'],
    ])
  })
  it('a line that shows one part of a page is marked while that part shows', () => {
    const { pages } = menu('logistics_manager')
    const open = (path: string, asked = '') => openPage(path, pages, asked)?.href
    expect(open('/shipments', 'tab=TRIGGER&module=FOU')).toBe('/shipments?module=FOU')
    expect(open('/shipments', 'tab=TRIGGER')).toBe('/shipments')
    expect(open('/shipments/42', 'module=FOU')).toBe('/shipments')
    expect(open('/customs/claims', 'tab=TAD')).toBe('/customs/claims?tab=TAD')
    expect(open('/customs/claims', 'tab=SOURCES')).toBe('/customs/claims')
  })
  it('a work role opens the parts of its pages too', () => {
    expect(hrefs(menu('stakeholder_user', { work: { DUTY: 1 } }))).toContain('/customs/claims?tab=TAD')
    expect(hrefs(menu('stakeholder_user'))).not.toContain('/customs/claims?tab=TAD')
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
