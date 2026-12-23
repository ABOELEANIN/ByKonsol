'use client'
// MENU LAYOUT (Portal Super Admin, 18 Dec 2026): arrange the side menu for every user.
// Groups can sit inside groups. Drag a row onto a group to put it inside, onto a link to put it before that link,
// or use the arrows and the "Move to" list. Saved in public.nav_menu_nodes through fn_nav_menu_save.
import { useState } from 'react'
import { useT } from '@/infra/i18n/client'
<<<<<<< HEAD
import { Btn, C, PageHeader, Panel, exo, useToast } from '@/shared/ui/kit'
import { useMenuEditor } from '../hooks/useMenuEditor'
import { childrenOf, moved, withGroup } from '../lib/menuDraft'
import { MenuRow } from './menuEditor/MenuRow'
=======
import { roleLabel } from '@/shared/lib/roleLabel'
import { NAV_CATALOG, currentHref, storeNavLayout, type LayoutRow, type NavLink } from '@/features/navigation'
import { PageIcon } from '@/shared/ui/PageIcon'
>>>>>>> origin/main
import NavStartPages from './NavStartPages'

export default function NavMenuEditor() {
  const t = useT()
  const { flash, node: toast } = useToast()
  const m = useMenuEditor(flash)
  const { draft } = m
  const [drag, setDrag] = useState<string | null>(null)

  if (!draft)
    return (
<<<<<<< HEAD
      <div style={{ padding: 32, fontFamily: exo, color: C.muted }}>
        {m.failed ? (
          <>
            <span role="alert">{m.failed}</span>{' '}
            <Btn small variant="ghost" onClick={m.load}>
              {t('Try again')}
            </Btn>
          </>
        ) : (
          t('Loading…')
        )}
=======
      <div key={n.cid}>
        <div
          draggable
          onDragStart={e => {
            setDrag(n.cid)
            e.dataTransfer.effectAllowed = 'move'
          }}
          onDragEnd={() => setDrag(null)}
          onDragOver={e => {
            if (drag && drag !== n.cid && !(isGroup && descendants(drag).has(n.cid))) e.preventDefault()
          }}
          onDrop={e => {
            e.preventDefault()
            if (!drag || drag === n.cid) return
            if (isGroup) moveTo(drag, n.cid)
            else moveTo(drag, n.parent, n.cid)
            setDrag(null)
          }}
          className="byk-nav-row"
          style={{
            ['--d' as string]: depth,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 10px',
            marginLeft: depth * 24,
            borderLeft: `3px solid ${isGroup ? n.color || C.blue : 'transparent'}`,
            background: drag === n.cid ? 'rgba(56,189,248,0.08)' : isGroup ? 'rgba(99,102,241,0.05)' : 'transparent',
            borderBottom: `1px solid ${C.border}`,
            opacity: n.hidden ? 0.5 : 1,
            cursor: 'grab',
          }}
        >
          <span title={t('Drag to move')} style={{ color: C.faint, fontSize: 14, width: 14 }}>
            ⠿
          </span>
          {isGroup ? (
            <>
              <input
                value={n.label || ''}
                onChange={e => update(n.cid, { label: e.target.value.toUpperCase() })}
                aria-label={t('Group name')}
                className="byk-nav-name"
                style={{ ...sel, fontWeight: 700, minWidth: 180, color: n.color || C.text, letterSpacing: '0.03em' }}
              />
              <input
                type="color"
                value={n.color || '#6366F1'}
                onChange={e => update(n.cid, { color: e.target.value.toUpperCase() })}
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
              <span style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
                {draft.filter(x => x.kind === 'link' && descendants(n.cid).has(x.cid)).length} {t('links')}
              </span>
            </>
          ) : (
            <>
              <PageIcon href={currentHref(n.href || '')} glyph={item?.icon} />
              <span
                className="byk-nav-name"
                style={{ fontFamily: exo, fontWeight: 600, fontSize: 13, color: C.text, minWidth: 160 }}
              >
                {item ? t(item.label) : n.href}
              </span>
              <span className="byk-nav-href" style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
                {n.href}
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
          )}
          <span className="byk-nav-gap" style={{ flex: 1 }} />
          {iconBtn('▲', 'Move up', () => step(n.cid, -1), i <= 0)}
          {iconBtn('▼', 'Move down', () => step(n.cid, 1), i >= sib.length - 1)}
          <select
            aria-label={t('Move to')}
            title={t('Move to')}
            value={n.parent || ''}
            onChange={e => moveTo(n.cid, e.target.value || null)}
            className="byk-nav-move"
            style={sel}
          >
            <option value="">{t('Top level')}</option>
            {groups
              .filter(g => !banned.has(g.cid))
              .map(g => (
                <option key={g.cid} value={g.cid}>
                  {pathOf(g.cid)}
                </option>
              ))}
          </select>
          {isGroup ? (
            <>
              <Btn small variant="ghost" color={C.blue} onClick={() => addGroup(n.cid)}>
                {t('+ GROUP INSIDE')}
              </Btn>
              <Btn small variant="ghost" color={C.red} onClick={() => removeGroup(n.cid)}>
                {t('REMOVE GROUP')}
              </Btn>
            </>
          ) : (
            n.href !== EDITOR && (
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
                  onChange={e => update(n.cid, { hidden: e.target.checked })}
                />{' '}
                {t('Hide')}
              </label>
            )
          )}
        </div>
        {isGroup && kids(n.cid).map(c => row(c, depth + 1))}
>>>>>>> origin/main
      </div>
    )

  return (
    <div>
      {toast}
      <PageHeader
        kicker="PLATFORM"
        title="MENU LAYOUT"
        sub="ARRANGE THE SIDE MENU FOR EVERY USER. GROUPS CAN SIT INSIDE GROUPS"
      />
      <div
        style={{ fontFamily: exo, fontSize: 13, color: C.muted, margin: '0 0 12px', lineHeight: 1.6, maxWidth: 820 }}
      >
        {t(
          'Drag a row onto a group to put it inside, or onto a link to put it before that link. You can also use the arrows and the "Move to" list. Each user still sees only the links their role allows; a group with nothing to show is hidden. New pages appear in their usual group until you place them.',
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <Btn onClick={m.save} disabled={m.busy || !m.dirty}>
          {t('SAVE FOR EVERYONE')}
        </Btn>
        <Btn variant="ghost" color={C.blue} onClick={() => m.change(d => withGroup(d, null))}>
          {t('+ NEW GROUP')}
        </Btn>
        <Btn variant="ghost" color={C.muted} disabled={!m.dirty} onClick={m.undo}>
          {t('UNDO CHANGES')}
        </Btn>
        <Btn variant="ghost" color={C.red} disabled={m.busy || !m.custom} onClick={m.reset}>
          {t('BACK TO BUILT-IN MENU')}
        </Btn>
        <span style={{ fontFamily: exo, fontSize: 12, color: m.custom ? C.green : C.faint }}>
          {m.custom ? t('Your menu layout is in use.') : t('The built-in menu is in use.')}
        </span>
      </div>
      <Panel>
        <div>
          {childrenOf(draft, null).map(n => (
            <MenuRow key={n.cid} n={n} depth={0} m={m} draft={draft} drag={drag} setDrag={setDrag} />
          ))}
          <div
            onDragOver={e => {
              if (drag) e.preventDefault()
            }}
            onDrop={e => {
              e.preventDefault()
              if (drag) {
                m.change(d => moved(d, drag, null))
                setDrag(null)
              }
            }}
            style={{
              fontFamily: exo,
              fontSize: 12,
              color: C.faint,
              padding: '14px 10px',
              margin: '8px 0 4px',
              border: `1px dashed ${C.border}`,
              borderRadius: 4,
              textAlign: 'center',
            }}
          >
            {t('Drop here to move to the top level')}
          </div>
        </div>
      </Panel>
      <NavStartPages items={Array.from(m.cat.items.values())} flash={flash} />
    </div>
  )
}
