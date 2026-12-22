'use client'

import { usePathname } from 'next/navigation'
import { useT } from '@/infra/i18n/client'
import { useCustomsOn } from '@/features/customs/settings'
import { useFeatures, useModuleBadgeSplit, featureAllows } from '@/features/company/features'
import { useAppearance } from '@/features/appearance'
import { useNavLayout, buildTree, NavTree, type LinkFn } from './NavLayout'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import AppRefresh from '@/shared/ui/AppRefresh'
import LanguageSwitch from '@/shared/ui/LanguageSwitch'
import ThemeToggle from '@/shared/ui/ThemeToggle'
import CacheSize from '@/shared/ui/CacheSize'
import { PlusBox } from '@/shared/ui/Collapse'
import { ActAsButton, UpgradeButton } from '@/features/access'
import {
  PROCESS_BUILDER,
  navItems,
  TOP,
  GROUPS,
  adminItems,
  platformItems,
  modules,
  isActive,
  ROLE_COLOR,
  ROLE_LABEL,
} from './sidebarNav'
import type { Role, NavItem } from './sidebarNav'
import { NavIcon, BykMark, SocialLinks } from './SidebarParts'
export { NAV_CATALOG } from './sidebarNav'

export interface SidebarMe {
  full_name: string
  username: string | null
  company_name: string
  portal_role: Role | null
  isPlatformAdmin: boolean
  canBuildProcesses: boolean
}

