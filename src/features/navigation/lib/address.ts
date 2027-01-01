// The address of a page is its place in the side menu: /mycustoms/import-clearance/import-files (docs/adr/0123). The folders
// under src/app keep their own paths, which the code goes on using: "the page" below is such a path, "the address" is what people
// see. The name of the page alone says which page an address means; the groups before it come from the menu as it is now.
import { GROUPS, TOP, adminItems, navItems, platformItems, type NavItem, type Role } from '../components/sidebarNav'
import { buildTree, type LayoutRow, type TreeNode } from './menuTree'
import { UNDER } from './visibleMenu'

type Line = Pick<NavItem, 'href' | 'label'> & { group?: string }

/** Pages without a line in the menu that belong to a group of it */
const INSIDE: Line[] = [
  { href: '/inbox', label: 'INBOX', group: 'mail' },
  { href: '/provider/jobs', label: 'JOBS', group: 'providers' },
  { href: '/provider/invoices', label: 'provider-invoices', group: 'providers' },
  { href: '/provider/claim-requests', label: 'provider-claim-requests', group: 'providers' },
]

/** SUPPORT & MONEY -> support&money. Always from the English name, so an address is the same in every language. */
export const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/\s*&\s*/g, '&')
    .replace(/[^\p{L}\p{M}\p{N}&]+/gu, '-')
    .replace(/^-+|-+$/g, '')

const LINES: Line[] = [
  ...new Map(
    [...navItems, ...adminItems, ...platformItems, ...GROUPS.flatMap(g => g.items), ...INSIDE, ...UNDER].map(l => [
      l.href,
      l,
    ]),
  ).values(),
]
const pathOf = (href: string) => href.split('?')[0]
const bySlug = new Map(LINES.map(l => [slugOf(l.label), l.href]))
const paths = [...new Set(LINES.map(l => pathOf(l.href)))].sort((a, b) => b.length - a.length)

const split = (to: string) => {
  const at = to.search(/[?#]/)
  const path = at < 0 ? to : to.slice(0, at)
  // some programs write the & of a link as %26
  return [path.replace(/%26/gi, '&'), at < 0 ? '' : to.slice(at)]
}
const within = (path: string, page: string) => path === page || path.startsWith(page + '/')
const plain = (part: string) => {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

/** The line of the menu whose page this is, or lies in */
const lineOf = (path: string) => paths.find(p => within(path, p))

/** Which page an address means, with what stands behind the "?". A page stays itself. */
export function pageOf(address: string): string {
  const [raw, rest] = split(address)
  const parts = raw.split('/').slice(1).map(plain)
  const at = parts.findLastIndex(p => bySlug.has(p))
  const line = lineOf('/' + parts.join('/'))
  if (at < 0 || (line && line.split('/').length - 1 > at)) return raw + rest
  return [pathOf(bySlug.get(parts[at])!), ...raw.split('/').slice(at + 2)].join('/') + rest
}

/** What has to stand behind the "?" of an address that opens one part of a page, and does not: "module=FIN" */
export function missingPart(address: string): string {
  const [raw, rest] = split(address)
  const href = bySlug.get(plain(raw.split('/').at(-1) ?? ''))
  const part = href?.split('?')[1]
  if (!part || lineOf(raw) || new URLSearchParams(rest.split('#')[0]).has(part.split('=')[0])) return ''
  return part
}

/** Where every line of the menu stands: its href -> its address */
type Places = Map<string, string>

const DIRECTOR = GROUPS.filter(g => g.key === 'director')
const ownOfDirector = new Set(DIRECTOR.flatMap(g => g.items.map(i => i.href)))
const OTHERS = GROUPS.filter(g => g.key !== 'director').map(g => ({
  ...g,
  items: [...g.items, ...INSIDE.filter(l => l.group === g.key).map(l => ({ ...l, icon: '', roles: [] }))],
}))

/** All groups and pages, also those that are hidden or that this role does not see: they have an address as well. What stands in
 *  two groups, such as MY MAP, belongs to the first one. */
const treeFor = (rows: LayoutRow[], director: boolean) =>
  buildTree(
    rows.map(r => ({ ...r, hidden: false })),
    director ? TOP.filter(i => !ownOfDirector.has(i.href)) : TOP,
    director ? [...DIRECTOR, ...OTHERS] : [...OTHERS, ...DIRECTOR],
    GROUPS,
  )

function collect(nodes: TreeNode[], before: string[], into: Places) {
  for (const n of nodes) {
    if (n.type === 'group') collect(n.children, [...before, slugOf(n.label) || slugOf(n.key)], into)
    else {
      const own = slugOf(n.item.label)
      // LANDED COST in the group LANDED COST is named once
      const way = before.at(-1) === own ? before : [...before, own]
      into.set(n.item.href, '/' + way.map(p => encodeURIComponent(p).replaceAll('%26', '&')).join('/'))
    }
  }
  return into
}

/** The places in the menu as it is now. The Logistics Director has some pages in a group of his own. */
export function placesOf(rows: LayoutRow[], role?: Role | null): Places {
  const places: Places = new Map()
  for (const l of LINES) if (!l.group) places.set(l.href, '/' + slugOf(l.label))
  collect(treeFor(rows, role === 'logistics_director'), [], places)
  for (const l of UNDER) places.set(l.href, `${places.get(l.under)}/${slugOf(l.label)}`)
  return places
}

const asks = (href: string, query: URLSearchParams) =>
  [...new URLSearchParams(href.split('?')[1] ?? '')].every(([k, v]) => query.get(k) === v)

/** The address of a page of the app, which may come with an id or with something behind the "?". Anything else stays as it is. */
export function addressOf(places: Places, to: string): string {
  if (!/^\/(?!\/)/.test(to)) return to
  const [path, rest] = split(pageOf(to))
  const page = lineOf(path)
  if (!page) return to
  const query = new URLSearchParams(rest.split('#')[0])
  const line =
    path === page ? LINES.find(l => l.href.includes('?') && pathOf(l.href) === page && asks(l.href, query)) : undefined
  return (places.get(line?.href ?? page) ?? page) + path.slice(page.length) + rest
}

/** Whether this is an address of the menu as it is now: an address from before a page was moved is not. */
export function isCurrent(rows: LayoutRow[], address: string): boolean {
  const same = (path: string) => path.split('/').map(plain).join('/')
  const asked = same(split(address)[0])
  const page = same(split(pageOf(address))[0])
  const line = lineOf(page)
  if (!line) return true
  const rest = page.slice(line.length)
  return ([null, 'logistics_director'] as const).some(role =>
    [...placesOf(rows, role)].some(([href, at]) => pathOf(href) === line && same(at) + rest === asked),
  )
}
