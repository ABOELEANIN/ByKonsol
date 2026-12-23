'use client'
// MENU LAYOUT (Portal Super Admin, 18 Dec 2026): arrange the side menu for every user.
// Groups can sit inside groups. Drag a row onto a group to put it inside, onto a link to put it before that link,
// or use the arrows and the "Move to" list. Saved in public.nav_menu_nodes through fn_nav_menu_save.
import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { navMenuGet, navMenuReset, navMenuSave } from '../data/menuEditor'
import { Btn, C, PageHeader, Panel, errMsg, exo, mono, useToast } from '@/shared/ui/kit'
import { useT } from '@/infra/i18n/client'
import { roleLabel } from '@/shared/lib/roleLabel'
import { NAV_CATALOG, currentHref, storeNavLayout, type LayoutRow, type NavLink } from '@/features/navigation'
import { PageIcon } from '@/shared/ui/PageIcon'
import NavStartPages from './NavStartPages'

type D = {
  cid: string
  parent: string | null
  kind: 'group' | 'link'
  href?: string
  group_key?: string
  label?: string
  color?: string
  hidden?: boolean
}
const EDITOR = '/platform/menu'
let seq = 0
const nid = () => 'n' + ++seq + '_' + Math.random().toString(36).slice(2, 7)
const COLORS = ['#38BDF8', '#6366F1', '#A855F7', '#22C55E', '#F97316', '#FBBF24', '#EF4444', '#14B8A6']

function catalog() {
  const c = NAV_CATALOG()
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
    groups: c.groups as { key: string; label: string; color: string; items: NavLink[] }[],
    top: c.top as NavLink[],
  }
}

/** Built-in menu as a draft. */
function builtInDraft(cat: ReturnType<typeof catalog>): D[] {
  const out: D[] = []
  const seen = new Set<string>()
  cat.top.forEach(i => {
    if (!seen.has(i.href)) {
      seen.add(i.href)
      out.push({ cid: nid(), parent: null, kind: 'link', href: i.href })
    }
  })
  cat.groups.forEach(g => {
    const gid = nid()
    out.push({ cid: gid, parent: null, kind: 'group', group_key: g.key, label: g.label, color: g.color })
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
function savedDraft(rows: LayoutRow[], cat: ReturnType<typeof catalog>): D[] {
  const out: D[] = rows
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
      let g = out.find(n => n.kind === 'group' && n.group_key === i.home)
      if (!g) {
        const def = cat.groups.find(x => x.key === i.home)!
        g = { cid: nid(), parent: null, kind: 'group', group_key: def.key, label: def.label, color: def.color }
        out.push(g)
      }
      parent = g.cid
    }
    out.push({ cid: nid(), parent, kind: 'link', href })
  })
  return out
}