export default function Sidebar({ me }: { me: SidebarMe }) {
  const path = usePathname()
  const t = useT()
  const role: Role = me.portal_role || 'stakeholder_user'
  const customsOn = useCustomsOn()
  const features = useFeatures()
  useModuleBadgeSplit()
  useAppearance()
  const can = (i: NavItem) =>
    (PROCESS_BUILDER.includes(i.href) ? me.canBuildProcesses : i.roles.includes(role)) &&
    (!i.href.startsWith('/customs') || customsOn) &&
    featureAllows(i.href, features)
  const navVisible = navItems.filter(can)
  const topVisible = TOP.filter(can)
  const groupsVisible = GROUPS.map(g => ({
    ...g,
    label: g.key === 'data' && (role === 'super_admin' || role === 'portal_admin') ? 'ALL ORGANIZATIONS DATA' : g.label,
    items: g.items.filter(can),
  })).filter(g => g.items.length > 0)
  const navLayout = useNavLayout()
  const navTree = navLayout ? buildTree(navLayout, topVisible, groupsVisible, GROUPS) : null
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  const toggleGroup = (k: string, now: boolean) => {
    const next = { ...openGroups, [k]: !now }
    setOpenGroups(next)
    try {
      localStorage.setItem('byk-side-groups', JSON.stringify(next))
    } catch {}
  }
  const adminVisible = adminItems.filter(can)
  const platformVisible = platformItems.filter(can)
  // Pinned = always open and pushes the page. Unpinned = slim icon rail that opens over the page on hover.
  const [pinned, setPinned] = useState(true)
  const [hover, setHover] = useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem('byk-sidebar-pinned') === '0') setPinned(false)
    } catch {}
  }, [])
  const togglePin = () => {
    const next = !pinned
    setPinned(next)
    setHover(false)
    try {
      localStorage.setItem('byk-sidebar-pinned', next ? '1' : '0')
    } catch {}
  }
  // Phones: the menu slides in from a compact top bar
  const [mobile, setMobile] = useState(false)
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const on = () => setMobile(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  useEffect(() => {
    setMenu(false)
  }, [path])
  useEffect(() => {
    if (!menu) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [menu])
  const open = pinned || hover || mobile
  const W = 293,
    RAIL = 56

  const link = (
    item: NavItem,
    active: boolean,
    color: string,
    rgba: string,
    pad: string,
    fs: number,
    dim = false,
    nested = false,
  ) => (
    <Link
      key={item.href + color}
      href={item.href}
      prefetch={false} // loading every visible menu page ahead kept the server busy while the opened page waited
      title={open ? undefined : t(item.label)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: open ? pad : '9px 0',
        paddingLeft: open && nested ? 38 : undefined,
        justifyContent: open ? 'flex-start' : 'center',
        position: 'relative',
        textDecoration: 'none',
        color: active ? color : 'var(--byk-sub)',
        background: active ? rgba : 'transparent',
        borderLeft: active ? `2px solid ${color}` : '2px solid transparent',
        fontFamily: "'Poppins',sans-serif",
        fontWeight: 600,
        fontSize: 13,
        letterSpacing: '0.03em',
        whiteSpace: 'nowrap',
        opacity: dim && !active ? 0.7 : 1,
        transition: 'background .15s, color .15s',
      }}
    >
      <NavIcon href={item.href} glyph={item.icon} active={active} fallback={color} fs={fs} />
      {open && t(item.label)}
    </Link>
  )

  const allItems = [...platformVisible, ...navVisible, ...adminVisible]
  const current = allItems
    .filter(i => path === i.href || path.startsWith(i.href + '/'))
    .sort((a, b) => b.href.length - a.href.length)[0]

  return (
    <div
      className="byk-side-wrap"
      style={{
        width: pinned ? W : RAIL,
        flexShrink: 0,
        transition: 'width .18s ease',
        position: 'relative',
        zIndex: (!pinned && hover) || menu ? 60 : 40,
      }}
    >
      {/* Phone top bar */}
      <header className="byk-topbar">
        <button
          type="button"
          onClick={() => setMenu(true)}
          aria-label="Open menu"
          aria-expanded={menu}
          aria-controls="byk-side"
          style={{
            width: 48,
            height: 48,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'transparent',
            border: 'none',
            color: 'var(--byk-text)',
            cursor: 'pointer',
          }}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        <Link
          href="/home"
          aria-label="ByKONSOL home"
          style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}
        >
          <BykMark size={28} />
        </Link>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 14,
            letterSpacing: '0.03em',
            color: 'var(--byk-text)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {current?.label ? t(current.label) : 'KONSOL'}
        </div>
        <AppRefresh compact />
        <span className="byk-tb-opt">
          <LanguageSwitch compact />
        </span>
        <span className="byk-tb-opt">
          <ThemeToggle />
        </span>
      </header>
      <div className={`byk-scrim${menu ? ' is-open' : ''}`} onClick={() => setMenu(false)} aria-hidden="true" />
      <aside
        id="byk-side"
        className={`byk-side${menu ? ' is-open' : ''}`}
        aria-label="Main menu"
        onMouseEnter={() => {
          if (!pinned) setHover(true)
        }}
        onMouseLeave={() => setHover(false)}
        style={{
          position: 'sticky',
          top: 0,
          height: '100vh',
          width: open ? W : RAIL,
          background: 'var(--byk-surface)',
          borderRight: '1px solid var(--byk-border)',
          display: 'flex',
          flexDirection: 'column',
          overflowX: 'hidden',
          overflowY: 'hidden',
          transition: 'width .18s ease',
          boxShadow: !pinned && hover ? '8px 0 24px rgba(0,0,0,0.25)' : 'none',
        }}
      >
        {/* Brand + pin */}
        <div
          style={{
            padding: open ? '20px 12px 20px 16px' : '20px 0',
            borderBottom: '1px solid var(--byk-border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            justifyContent: open ? 'flex-start' : 'center',
          }}
        >
          <BykMark size={open ? 36 : 30} />
          {open && (
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontFamily: 'Orbitron,sans-serif',
                  fontWeight: 900,
                  fontSize: 16,
                  color: 'var(--byk-text)',
                  letterSpacing: '0.08em',
                }}
                translate="no"
              >
                KONSOL
              </div>
              <div
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 10,
                  color: 'var(--byk-dim)',
                  letterSpacing: '0.02em',
                  marginTop: 1,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {t('Logistics orchestration')}
              </div>
              <CacheSize />
            </div>
          )}
          {mobile && (
            <button
              type="button"
              onClick={() => setMenu(false)}
              aria-label="Close menu"
              style={{
                marginLeft: 'auto',
                width: 44,
                height: 44,
                background: 'transparent',
                border: 'none',
                color: 'var(--byk-sub)',
                fontSize: 22,
                cursor: 'pointer',
              }}
            >
              ×
            </button>
          )}
          {open && !mobile && (
            <button
              type="button"
              className="byk-side-pin"
              onClick={togglePin}
              title={pinned ? 'Unpin — collapse to icons, open on hover' : 'Pin the sidebar open'}
              aria-pressed={pinned}
              style={{
                alignSelf: 'flex-start',
                background: pinned ? 'rgba(56,189,248,0.1)' : 'transparent',
                border: `1px solid ${pinned ? '#38BDF8' : 'var(--byk-muted)'}`,
                color: pinned ? '#38BDF8' : 'var(--byk-sub)',
                borderRadius: 4,
                cursor: 'pointer',
                fontFamily: "'Poppins',sans-serif",
                fontSize: 13,
                lineHeight: 1,
                padding: '3px 5px',
                flexShrink: 0,
              }}
            >
              {pinned ? '◧' : '◨'}
            </button>
          )}
        </div>

        {/* Gradient accent bar */}
        <div style={{ height: 2, background: 'linear-gradient(90deg,#38BDF8,#6366F1,#A855F7)', flexShrink: 0 }} />

        {/* Module badges */}
        {open && (
          <div
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid var(--byk-border)',
              display: 'flex',
              gap: 6,
              flexWrap: 'wrap',
            }}
          >
            {modules.map(m => (
              <span
                key={m.code}
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 12,
                  color: m.color,
                  border: `1px solid ${m.color}33`,
                  borderRadius: 4,
                  padding: '2px 6px',
                  background: `${m.color}10`,
                }}
              >
                {m.code}
              </span>
            ))}
          </div>
        )}

        {/* Nav: loose top items, then groups that open and close */}
        <nav style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '8px 0' }}>
          {navTree ? (
            <NavTree
              tree={navTree}
              path={path}
              open={open}
              link={link as unknown as LinkFn}
              PlusBox={PlusBox}
              t={t}
              isActive={isActive}
              openGroups={openGroups}
              toggleGroup={toggleGroup}
            />
          ) : (
            <>
              {topVisible.map(item =>
                link(item, isActive(path, item.href), '#38BDF8', 'rgba(56,189,248,0.08)', '9px 16px', 14),
              )}
              {groupsVisible.map(g => {
                const hasActive = g.items.some(i => isActive(path, i.href))
                const isOpen = !open || hasActive || (openGroups[g.key] ?? false)
                const rgba =
                  g.color === '#A855F7'
                    ? 'rgba(168,85,247,0.08)'
                    : g.color === '#6366F1'
                      ? 'rgba(99,102,241,0.08)'
                      : 'rgba(56,189,248,0.08)'
                return (
                  <div key={g.key} style={{ marginTop: open ? 4 : 0 }}>
                    {open ? (
                      <button
                        type="button"
                        onClick={() => !hasActive && toggleGroup(g.key, isOpen)}
                        aria-expanded={isOpen}
                        title={hasActive ? 'The page you are on is in this group' : isOpen ? 'Collapse' : 'Expand'}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 16px',
                          background: 'transparent',
                          border: 'none',
                          cursor: hasActive ? 'default' : 'pointer',
                          color: hasActive ? g.color : 'var(--byk-sub)',
                          textAlign: 'left',
                          fontFamily: "'Poppins',sans-serif",
                          fontWeight: 700,
                          fontSize: 12,
                          letterSpacing: '0.03em',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <PlusBox open={isOpen} color={hasActive ? g.color : 'var(--byk-dim2)'} size={14} />
                        <span style={{ flex: 1 }}>{t(g.label)}</span>
                        {!isOpen && (
                          <span style={{ fontWeight: 500, fontSize: 11, color: 'var(--byk-dim2)' }}>
                            {g.items.length}
                          </span>
                        )}
                      </button>
                    ) : (
                      <div style={{ height: 1, background: 'var(--byk-border)', margin: '8px 12px' }} />
                    )}
                    {isOpen && (
                      <div style={{ position: 'relative' }}>
                        {open && (
                          <div
                            aria-hidden="true"
                            style={{
                              position: 'absolute',
                              left: 22,
                              top: 2,
                              bottom: 6,
                              width: 1,
                              background: 'var(--byk-border)',
                            }}
                          />
                        )}
                        {g.items.map(item =>
                          link(item, isActive(path, item.href), g.color, rgba, '7px 16px', 12, false, true),
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </>
          )}
        </nav>

        {/* Footer: who is signed in */}
        <div
          style={{
            flexShrink: 0,
            background: 'var(--byk-surface)',
            padding: open ? '12px 16px' : '12px 0',
            borderTop: '1px solid var(--byk-border)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: open ? 'stretch' : 'center',
            gap: open ? 0 : 10,
          }}
        >
          {open ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 600,
                    fontSize: 13,
                    color: 'var(--byk-text)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {me.full_name}
                </div>
                <Link
                  href="/profile"
                  title="My profile"
                  style={{
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    border: '1px solid #38BDF8',
                    borderRadius: 6,
                    padding: '2px 7px',
                    color: '#38BDF8',
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 10.5,
                    fontWeight: 600,
                    letterSpacing: '0.03em',
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
                  </svg>
                  {t('MY PROFILE')}
                </Link>
              </div>
              <div
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 12,
                  color: 'var(--byk-dim2)',
                  marginTop: 2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {me.company_name}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 8,
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 11,
                    color: ROLE_COLOR[role],
                    border: `1px solid ${ROLE_COLOR[role]}44`,
                    borderRadius: 3,
                    padding: '2px 6px',
                    letterSpacing: '0.03em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {t(ROLE_LABEL[role])}
                </span>
                <SocialLinks />
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 10 }}>
                <ThemeToggle />
                <LanguageSwitch compact />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: '1px solid var(--byk-border)',
                }}
              >
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <ActAsButton />
                  <UpgradeButton />
                </span>
                <form action="/auth/signout" method="post" style={{ marginLeft: 'auto' }}>
                  <button
                    type="submit"
                    style={{
                      background: 'transparent',
                      border: '1px solid var(--byk-dim2)',
                      borderRadius: 6,
                      padding: '4px 10px',
                      whiteSpace: 'nowrap',
                      color: 'var(--byk-dim2)',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      cursor: 'pointer',
                      letterSpacing: '0.03em',
                    }}
                  >
                    {t('SIGN OUT')}
                  </button>
                </form>
              </div>
            </>
          ) : (
            <>
              <Link href="/profile" title="My profile" style={{ textDecoration: 'none' }}>
                <div
                  title={`${me.full_name} · ${ROLE_LABEL[role]}`}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    border: `1px solid ${ROLE_COLOR[role]}`,
                    color: ROLE_COLOR[role],
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 700,
                    fontSize: 13,
                  }}
                >
                  {me.full_name
                    .split(' ')
                    .map(w => w[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </div>
              </Link>
              <form
                action="/auth/signout"
                method="post"
                style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}
              >
                <ActAsButton compact />
                <UpgradeButton compact />
                <button
                  type="submit"
                  title="Sign out"
                  style={{
                    background: 'transparent',
                    border: '1px solid var(--byk-dim2)',
                    borderRadius: 6,
                    padding: '2px 6px',
                    color: 'var(--byk-dim2)',
                    fontSize: 14,
                    cursor: 'pointer',
                  }}
                >
                  ⏻
                </button>
              </form>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
