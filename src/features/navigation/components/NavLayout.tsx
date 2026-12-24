'use client'
// Side menu layout set by the Portal Super Admin (18 Dec 2026). One layout for every user.
// public.nav_menu_nodes holds groups (nested to any depth) and links. Empty = the built-in menu.
// Role rules still decide which links each user sees; groups with nothing visible are hidden.
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { getNavMenu } from '../data/menu'

export type NavLink = { href: string; label: string; icon: string; roles: string[] }
type NavGroupDef = { key: string; label: string; color: string; items: NavLink[]; parent?: string }
export type LayoutRow = {
  id: string
  parent_id: string | null
  kind: 'group' | 'link'
  href: string | null
  group_key: string | null
  label: string | null
  color: string | null
  sort_order: number
  hidden: boolean
}
export type TreeNode =
  { type: 'link'; item: NavLink } | { type: 'group'; key: string; label: string; color: string; children: TreeNode[] }

// Pages that moved: a layout saved before the move still finds them.
const MOVED: Record<string, string> = {
  '/platform/companies': '/platform/organizations',
  '/stakeholders': '/external-organizations',
  '/partner-data': '/external-organization-data',
  '/admin/items': '/admin/goods&services',
}
export const currentHref = (href: string) => MOVED[href] || href

const CACHE = 'byk-nav-layout'
const NAV_EVENT = 'byk-nav-layout'

/** The saved layout (null = built-in menu). Cached in the browser so the menu does not jump. */
export function useNavLayout(): LayoutRow[] | null {
  const [rows, setRows] = useState<LayoutRow[] | null>(null)
  useEffect(() => {
    let off = false
    try {
      const c = localStorage.getItem(CACHE)
      if (c) {
        const v = JSON.parse(c)
        if (Array.isArray(v) && v.length) setRows(v)
      }
    } catch {}
    const load = () =>
      getNavMenu(createClient()).then(({ data, error }) => {
        if (off || error) return
        const v = Array.isArray(data) && data.length ? (data as LayoutRow[]) : null
        setRows(v)
        try {
          if (v) localStorage.setItem(CACHE, JSON.stringify(v))
          else localStorage.removeItem(CACHE)
        } catch {}
      })
    load()
    const on = () => load()
    window.addEventListener(NAV_EVENT, on)
    return () => {
      off = true
      window.removeEventListener(NAV_EVENT, on)
    }
  }, [])
  return rows
}

export function storeNavLayout(rows: LayoutRow[] | null) {
  try {
    if (rows && rows.length) localStorage.setItem(CACHE, JSON.stringify(rows))
    else localStorage.removeItem(CACHE)
  } catch {}
  try {
    window.dispatchEvent(new Event(NAV_EVENT))
  } catch {}
}

type BuiltIn = { key: string; label: string }
/** A group that still has its built-in name shows it in the language of the page. */
function groupLabel(label: string, def: NavGroupDef | undefined, builtIn: BuiltIn[]): string {
  const unchanged = def && label && label === builtIn.find(b => b.key === def.key)?.label
  return unchanged ? def.label : label
}

/** Builds the menu tree from the layout and the links this user may see. Links the layout does not
 *  mention yet (new pages) stay in their built-in group, so nothing ever disappears by accident. */
export function buildTree(
  rows: LayoutRow[],
  top: NavLink[],
  groups: NavGroupDef[],
  builtIn: BuiltIn[] = [],
): TreeNode[] {
  const visible = new Map<string, NavLink>()
  const home = new Map<string, string>() // href -> built-in group key ('' = top)
  const place = (i: NavLink, key: string) => {
    if (visible.has(i.href)) return
    visible.set(i.href, i)
    home.set(i.href, key)
  }
  top.forEach(i => place(i, ''))
  groups.forEach(g => g.items.forEach(i => place(i, g.key)))
  const kids = new Map<string | null, LayoutRow[]>()
  rows.forEach(r => {
    const k = r.parent_id || null
    if (!kids.has(k)) kids.set(k, [])
    kids.get(k)!.push(r)
  })
  kids.forEach(l => l.sort((a, b) => a.sort_order - b.sort_order))
  const used = new Set<string>()
  const byKey = new Map<string, TreeNode & { type: 'group' }>()
  const link = (r: LayoutRow): TreeNode | null => {
    if (!r.href) return null
    const href = currentHref(r.href)
    used.add(href)
    const item = visible.get(href)
    return item && !r.hidden ? { type: 'link', item } : null
  }
  const below = (id: string | null, depth: number) => (kids.get(id) || []).flatMap(r => make(r, depth) ?? [])
  const make = (r: LayoutRow, depth: number): TreeNode | null => {
    if (r.kind === 'link') return link(r)
    if (depth > 8) return null
    const def = groups.find(g => g.key === r.group_key)
    const g: TreeNode & { type: 'group' } = {
      type: 'group',
      key: r.group_key || r.id,
      color: r.color || def?.color || '#6366F1',
      label: groupLabel(r.label || '', def, builtIn),
      children: below(r.id, depth + 1),
    }
    if (r.group_key && !byKey.has(r.group_key)) byKey.set(r.group_key, g)
    return g
  }
  const root = below(null, 0)
  // links not placed yet: built-in place
  const looseTop: TreeNode[] = []
  const extra: (TreeNode & { type: 'group' })[] = []
  /** The group with this key; made in its built-in place when the layout does not have it. */
  const groupOf = (key: string): TreeNode & { type: 'group' } => {
    const there = byKey.get(key)
    if (there) return there
    const def = groups.find(x => x.key === key)!
    const g: TreeNode & { type: 'group' } = { type: 'group', key, label: def.label, color: def.color, children: [] }
    byKey.set(key, g)
    const siblings = def.parent ? groupOf(def.parent).children : extra
    siblings.push(g)
    return g
  }
  visible.forEach((item, href) => {
    if (used.has(href)) return
    const k = home.get(href) || ''
    if (!k) {
      looseTop.push({ type: 'link', item })
      return
    }
    groupOf(k).children.push({ type: 'link', item })
  })
  const prune = (l: TreeNode[]): TreeNode[] =>
    l
      .map(n => (n.type === 'group' ? { ...n, children: prune(n.children) } : n))
      .filter(n => n.type === 'link' || n.children.length > 0)
  return prune([...looseTop, ...root, ...extra])
}
