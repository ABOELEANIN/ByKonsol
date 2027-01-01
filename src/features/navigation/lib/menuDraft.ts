// The rules of the MENU LAYOUT editor: the menu as a flat list of nodes, in the order of the screen. No screen code.
import { currentHref, type LayoutRow, type NavLink } from '../components/NavLayout'

export type MenuNode = {
  cid: string
  parent: string | null
  kind: 'group' | 'link'
  href?: string
  group_key?: string
  label?: string
  color?: string
  hidden?: boolean
}
type MenuGroup = { key: string; label: string; color: string; items: NavLink[]; parent?: string }

/** This page itself can never be hidden: there would be no way back to it. */
export const EDITOR = '/platform/menu'
const COLORS = ['#129AF1', '#4754E8', '#8844F5', '#22C55E', '#F97316', '#FBBF24', '#EF4444', '#14B8A6']

let seq = 0
const nid = () => 'n' + ++seq + '_' + Math.random().toString(36).slice(2, 7)

/** Every page once, with the group it belongs to in the built-in menu. */
export function catalogOf(c: { top: NavLink[]; groups: MenuGroup[] }) {
  const items = new Map<string, NavLink & { home: string }>()
  c.top.forEach((i: NavLink) => {
    if (!items.has(i.href)) items.set(i.href, { ...i, home: '' })
  })
  c.groups.forEach(g =>
    g.items.forEach((i: NavLink) => {
      if (!items.has(i.href)) items.set(i.href, { ...i, home: g.key })
    }),
  )
  return {
    items,
    groups: c.groups,
    top: c.top,
  }
}

type Catalog = ReturnType<typeof catalogOf>

/** The group with this key in the draft; added in its built-in place when it is not there. */
function groupIn(out: MenuNode[], cat: Catalog, key: string): string {
  const there = out.find(n => n.kind === 'group' && n.group_key === key)
  if (there) return there.cid
  const def = cat.groups.find(x => x.key === key)!
  const parent = def.parent ? groupIn(out, cat, def.parent) : null
  const cid = nid()
  out.push({ cid, parent, kind: 'group', group_key: key, label: def.label, color: def.color })
  return cid
}

/** Built-in menu as a draft. */
export function builtInDraft(cat: Catalog): MenuNode[] {
  const out: MenuNode[] = []
  const seen = new Set<string>()
  cat.top.forEach(i => {
    if (!seen.has(i.href)) {
      seen.add(i.href)
      out.push({ cid: nid(), parent: null, kind: 'link', href: i.href })
    }
  })
  cat.groups.forEach(g => {
    const gid = groupIn(out, cat, g.key)
    g.items.forEach(i => {
      if (!seen.has(i.href)) {
        seen.add(i.href)
        out.push({ cid: nid(), parent: gid, kind: 'link', href: i.href })
      }
    })
  })
  return out
}

/** Saved layout as a draft, plus pages it does not mention yet in their built-in group. */
export function savedDraft(rows: LayoutRow[], cat: Catalog): MenuNode[] {
  const out: MenuNode[] = rows
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(r => ({
      cid: r.id,
      parent: r.parent_id,
      kind: r.kind,
      href: r.href ? currentHref(r.href) : undefined,
      group_key: r.group_key || undefined,
      label: r.label || undefined,
      color: r.color || undefined,
      hidden: r.hidden,
    }))
  const have = new Set(out.filter(n => n.kind === 'link').map(n => n.href))
  cat.items.forEach((i, href) => {
    if (have.has(href)) return
    let parent: string | null = null
    if (i.home) {
      parent = groupIn(out, cat, i.home)
    }
    out.push({ cid: nid(), parent, kind: 'link', href })
  })
  return out
}

export const childrenOf = (d: MenuNode[], parent: string | null) => d.filter(n => n.parent === parent)
const groupsOf = (d: MenuNode[]) => d.filter(n => n.kind === 'group')

/** The node itself and everything inside it. */
export function withInside(d: MenuNode[], cid: string): Set<string> {
  const inside = new Set([cid])
  let size = 0
  while (size !== inside.size) {
    size = inside.size
    d.forEach(n => {
      if (n.parent && inside.has(n.parent)) inside.add(n.cid)
    })
  }
  return inside
}

/** The names of the groups down to this one. */
export function pathTo(d: MenuNode[], cid: string): string[] {
  const names: string[] = []
  let node = d.find(n => n.cid === cid)
  while (node && names.length < 10) {
    names.unshift(node.label || '')
    const { parent } = node
    node = d.find(n => n.cid === parent)
  }
  return names
}

/** A node goes into a parent, before a sibling or at the end. A group never goes into itself. */
export function moved(d: MenuNode[], cid: string, parent: string | null, before: string | null = null): MenuNode[] {
  const me = d.find(n => n.cid === cid)
  if (!me || (parent && withInside(d, cid).has(parent))) return d
  const rest = d.filter(n => n.cid !== cid)
  let at = before ? rest.findIndex(n => n.cid === before) : -1
  if (at < 0) at = rest.map(n => n.parent).lastIndexOf(parent) + 1 || rest.length
  rest.splice(at, 0, { ...me, parent })
  return rest
}

/** One place up (-1) or down (1) among its siblings. */
export function stepped(d: MenuNode[], cid: string, by: -1 | 1): MenuNode[] {
  const me = d.find(n => n.cid === cid)
  const siblings = me ? childrenOf(d, me.parent) : []
  const other = siblings[siblings.findIndex(n => n.cid === cid) + by]
  if (!me || !other) return d
  return d.map(n => (n === me ? other : n === other ? me : n))
}

export const withGroup = (d: MenuNode[], parent: string | null): MenuNode[] => [
  ...d,
  {
    cid: nid(),
    parent,
    kind: 'group',
    group_key: 'g_' + Date.now().toString(36),
    label: 'NEW GROUP',
    color: COLORS[groupsOf(d).length % COLORS.length],
  },
]

/** The group goes, its contents move one level up. */
export function withoutGroup(d: MenuNode[], cid: string): MenuNode[] {
  const up = d.find(n => n.cid === cid)?.parent ?? null
  return d.filter(n => n.cid !== cid).map(n => (n.parent === cid ? { ...n, parent: up } : n))
}

export const changed = (d: MenuNode[], cid: string, patch: Partial<MenuNode>): MenuNode[] =>
  d.map(n => (n.cid === cid ? { ...n, ...patch } : n))

export const hasNamelessGroup = (d: MenuNode[]): boolean => groupsOf(d).some(n => !(n.label || '').trim())

/** What is stored: parents before their contents, the order kept. */
export const toStore = (
  d: MenuNode[],
  parent: string | null = null,
): Record<string, string | number | boolean | null>[] =>
  childrenOf(d, parent).flatMap((n, i) => [
    {
      cid: n.cid,
      parent,
      kind: n.kind,
      href: n.href || null,
      group_key: n.group_key || null,
      label: n.kind === 'group' ? (n.label || '').trim() : null,
      color: n.color || null,
      hidden: n.kind === 'link' && n.href !== EDITOR ? !!n.hidden : false,
      sort_order: i,
    },
    ...(n.kind === 'group' ? toStore(d, n.cid) : []),
  ])

const named = new WeakMap<MenuNode[], { cid: string; names: string[] }[]>()
/** Every group with the names down to it, worked out once for a menu: each row lists them all. */
export function placesOf(d: MenuNode[]) {
  const there = named.get(d)
  if (there) return there
  const places = groupsOf(d).map(g => ({ cid: g.cid, names: pathTo(d, g.cid) }))
  named.set(d, places)
  return places
}
