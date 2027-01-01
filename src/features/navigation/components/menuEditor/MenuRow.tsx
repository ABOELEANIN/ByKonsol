'use client'
import { memo, type CSSProperties } from 'react'
import { useT } from '@/infra/i18n/client'
import { roleLabel } from '@/shared/lib/roleLabel'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { AppIcon, PageIcon } from '@/shared/ui/PageIcon'
import { GROUP_ICONS } from '@/shared/ui/iconMap'
import { currentHref } from '../../lib/menuTree'
import type { MenuEditor } from '../../hooks/useMenuEditor'
import {
  EDITOR,
  changed,
  childrenOf,
  moved,
  placesOf,
  stepped,
  withGroup,
  withInside,
  withoutGroup,
  type MenuNode,
} from '../../lib/menuDraft'

type RowProps = { n: MenuNode; m: MenuEditor; draft: MenuNode[] }

const sel: CSSProperties = {
  background: 'transparent',
  color: C.text,
  border: `1px solid ${C.border}`,
  borderRadius: 4,
  fontFamily: exo,
  fontSize: 12,
  padding: '3px 6px',
  maxWidth: 220,
}

function IconButton({
  sign,
  title,
  disabled,
  onClick,
}: {
  sign: string
  title: string
  disabled: boolean
  onClick: () => void
}) {
  const t = useT()
  return (
    <button
      type="button"
      title={t(title)}
      aria-label={t(title)}
      disabled={disabled}
      onClick={onClick}
      style={{
        width: 26,
        height: 26,
        background: 'transparent',
        border: `1px solid ${C.border}`,
        borderRadius: 4,
        color: disabled ? C.faint : C.muted,
        cursor: disabled ? 'default' : 'pointer',
        fontSize: 12,
        lineHeight: 1,
      }}
    >
      {sign}
    </button>
  )
}

function GroupName({ n, m, draft }: RowProps) {
  const t = useT()
  const inside = withInside(draft, n.cid)
  const links = draft.filter(x => x.kind === 'link' && inside.has(x.cid)).length
  const icon = GROUP_ICONS[n.group_key || '']
  return (
    <>
      {icon && <AppIcon name={icon} size={28} />}
      <input
        value={n.label || ''}
        onChange={e => {
          const label = e.target.value.toUpperCase()
          m.change(d => changed(d, n.cid, { label }))
        }}
        aria-label={t('Group name')}
        className="byk-nav-name"
        style={{ ...sel, fontWeight: 700, minWidth: 180, color: n.color || C.text, letterSpacing: '0.03em' }}
      />
      <input
        type="color"
        value={n.color || '#4754E8'}
        onChange={e => {
          const color = e.target.value.toUpperCase()
          m.change(d => changed(d, n.cid, { color }))
        }}
        aria-label={t('Group colour')}
        title={t('Group colour')}
        style={{
          width: 28,
          height: 24,
          padding: 0,
          border: `1px solid ${C.border}`,
          background: 'transparent',
          cursor: 'pointer',
        }}
      />
      <span className="byk-nav-count" style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
        {links} {t('links')}
      </span>
    </>
  )
}

function LinkName({ n, m }: Pick<RowProps, 'n' | 'm'>) {
  const t = useT()
  const item = n.href ? m.cat.items.get(n.href) : undefined
  return (
    <>
      <PageIcon href={currentHref(n.href || '')} glyph={item?.icon} size={28} />
      <span
        className="byk-nav-name"
        style={{ fontFamily: exo, fontWeight: 600, fontSize: 13, color: C.text, minWidth: 160 }}
      >
        {item ? t(item.label) : n.href}
      </span>
      <span className="byk-nav-href" style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
        <bdi dir="ltr">{n.href}</bdi>
      </span>
      {item && item.roles.length < 5 && (
        <span
          className="byk-nav-roles"
          title={t('Only these roles see it')}
          style={{ fontFamily: mono, fontSize: 10, color: C.faint }}
        >
          ({item.roles.map(r => t(roleLabel(r))).join(', ')})
        </span>
      )}
    </>
  )
}

