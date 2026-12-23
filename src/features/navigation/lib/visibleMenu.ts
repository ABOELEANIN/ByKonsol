// Which pages of the built-in menu a person sees.
import {
  GROUPS,
  PROCESS_BUILDER,
  TOP,
  adminItems,
  navItems,
  platformItems,
  type NavItem,
  type Role,
} from '../components/sidebarNav'

type Who = { role: Role; canBuildProcesses: boolean; customsOn: boolean; allows: (href: string) => boolean }

export function visibleMenu({ role, canBuildProcesses, customsOn, allows }: Who) {
  const can = (i: NavItem) =>
    (PROCESS_BUILDER.includes(i.href) ? canBuildProcesses : i.roles.includes(role)) &&
    (!i.href.startsWith('/customs') || customsOn) &&
    allows(i.href)
  const admin = role === 'super_admin' || role === 'portal_admin'
  return {
    pages: [...platformItems, ...navItems, ...adminItems].filter(can),
    top: TOP.filter(can),
    groups: GROUPS.map(g => ({
      ...g,
      label: g.key === 'data' && admin ? 'ALL ORGANIZATIONS DATA' : g.label,
      items: g.items.filter(can),
    })).filter(g => g.items.length > 0),
  }
}

/** The page of the menu that is open: the longest address that fits. */
export const openPage = (path: string, pages: NavItem[]) =>
  pages.filter(i => path === i.href || path.startsWith(i.href + '/')).sort((a, b) => b.href.length - a.href.length)[0]
