// The built-in side menu: every page a role may open is there once, and small groups stay small.
import { readFileSync } from 'node:fs'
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

const dict = (l: string): Record<string, string> => JSON.parse(readFileSync(`src/infra/i18n/dict/${l}.json`, 'utf8'))

describe('side menu', () => {
  it.each(ROLES)('%s: every page once', role => {
    const shown = [...TOP, ...GROUPS.flatMap(g => g.items)].filter(i => i.roles.includes(role)).map(i => i.href)
    expect(shown).toEqual([...new Set(shown)])
    const may = [...navItems, ...adminItems, ...platformItems].filter(i => i.roles.includes(role)).map(i => i.href)
    expect([...new Set(may)].filter(h => !shown.includes(h) && !ELSEWHERE.includes(h))).toEqual([])
  })
  // seven since SPECIAL PROCEDURES holds the seven procedures of the owner's area menu (31 Dec 2026)
  it('no group has more than seven pages for one role', () => {
    for (const role of ROLES)
      for (const g of GROUPS) expect(g.items.filter(i => i.roles.includes(role)).length, g.key).toBeLessThanOrEqual(7)
  })
  it('every setting is under SETTINGS, and nowhere else', () => {
    const inSettings = (g?: { key: string; parent?: string }): boolean =>
      !!g && (g.key === 'settings' || inSettings(GROUPS.find(p => p.key === g.parent)))
    const pages = [...navItems, ...adminItems, ...platformItems]
    const settings = [...pages.filter(i => / SETTINGS$/.test(i.label)).map(i => i.href), '/templates', '/assignments']
    for (const href of settings)
      expect(
        GROUPS.filter(g => g.items.some(i => i.href === href)).map(g => inSettings(g)),
        href,
      ).toEqual([true])
    expect(TOP.filter(i => settings.includes(i.href))).toEqual([])
  })
  it('every name in SETTINGS and in the groups of an area is translated', () => {
    const names = GROUPS.filter(g => g.key === 'settings' || g.parent).flatMap(g => [
      g.label,
      ...g.items.map(i => i.label),
    ])
    // the app finds a text in any capitals (infra/i18n/lookup.ts)
    for (const l of ['ar', 'tr', 'fr', 'es', 'zh-CN'] as const) {
      const known = new Set([MESSAGES[l] ?? {}, dict(l)].flatMap(d => Object.keys(d).map(k => k.toUpperCase())))
      expect(names.filter(n => !known.has(n))).toEqual([])
    }
  })
  it('new group names are translated', () => {
    for (const label of [
      'MAIL BOX',
      'ORGANIZATIONS & USERS',
      'ARTIFICIAL INTELLIGENCE',
      'ADMIN PANEL',
      'CUSTOMS & COMPLIANCE',
    ])
      for (const l of ['ar', 'tr', 'fr', 'es', 'zh-CN'] as const) expect(MESSAGES[l]?.[label]).toBeTruthy()
  })
})
