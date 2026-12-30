'use client'
import type { CSSProperties } from 'react'

import { useT } from '@/infra/i18n/client'
import type { Work } from '@/infra/session/work'
import { useSideMenu } from '../hooks/useSideMenu'
import { ModuleBadge } from './SidebarParts'
import { Brand } from './side/Brand'
import { MenuTree } from './side/MenuTree'
import { PhoneBar } from './side/PhoneBar'
import { SignedIn } from './side/SignedIn'
import { modules, type Role } from './sidebarNav'

interface SidebarMe {
  full_name: string
  username: string | null
  organization_name: string
  portal_role: Role | null
  isPlatformAdmin: boolean
  canBuildProcesses: boolean
  work?: Work
  provider?: string[]
}

const WIDE = 293
const RAIL = 56

const Badges = () => (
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
      <ModuleBadge key={m.code} code={m.code} color={m.color} />
    ))}
  </div>
)

const asideStyle = (open: boolean, floats: boolean): CSSProperties => ({
  position: 'sticky',
  top: 0,
  height: '100vh',
  width: open ? WIDE : RAIL,
  background: 'var(--byk-surface)',
  borderInlineEnd: '1px solid var(--byk-border)',
  display: 'flex',
  flexDirection: 'column',
  overflowX: 'hidden',
  overflowY: 'hidden',
  transition: 'width .18s ease',
  boxShadow: floats ? 'calc(8px * var(--byk-flip, 1)) 0 24px rgba(0,0,0,0.25)' : 'none',
})

export default function Sidebar({ me }: { me: SidebarMe }) {
  const t = useT()
  const role: Role = me.portal_role || 'stakeholder_user'
  const m = useSideMenu(role, me.canBuildProcesses, me.work, me.provider)
  const { pinned, hover, setHover, menu, mobile, open } = m
  const floats = !pinned && hover
  const shown = menu ? ' is-open' : ''

  return (
    <div
      className="byk-side-wrap"
      style={{
        width: pinned ? WIDE : RAIL,
        flexShrink: 0,
        transition: 'width .18s ease',
        position: 'relative',
        zIndex: floats || menu ? 60 : 40,
      }}
    >
      <PhoneBar title={m.page ? t(m.page.label) : 'MyLogistics'} open={menu} onOpen={m.openMenu} opener={m.opener} />
      <div className={`byk-scrim${shown}`} onClick={m.closeMenu} aria-hidden="true" />
      <aside
        id="byk-side"
        className={`byk-side${shown}`}
        aria-label="Main menu"
        inert={mobile && !menu} // out of sight on a phone: the keyboard and a screen reader pass it by
        onMouseEnter={() => {
          if (!pinned) setHover(true)
        }}
        onMouseLeave={() => setHover(false)}
        style={asideStyle(open, floats)}
      >
        <Brand m={m} />
        <div style={{ height: 2, background: 'linear-gradient(90deg,#129AF1,#4754E8,#8844F5)', flexShrink: 0 }} />
        {open && <Badges />}
        <MenuTree m={m} />
        <SignedIn me={me} role={role} open={open} />
      </aside>
    </div>
  )
}
