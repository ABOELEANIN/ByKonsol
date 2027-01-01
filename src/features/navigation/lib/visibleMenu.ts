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

/** Pages that open only from a card of another page (docs/adr/0129): no line in the menu, and no layout brings one back. Their
 *  address stands under that page, whose line is lit while they are open. */
export const UNDER = [{ href: '/document-settings', label: 'DOCUMENT SETTINGS', under: '/settings' }]

type Who = {
  role: Role
  canBuildProcesses: boolean
  /** Which modules are off is known: until then no page of customs, compliance and finance shows */
  modulesKnown: boolean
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

export function visibleMenu({ role, canBuildProcesses, modulesKnown, allows, work, provider }: Who) {
  const can = (i: NavItem) =>
    (PROCESS_BUILDER.includes(i.href) ? canBuildProcesses : i.roles.includes(role) || workOpens(work, i.href)) &&
    (!i.href.startsWith('/customs') || modulesKnown) &&
    (!i.href.startsWith('/provider/') || !!provider?.some(kind => PORTAL[kind] === i.href)) &&
    allows(i.href)
  const own = GROUPS.map(g => ({ ...g, items: g.items.filter(can) }))
  // without Customs the area MYCUSTOMS goes; what compliance and finance use of it stands in MYCOMPLIANCE (docs/adr/0127)
  const moved = allows('/customs') ? [] : (own.find(g => g.key === 'customs')?.items ?? [])
  const groups = own.map(g => {
    if (!moved.length || !['customs', 'compliance'].includes(g.key)) return g
    return { ...g, items: g.key === 'customs' ? [] : [...moved, ...g.items] }
  })
  /** A page in the group or in a group inside it */
  const filled = (key: string): boolean =>
    groups.some(g => (g.key === key && g.items.length > 0) || (g.parent === key && filled(g.key)))
  return {
    pages: [...platformItems, ...navItems, ...adminItems].filter(can),
    top: TOP.filter(can),
    groups: groups.filter(g => filled(g.key)),
  }
}

/** Whether a line of the menu is the open page. Only one line is: the one that openPage found. */
export const isOpenPage = (path: string, href: string, page: NavItem | undefined) =>
  page ? page.href === href : isActive(path, href)

/** Whether an address of the menu leads to the open page. One with a part behind the "?" fits only while that part shows. */
function leadsTo(href: string, path: string, asked: URLSearchParams) {
  const [page, part] = href.split('?')
  if (!part) return path === page || path.startsWith(page + '/')
  return path === page && [...new URLSearchParams(part)].every(([name, value]) => asked.get(name) === value)
}

/** The page of the menu that is open: the longest address that fits. `asked` = what stands behind the "?". */
export const openPage = (path: string, pages: NavItem[], asked = '') =>
  pages
    .filter(i => leadsTo(i.href, UNDER.find(u => u.href === path)?.under ?? path, new URLSearchParams(asked)))
    .sort((a, b) => b.href.length - a.href.length)[0]
