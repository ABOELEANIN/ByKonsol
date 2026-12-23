// Every page of the side menu has its own drawing, so no old text symbol shows among the 3D icons.
import { expect, it } from 'vitest'
import { GROUPS, TOP, adminItems, navItems, platformItems } from '@/features/navigation/components/sidebarNav'
import { PAGE_ICONS } from '@/shared/ui/PageIcon'

it('every menu page has a 3D icon', () => {
  const pages = [...TOP, ...GROUPS.flatMap(g => g.items), ...navItems, ...adminItems, ...platformItems].map(i => i.href)
  expect(pages.filter(h => !PAGE_ICONS[h])).toEqual([])
})
