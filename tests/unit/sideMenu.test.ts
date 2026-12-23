// The built-in side menu: every page a role may open is there once, and small groups stay small.
import { describe, expect, it } from 'vitest'
import {
  GROUPS,
  TOP,
  adminItems,
  navItems,
  platformItems,
  type Role,
} from '@/features/navigation/components/sidebarNav'
import { MESSAGES } from '@/infra/i18n/messages'

const ROLES: Role[] = [
  'super_admin',
  'portal_admin',
  'logistics_director',
  'logistics_manager',
  'stakeholder_admin',
  'stakeholder_user',
]
// Reached from another place: the footer of the menu and the Organisation page
const ELSEWHERE = ['/profile', '/departments']

describe('side menu', () => {
  it.each(ROLES)('%s: every page once', role => {
    const shown = [...TOP, ...GROUPS.flatMap(g => g.items)].filter(i => i.roles.includes(role)).map(i => i.href)
    expect(shown).toEqual([...new Set(shown)])
    const may = [...navItems, ...adminItems, ...platformItems].filter(i => i.roles.includes(role)).map(i => i.href)
    expect([...new Set(may)].filter(h => !shown.includes(h) && !ELSEWHERE.includes(h))).toEqual([])
  })
  it('no group has more than six pages for one role', () => {
    for (const role of ROLES)
      for (const g of GROUPS) expect(g.items.filter(i => i.roles.includes(role)).length, g.key).toBeLessThanOrEqual(6)
  })
  it('new group names are translated', () => {
    for (const label of [
      'MAIL BOX',
      'PROCESS SETUP',
      'ORGANIZATIONS & USERS',
      'ARTIFICIAL INTELLIGENCE',
      'ADMIN PANEL',
      'CUSTOMS & COMPLIANCE',
    ])
      for (const l of ['ar', 'tr', 'fr', 'es', 'zh-CN'] as const) expect(MESSAGES[l]?.[label]).toBeTruthy()
  })
})
