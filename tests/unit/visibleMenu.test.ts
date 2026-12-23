import { describe, expect, it } from 'vitest'
import { openPage, visibleMenu } from '@/features/navigation/lib/visibleMenu'
import type { Role } from '@/features/navigation/components/sidebarNav'

const menu = (role: Role, more: Partial<Parameters<typeof visibleMenu>[0]> = {}) =>
  visibleMenu({ role, canBuildProcesses: false, customsOn: true, allows: () => true, ...more })
const hrefs = (m: ReturnType<typeof visibleMenu>) => m.groups.flatMap(g => g.items.map(i => i.href))

describe('visible menu', () => {
  it('customs only where the module is on', () => {
    expect(hrefs(menu('logistics_manager'))).toContain('/customs')
    expect(hrefs(menu('logistics_manager', { customsOn: false })).filter(h => h.startsWith('/customs'))).toEqual([])
  })
  it('process pages by the right to build, not by the role', () => {
    expect(hrefs(menu('portal_admin'))).not.toContain('/templates')
    expect(hrefs(menu('logistics_manager', { canBuildProcesses: true }))).toContain('/templates')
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
})
