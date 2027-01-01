'use client'
import Link from '@/shared/lib/nav'
import { useT } from '@/infra/i18n/client'
import { PlusBox } from '@/shared/ui/Collapse'
import { AppIcon, PageIcon } from '@/shared/ui/PageIcon'
import { GROUP_ICONS } from '@/shared/ui/iconMap'
import type { SideMenu } from '../../hooks/useSideMenu'
import { isOpenPage } from '../../lib/visibleMenu'
import type { NavLink, TreeNode } from '../../lib/menuTree'

const rgbaOf = (hex: string, a = 0.08) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return `rgba(18,154,241,${a})`
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

/** Room around a page: only its picture when the menu is narrow, further in when it is in a group */
const placeOf = (open: boolean, inner: boolean): React.CSSProperties => {
  if (!open) return { padding: '9px 0', justifyContent: 'center' }
  return { paddingBlock: inner ? 7 : 9, paddingInline: inner ? '38px 16px' : 16, justifyContent: 'flex-start' }
}

/** One page of the menu. `parent` is the colour of the group it is in. */
function MenuLink({ item, m, parent }: { item: NavLink; m: SideMenu; parent: string | null }) {
  const t = useT()
  const { open } = m
  const active = isOpenPage(m.path, item.href, m.page)
  const color = parent ?? '#129AF1'
  return (
    <Link
      href={item.href}
      prefetch={false} // loading every visible menu page ahead kept the server busy while the opened page waited
      title={open ? undefined : t(item.label)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        ...placeOf(open, !!parent),
        position: 'relative',
        textDecoration: 'none',
        color: active ? color : 'var(--byk-sub)',
        background: active ? rgbaOf(color) : 'transparent',
        borderInlineStart: active ? `2px solid ${color}` : '2px solid transparent',
        fontFamily: "'Poppins',sans-serif",
        fontWeight: 600,
        fontSize: 13,
        letterSpacing: '0.03em',
        whiteSpace: open ? 'normal' : 'nowrap', // a long name goes on in a second line instead of being cut
        lineHeight: 1.3,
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

type Group = Exclude<TreeNode, { type: 'link' }>
type HeadProps = { n: Group; inner: boolean; isOpen: boolean; hasActive: boolean; toggle: () => void }
/** The line of a group that opens and closes it */
function GroupHead({ n, inner, isOpen, hasActive, toggle }: HeadProps) {
  const t = useT()
  const closing = isOpen ? t('Collapse') : t('Expand')
  const icon = GROUP_ICONS[n.key]
  const size = inner
    ? { font: 11, icon: 24, box: 12, room: { paddingBlock: 6, paddingInline: '38px 16px' } }
    : { font: 12, icon: 26, box: 14, room: { paddingBlock: 8, paddingInline: 16 } }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={isOpen}
      title={hasActive ? t('The page you are on is in this group') : closing}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        ...size.room,
        background: 'transparent',
        border: 'none',
        cursor: hasActive ? 'default' : 'pointer',
        color: hasActive ? n.color : 'var(--byk-sub)',
        textAlign: 'start',
        fontFamily: "'Poppins',sans-serif",
        fontWeight: 700,
        fontSize: size.font,
        letterSpacing: '0.03em',
        textTransform: 'uppercase', // a button does not take the capitals of the menu around it
        whiteSpace: 'nowrap',
      }}
    >
      <PlusBox open={isOpen} color={hasActive ? n.color : 'var(--byk-dim2)'} size={size.box} />
      {icon && <AppIcon name={icon} size={size.icon} />}
      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{t(n.label)}</span>
      {!isOpen && <span style={{ fontWeight: 500, fontSize: 11, color: 'var(--byk-dim2)' }}>{countLinks(n)}</span>}
    </button>
  )
}
type NodeProps = { depth: number; m: SideMenu }
const Pages = ({ n, depth, m }: NodeProps & { n: Group }) => (
  <div style={{ position: 'relative', marginInlineStart: m.open && depth ? 14 : 0 }}>
    {m.open && (
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          insetInlineStart: 22,
          top: 2,
          bottom: 6,
          width: 1,
          background: 'var(--byk-border)',
        }}
      />
    )}
    {n.children.map(c => (
      <MenuNode key={keyOf(c)} n={c} depth={depth + 1} parent={n.color} m={m} />
    ))}
  </div>
)
const Line = () => <div style={{ height: 1, background: 'var(--byk-border)', margin: '8px 12px' }} />

/** A group with its pages and groups. The group of the page that is open cannot be closed. */
function MenuGroup({ n, depth, m }: NodeProps & { n: Group }) {
  const { open } = m
  const inner = depth > 0
  if (!open)
    return (
      <div>
        {!inner && <Line />}
        <Pages n={n} depth={depth} m={m} />
      </div>
    )
  const hasActive = hasActiveIn(n, href => isOpenPage(m.path, href, m.page))
  const isOpen = hasActive || (m.openGroups[n.key] ?? false)
  const toggle = () => {
    if (!hasActive) m.toggleGroup(n.key, isOpen)
  }
  return (
    <div style={{ marginTop: inner ? 0 : 4 }}>
      <GroupHead {...{ n, inner, isOpen, hasActive, toggle }} />
      {isOpen && <Pages n={n} depth={depth} m={m} />}
    </div>
  )
}
function MenuNode({ n, parent, ...rest }: NodeProps & { n: TreeNode; parent: string | null }) {
  return n.type === 'link' ? <MenuLink item={n.item} m={rest.m} parent={parent} /> : <MenuGroup n={n} {...rest} />
}

const keyOf = (n: TreeNode) => (n.type === 'link' ? n.item.href : 'g:' + n.key)

/** The menu of this person: loose pages on top, then groups that open and close. All of it in capitals, however a name was typed. */
export function MenuTree({ m }: { m: SideMenu }) {
  return (
    <nav
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: '8px 0',
        textTransform: 'uppercase',
      }}
    >
      {m.tree.map(n => (
        <MenuNode key={keyOf(n)} n={n} depth={0} parent={null} m={m} />
      ))}
    </nav>
  )
}