export default function NavMenuEditor() {
  const t = useT()
  const { flash, node: toast } = useToast()
  const cat = useMemo(catalog, [])
  const [draft, setDraft] = useState<D[] | null>(null)
  const [saved, setSaved] = useState<D[] | null>(null)
  const [custom, setCustom] = useState(false)
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState<string | null>(null)

  const load = async () => {
    const { data, error } = await navMenuGet(createClient())
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const rows = (Array.isArray(data) ? data : []) as LayoutRow[]
    const d = rows.length ? savedDraft(rows, cat) : builtInDraft(cat)
    setCustom(rows.length > 0)
    setDraft(d)
    setSaved(d)
  }
  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- loads once when the screen opens; load is also called after saving

  if (!draft) return <div style={{ padding: 32, fontFamily: exo, color: C.muted }}>{t('Loading…')}</div>

  const kids = (p: string | null) => draft.filter(n => n.parent === p)
  const descendants = (cid: string): Set<string> => {
    const s = new Set<string>([cid])
    let grew = true
    while (grew) {
      grew = false
      draft.forEach(n => {
        if (n.parent && s.has(n.parent) && !s.has(n.cid)) {
          s.add(n.cid)
          grew = true
        }
      })
    }
    return s
  }
  const groups = draft.filter(n => n.kind === 'group')
  const pathOf = (cid: string | null): string => {
    const names: string[] = []
    let c = cid
    let guard = 0
    while (c && guard++ < 10) {
      const g = draft.find(n => n.cid === c)
      if (!g) break
      names.unshift(t(g.label || ''))
      c = g.parent
    }
    return names.join(' › ')
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  const update = (cid: string, patch: Partial<D>) => setDraft(draft.map(n => (n.cid === cid ? { ...n, ...patch } : n)))
  /** Move a node into a parent, before a sibling (or at the end). */
  const moveTo = (cid: string, parent: string | null, before: string | null = null) => {
    if (parent && descendants(cid).has(parent)) return
    const me = draft.find(n => n.cid === cid)!
    const rest = draft.filter(n => n.cid !== cid)
    const moved = { ...me, parent }
    let at = before ? rest.findIndex(n => n.cid === before) : -1
    if (at < 0) {
      const sib = rest.map((n, i) => (n.parent === parent ? i : -1)).filter(i => i >= 0)
      at = sib.length ? sib[sib.length - 1] + 1 : rest.length
    }
    rest.splice(at, 0, moved)
    setDraft(rest)
  }
  const step = (cid: string, dir: -1 | 1) => {
    const me = draft.find(n => n.cid === cid)!
    const sib = kids(me.parent)
    const i = sib.findIndex(n => n.cid === cid)
    const j = i + dir
    if (j < 0 || j >= sib.length) return
    const a = draft.indexOf(sib[i]),
      b = draft.indexOf(sib[j])
    const next = draft.slice()
    next[a] = sib[j]
    next[b] = sib[i]
    setDraft(next)
  }
  const addGroup = (parent: string | null) => {
    const g: D = {
      cid: nid(),
      parent,
      kind: 'group',
      group_key: 'g_' + Date.now().toString(36),
      label: 'NEW GROUP',
      color: COLORS[groups.length % COLORS.length],
    }
    setDraft([...draft, g])
  }
  const removeGroup = (cid: string) => {
    const me = draft.find(n => n.cid === cid)!
    setDraft(draft.filter(n => n.cid !== cid).map(n => (n.parent === cid ? { ...n, parent: me.parent } : n)))
  }

  const save = async () => {
    if (draft.some(n => n.kind === 'group' && !(n.label || '').trim())) {
      flash(t('Every group needs a name'), false)
      return
    }
    // parents before children, order kept
    const out: Record<string, unknown>[] = []
    const walk = (p: string | null) =>
      kids(p).forEach((n, i) => {
        out.push({
          cid: n.cid,
          parent: p,
          kind: n.kind,
          href: n.href || null,
          group_key: n.group_key || null,
          label: n.kind === 'group' ? (n.label || '').trim() : null,
          color: n.color || null,
          hidden: n.kind === 'link' && n.href !== EDITOR ? !!n.hidden : false,
          sort_order: i,
        })
        if (n.kind === 'group') walk(n.cid)
      })
    walk(null)
    setBusy(true)
    const { error } = await navMenuSave(createClient(), { p_nodes: out })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(t('Menu saved. Every user sees it on their next page load.'))
    storeNavLayout(null)
    await load()
  }
  const reset = async () => {
    setBusy(true)
    const { error } = await navMenuReset(createClient())
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(t('Built-in menu restored for every user.'))
    storeNavLayout(null)
    await load()
  }

  const iconBtn = (label: string, title: string, on: () => void, disabled = false) => (
    <button
      type="button"
      title={t(title)}
      aria-label={t(title)}
      disabled={disabled}
      onClick={on}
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
      {label}
    </button>
  )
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

  const row = (n: D, depth: number): ReactNode => {
    const sib = kids(n.parent)
    const i = sib.findIndex(s => s.cid === n.cid)
    const banned = n.kind === 'group' ? descendants(n.cid) : new Set<string>()
    const item = n.href ? cat.items.get(n.href) : undefined
    const isGroup = n.kind === 'group'
    return (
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
      </div>
    )
  }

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
        <Btn onClick={save} disabled={busy || !dirty}>
          {t('SAVE FOR EVERYONE')}
        </Btn>
        <Btn variant="ghost" color={C.blue} onClick={() => addGroup(null)}>
          {t('+ NEW GROUP')}
        </Btn>
        <Btn variant="ghost" color={C.muted} disabled={!dirty} onClick={() => setDraft(saved)}>
          {t('UNDO CHANGES')}
        </Btn>
        <Btn variant="ghost" color={C.red} disabled={busy || !custom} onClick={reset}>
          {t('BACK TO BUILT-IN MENU')}
        </Btn>
        <span style={{ fontFamily: exo, fontSize: 12, color: custom ? C.green : C.faint }}>
          {custom ? t('Your menu layout is in use.') : t('The built-in menu is in use.')}
        </span>
      </div>
      <Panel>
        <div>
          {kids(null).map(n => row(n, 0))}
          <div
            onDragOver={e => {
              if (drag) e.preventDefault()
            }}
            onDrop={e => {
              e.preventDefault()
              if (drag) {
                moveTo(drag, null)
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
      <NavStartPages items={Array.from(cat.items.values())} flash={flash} />
    </div>
  )
}
