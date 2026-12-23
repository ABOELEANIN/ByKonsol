'use client'
// Side menu layout set by the Portal Super Admin (18 Dec 2026). One layout for every user.
// public.nav_menu_nodes holds groups (nested to any depth) and links. Empty = the built-in menu.
// Role rules still decide which links each user sees; groups with nothing visible are hidden.
import { useEffect, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { AppIcon } from '@/shared/ui/PageIcon'
import { GROUP_ICONS } from '@/shared/ui/iconMap'
import { getNavMenu } from '../data/menu'

export type NavLink = { href: string; label: string; icon: string; roles: string[] }
type NavGroupDef = { key: string; label: string; color: string; items: NavLink[] }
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
type TreeNode =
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

export const rgbaOf = (hex: string, a = 0.08) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return `rgba(56,189,248,${a})`
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

/** Builds the menu tree from the layout and the links this user may see. Links the layout does not
 *  mention yet (new pages) stay in their built-in group, so nothing ever disappears by accident. */
export function buildTree(
  rows: LayoutRow[],
  top: NavLink[],
  groups: NavGroupDef[],
  builtIn: { key: string; label: string }[] = [],
): TreeNode[] {
  const visible = new Map<string, NavLink>()
  const home = new Map<string, string>() // href -> built-in group key ('' = top)
  top.forEach(i => {
    if (!visible.has(i.href)) {
      visible.set(i.href, i)
      home.set(i.href, '')
    }
  })
  groups.forEach(g =>
    g.items.forEach(i => {
      if (!visible.has(i.href)) {
        visible.set(i.href, i)
        home.set(i.href, g.key)
      }
    }),
  )
  const kids = new Map<string | null, LayoutRow[]>()
  rows.forEach(r => {
    const k = r.parent_id || null
    if (!kids.has(k)) kids.set(k, [])
    kids.get(k)!.push(r)
  })
  kids.forEach(l => l.sort((a, b) => a.sort_order - b.sort_order))
  const used = new Set<string>()
  const byKey = new Map<string, TreeNode & { type: 'group' }>()
  const make = (r: LayoutRow, depth: number): TreeNode | null => {
    if (r.kind === 'link') {
      if (!r.href) return null
      const href = currentHref(r.href)
      used.add(href)
      const item = visible.get(href)
      return item && !r.hidden ? { type: 'link', item } : null
    }
    if (depth > 8) return null
    const def = groups.find(g => g.key === r.group_key)
    const g: TreeNode & { type: 'group' } = {
      type: 'group',
      key: r.group_key || r.id,
      color: r.color || def?.color || '#6366F1',
      label: def && r.label && r.label === builtIn.find(b => b.key === def.key)?.label ? def.label : r.label || '',
      children: (kids.get(r.id) || []).map(c => make(c, depth + 1)).filter(Boolean) as TreeNode[],
    }
    if (r.group_key && !byKey.has(r.group_key)) byKey.set(r.group_key, g)
    return g
  }
  const root = (kids.get(null) || []).map(r => make(r, 0)).filter(Boolean) as TreeNode[]
  // links not placed yet: built-in place
  const looseTop: TreeNode[] = []
  const extra: (TreeNode & { type: 'group' })[] = []
  visible.forEach((item, href) => {
    if (used.has(href)) return
    const k = home.get(href) || ''
    if (!k) {
      looseTop.push({ type: 'link', item })
      return
    }
    let g = byKey.get(k)
    if (!g) {
      const def = groups.find(x => x.key === k)!
      g = { type: 'group', key: k, label: def.label, color: def.color, children: [] }
      byKey.set(k, g)
      extra.push(g)
    }
    g.children.push({ type: 'link', item })
  })
  const prune = (l: TreeNode[]): TreeNode[] =>
    l
      .map(n => (n.type === 'group' ? { ...n, children: prune(n.children) } : n))
      .filter(n => n.type === 'link' || n.children.length > 0)
  return prune([...looseTop, ...root, ...extra])
}

const countLinks = (n: TreeNode): number => (n.type === 'link' ? 1 : n.children.reduce((s, c) => s + countLinks(c), 0))
const hasActiveIn = (n: TreeNode, act: (href: string) => boolean): boolean =>
  n.type === 'link' ? act(n.item.href) : n.children.some(c => hasActiveIn(c, act))

export type LinkFn = (
  item: NavLink,
  active: boolean,
  color: string,
  rgba: string,
  pad: string,
  dim?: boolean,
  nested?: boolean,
) => ReactNode

/** Renders the Super Admin's menu with the Sidebar's own link and group styles. */
export function NavTree({
  tree,
  path,
  open,
  link,
  PlusBox,
  t,
  isActive,
  openGroups,
  toggleGroup,
}: {
  tree: TreeNode[]
  path: string
  open: boolean
  link: LinkFn
  PlusBox: ComponentType<{ open: boolean; color: string; size?: number }>
  t: (s: string) => string
  isActive: (path: string, href: string) => boolean
  openGroups: Record<string, boolean>
  toggleGroup: (k: string, now: boolean) => void
}) {
  const act = (href: string) => isActive(path, href)
  const node = (n: TreeNode, depth: number, parentColor: string | null): ReactNode => {
    if (n.type === 'link') {
      if (!parentColor) return link(n.item, act(n.item.href), '#38BDF8', 'rgba(56,189,248,0.08)', '9px 16px')
      return link(n.item, act(n.item.href), parentColor, rgbaOf(parentColor), '7px 16px', false, true)
    }
    const hasActive = hasActiveIn(n, act)
    const isOpen = !open || hasActive || (openGroups[n.key] ?? false)
    return (
      <div key={'g:' + n.key} style={{ marginTop: open && depth === 0 ? 4 : 0 }}>
        {open ? (
          <button
            type="button"
            onClick={() => !hasActive && toggleGroup(n.key, isOpen)}
            aria-expanded={isOpen}
            title={hasActive ? t('The page you are on is in this group') : isOpen ? t('Collapse') : t('Expand')}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: depth ? '6px 16px 6px 38px' : '8px 16px',
              background: 'transparent',
              border: 'none',
              cursor: hasActive ? 'default' : 'pointer',
              color: hasActive ? n.color : 'var(--byk-sub)',
              textAlign: 'start',
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: depth ? 11 : 12,
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
            }}
          >
            <PlusBox open={isOpen} color={hasActive ? n.color : 'var(--byk-dim2)'} size={depth ? 12 : 14} />
            {GROUP_ICONS[n.key] && <AppIcon name={GROUP_ICONS[n.key]} size={depth ? 24 : 26} />}
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{t(n.label)}</span>
            {!isOpen && (
              <span style={{ fontWeight: 500, fontSize: 11, color: 'var(--byk-dim2)' }}>{countLinks(n)}</span>
            )}
          </button>
        ) : depth === 0 ? (
          <div style={{ height: 1, background: 'var(--byk-border)', margin: '8px 12px' }} />
        ) : null}
        {isOpen && (
          <div style={{ position: 'relative', marginLeft: open && depth ? 14 : 0 }}>
            {open && (
              <div
                aria-hidden="true"
                style={{ position: 'absolute', left: 22, top: 2, bottom: 6, width: 1, background: 'var(--byk-border)' }}
              />
            )}
            {n.children.map(c => node(c, depth + 1, n.color))}
          </div>
        )}
      </div>
    )
  }
  return <>{tree.map(n => node(n, 0, null))}</>
}