/** The list of all groups. It stands in every row, so it is drawn again only when the menu changed, not while a row is dragged. */
const MoveTo = memo(function MoveTo({ n, change, draft }: Pick<RowProps, 'n' | 'draft'> & Pick<MenuEditor, 'change'>) {
  const t = useT()
  const banned = n.kind === 'group' ? withInside(draft, n.cid) : new Set<string>()
  return (
    <select
      aria-label={t('Move to')}
      title={t('Move to')}
      value={n.parent || ''}
      onChange={e => {
        const to = e.target.value || null
        change(d => moved(d, n.cid, to))
      }}
      className="byk-nav-move"
      style={sel}
    >
      <option value="">{t('Top level')}</option>
      {placesOf(draft)
        .filter(g => !banned.has(g.cid))
        .map(g => (
          <option key={g.cid} value={g.cid}>
            {g.names.map(x => t(x)).join(' › ')}
          </option>
        ))}
    </select>
  )
})

/** The arrows, the "Move to" list, and what a group or a link has of its own. */
function RowTools({ n, m, draft }: RowProps) {
  const t = useT()
  const siblings = childrenOf(draft, n.parent)
  const i = siblings.findIndex(s => s.cid === n.cid)
  return (
    <>
      <IconButton sign="▲" title="Move up" disabled={i <= 0} onClick={() => m.change(d => stepped(d, n.cid, -1))} />
      <IconButton
        sign="▼"
        title="Move down"
        disabled={i >= siblings.length - 1}
        onClick={() => m.change(d => stepped(d, n.cid, 1))}
      />
      <MoveTo n={n} change={m.change} draft={draft} />
      {n.kind === 'group' && (
        <>
          <Btn small variant="ghost" color={C.blue} onClick={() => m.change(d => withGroup(d, n.cid))}>
            {t('+ GROUP INSIDE')}
          </Btn>
          <Btn small variant="ghost" color={C.red} onClick={() => m.change(d => withoutGroup(d, n.cid))}>
            {t('REMOVE GROUP')}
          </Btn>
        </>
      )}
      {n.kind === 'link' && n.href !== EDITOR && (
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            fontFamily: exo,
            fontSize: 12,
            color: C.muted,
            whiteSpace: 'nowrap',
          }}
        >
          <input
            type="checkbox"
            checked={!!n.hidden}
            onChange={e => {
              const hidden = e.target.checked
              m.change(d => changed(d, n.cid, { hidden }))
            }}
          />{' '}
          {t('Hide')}
        </label>
      )}
    </>
  )
}

/** One group or link; a group shows its contents under it. */
export function MenuRow({
  n,
  depth,
  m,
  draft,
  drag,
  setDrag,
}: RowProps & { depth: number; drag: string | null; setDrag: (cid: string | null) => void }) {
  const t = useT()
  const isGroup = n.kind === 'group'
  return (
    <div>
      <div
        draggable
        onDragStart={e => {
          setDrag(n.cid)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onDragEnd={() => setDrag(null)}
        onDragOver={e => {
          if (drag && drag !== n.cid && !(isGroup && withInside(draft, drag).has(n.cid))) e.preventDefault()
        }}
        onDrop={e => {
          e.preventDefault()
          if (!drag || drag === n.cid) return
          m.change(d => (isGroup ? moved(d, drag, n.cid) : moved(d, drag, n.parent, n.cid)))
          setDrag(null)
        }}
        className="byk-nav-row"
        style={{
          ['--d' as string]: depth,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 10px',
          marginInlineStart: depth * 24,
          borderInlineStart: `3px solid ${isGroup ? n.color || C.blue : 'transparent'}`,
          background: drag === n.cid ? 'rgba(18,154,241,0.08)' : isGroup ? 'rgba(71,84,232,0.05)' : 'transparent',
          borderBottom: `1px solid ${C.border}`,
          opacity: n.hidden ? 0.5 : 1,
          cursor: 'grab',
        }}
      >
        <span title={t('Drag to move')} style={{ color: C.faint, fontSize: 14, width: 14 }}>
          ⠿
        </span>
        {isGroup ? <GroupName n={n} m={m} draft={draft} /> : <LinkName n={n} m={m} />}
        <span className="byk-nav-gap" style={{ flex: 1 }} />
        <RowTools n={n} m={m} draft={draft} />
      </div>
      {isGroup &&
        childrenOf(draft, n.cid).map(c => (
          <MenuRow key={c.cid} n={c} depth={depth + 1} m={m} draft={draft} drag={drag} setDrag={setDrag} />
        ))}
    </div>
  )
}
