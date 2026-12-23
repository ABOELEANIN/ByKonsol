// The icon set: every page and group of the side menu has a picture, and every picture is there for both themes.
import { existsSync } from 'node:fs'
import { expect, it } from 'vitest'
import { GROUPS, TOP, adminItems, modules, navItems, platformItems } from '@/features/navigation/components/sidebarNav'
import { FIELD_TYPES } from '@/features/work/forms'
import { FIELD_ICONS, GROUP_ICONS, ICON_NAMES, MODULE_ICONS, PAGE_ICONS } from '@/shared/ui/iconMap'

it('every menu page, group and module, and every field type has a picture', () => {
  const pages = [...TOP, ...GROUPS.flatMap(g => g.items), ...navItems, ...adminItems, ...platformItems].map(i => i.href)
  expect(pages.filter(h => !PAGE_ICONS[h])).toEqual([])
  expect(GROUPS.filter(g => !GROUP_ICONS[g.key])).toEqual([])
  expect(modules.filter(m => !MODULE_ICONS[m.code])).toEqual([])
  expect(FIELD_TYPES.filter(f => !FIELD_ICONS[f.type])).toEqual([])
})

it('every picture exists in dark and light', () => {
  const missing = ICON_NAMES.flatMap(n => ['dark', 'light'].map(t => `public/icons/v1/${t}/${n}.webp`))
  expect(missing.filter(f => !existsSync(f))).toEqual([])
})
