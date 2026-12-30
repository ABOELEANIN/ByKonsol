// Which pages of the built-in menu a person sees.
import { workOpens, type Work } from '@/infra/session/work'
import {
  GROUPS,
  PROCESS_BUILDER,
  TOP,
  adminItems,
  isActive,
  navItems,
  platformItems,
  type NavItem,
  type Role,
} from '../components/sidebarNav'

type Who = {
  role: Role
  canBuildProcesses: boolean
  customsOn: boolean
  allows: (href: string) => boolean
  work?: Work
  /** The portals of a service provider: FFWD, TRKR, BRKR */
  provider?: string[]
}

/** The page of each kind of service provider */
const PORTAL: Record<string, string> = {
  FFWD: '/provider/forwarder',
  TRKR: '/provider/trucker',
  BRKR: '/provider/broker',
}

export function visibleMenu({ role, canBuildProcesses, customsOn, allows, work, provider }: Who) {
  const can = (i: NavItem) =>
    (PROCESS_BUILDER.includes(i.href) ? canBuildProcesses : i.roles.includes(role) || workOpens(work, i.href)) &&
    (!i.href.startsWith('/customs') || customsOn) &&
    (!i.href.startsWith('/provider/') || !!provider?.some(kind => PORTAL[kind] === i.href)) &&
    allows(i.href)
  const admin = role === 'super_admin' || role === 'portal_admin'
  const groups = GROUPS.map(g => ({
    ...g,
    label: g.key === 'data' && admin ? 'ALL ORGANIZATIONS DATA' : g.label,
    items: g.items.filter(can),
  }))
  return {
    pages: [...platformItems, ...navItems, ...adminItems].filter(can),
    top: TOP.filter(can),
    groups: groups.filter(g => g.items.length > 0 || groups.some(x => x.parent === g.key && x.items.length > 0)),
  }
}

/** Whether a line of the menu is the open page: with a page and one below it in the menu, only the lower one is. */
export const isOpenPage = (path: string, href: string, page: NavItem | undefined) =>
  isActive(path, href) && !(page && page.href.length > href.length && page.href.startsWith(href + '/'))

/** The page of the menu that is open: the longest address that fits. */
export const openPage = (path: string, pages: NavItem[]) =>
  pages.filter(i => path === i.href || path.startsWith(i.href + '/')).sort((a, b) => b.href.length - a.href.length)[0]
