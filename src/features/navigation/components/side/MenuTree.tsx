'use client'
import Link from 'next/link'
import { useT } from '@/infra/i18n/client'
import { PlusBox } from '@/shared/ui/Collapse'
import { AppIcon, PageIcon } from '@/shared/ui/PageIcon'
import { GROUP_ICONS } from '@/shared/ui/iconMap'
import type { SideMenu } from '../../hooks/useSideMenu'
import { isActive } from '../sidebarNav'
import type { NavLink, TreeNode } from '../NavLayout'

const rgbaOf = (hex: string, a = 0.08) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return `rgba(56,189,248,${a})`
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

/** One page of the menu. `parent` is the colour of the group it is in. */
function MenuLink({ item, m, parent }: { item: NavLink; m: SideMenu; parent: string | null }) {
  const t = useT()
  const { open } = m
  const active = isActive(m.path, item.href)
  const color = parent ?? '#38BDF8'
  const nested = !!parent
  return (
    <Link
      href={item.href}
      prefetch={false} // loading every visible menu page ahead kept the server busy while the opened page waited
      title={open ? undefined : t(item.label)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: open ? (nested ? '7px 16px' : '9px 16px') : '9px 0',
        paddingLeft: open && nested ? 38 : undefined,
        justifyContent: open ? 'flex-start' : 'center',
        position: 'relative',
        textDecoration: 'none',
        color: active ? color : 'var(--byk-sub)',
        background: active ? rgbaOf(color) : 'transparent',
        borderLeft: active ? `2px solid ${color}` : '2px solid transparent',
        fontFamily: "'Poppins',sans-serif",
        fontWeight: 600,
        fontSize: 13,
        letterSpacing: '0.03em',
        whiteSpace: 'nowrap',
        transition: 'background .15s, color .15s',
      }}
    >
      <PageIcon href={item.href} glyph={item.icon} size={28} />
      {open && t(item.label)}
    </Link>
  )
}

const countLinks = (n: TreeNode): number => (n.type === 'link' ? 1 : n.children.reduce((s, c) => s + countLinks(c), 0))
const hasActiveIn = (n: TreeNode, act: (href: string) => boolean): boolean =>
  n.type === 'link' ? act(n.item.href) : n.children.some(c => hasActiveIn(c, act))

/** A group with its pages and groups. The group of the page that is open cannot be closed. */
function MenuNode({ n, depth, parent, m }: { n: TreeNode; depth: number; parent: string | null; m: SideMenu }) {
  const t = useT()
  if (n.type === 'link') return <MenuLink item={n.item} m={m} parent={parent} />
  const { open } = m
  const hasActive = hasActiveIn(n, href => isActive(m.path, href))
  const isOpen = !open || hasActive || (m.openGroups[n.key] ?? false)
  return (
    <div style={{ marginTop: open && depth === 0 ? 4 : 0 }}>
      {open ? (
        <button
          type="button"
          onClick={() => !hasActive && m.toggleGroup(n.key, isOpen)}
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
          {!isOpen && <span style={{ fontWeight: 500, fontSize: 11, color: 'var(--byk-dim2)' }}>{countLinks(n)}</span>}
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
          {n.children.map(c => (
            <MenuNode key={keyOf(c)} n={c} depth={depth + 1} parent={n.color} m={m} />
          ))}
        </div>
      )}
    </div>
  )
}

const keyOf = (n: TreeNode) => (n.type === 'link' ? n.item.href : 'g:' + n.key)

/** The menu of this person: loose pages on top, then groups that open and close. */
export function MenuTree({ m }: { m: SideMenu }) {
  return (
    <nav style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '8px 0' }}>
      {m.tree.map(n => (
        <MenuNode key={keyOf(n)} n={n} depth={0} parent={null} m={m} />
      ))}
    </nav>
  )
}
