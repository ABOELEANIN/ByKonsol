'use client'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'

/** Open/closed state remembered per browser under `key` (pass null to not remember). */
export function useCollapsed(key: string | null, initial = true) {
  const [collapsed, setCollapsed] = useState(initial)
  // every card starts collapsed on each visit
  useEffect(() => {}, [key])
  const set = (v: boolean) => {
    setCollapsed(v)
    if (key)
      try {
        localStorage.setItem('byk-c:' + key, v ? '1' : '0')
      } catch {}
  }
  return [collapsed, set] as const
}

/** The open/closed mark used everywhere: + in a box when closed, − in a box when open. */
export function PlusBox({ open, color = 'currentColor', size = 14 }: { open: boolean; color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true" style={{ flexShrink: 0, display: 'block' }}>
      <rect x="0.75" y="0.75" width="12.5" height="12.5" rx="2.5" fill="none" stroke={color} strokeWidth="1.3" />
      <path d={open ? 'M4 7h6' : 'M4 7h6M7 4v6'} stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function Chevron({
  collapsed,
  onClick,
  color = 'var(--byk-sub)',
  size = 14,
}: {
  collapsed: boolean
  onClick?: () => void
  color?: string
  size?: number
}) {
  return (
    <button
      type="button"
      onClick={e => {
        e.stopPropagation()
        onClick?.()
      }}
      title={collapsed ? 'Expand' : 'Collapse'}
      aria-expanded={!collapsed}
      style={{
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
        padding: 0,
        lineHeight: 0,
        flexShrink: 0,
        display: 'inline-flex',
      }}
    >
      <PlusBox open={!collapsed} color={color} size={Math.max(size, 13)} />
    </button>
  )
}

/** A card whose header toggles the body. Use from server pages too. */
export function CollapseCard({
  id,
  header,
  children,
  style,
  headerStyle,
  defaultCollapsed = true,
}: {
  id: string
  header: ReactNode
  children: ReactNode
  style?: CSSProperties
  headerStyle?: CSSProperties
  defaultCollapsed?: boolean
}) {
  const path = usePathname() || ''
  const [collapsed, setCollapsed] = useCollapsed(id.startsWith('/') ? id : path + '#' + id, defaultCollapsed)
  return (
    <div
      style={{
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 10,
        overflow: 'hidden',
        ...style,
      }}
    >
      <div
        role="presentation"
        onClick={() => setCollapsed(!collapsed)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          cursor: 'pointer',
          userSelect: 'none',
          ...headerStyle,
          ...(collapsed ? { borderBottom: 'none', marginBottom: 0 } : {}),
        }}
      >
        <Chevron collapsed={collapsed} onClick={() => setCollapsed(!collapsed)} />
        <div style={{ flex: 1, minWidth: 0 }}>{header}</div>
      </div>
      {!collapsed && children}
    </div>
  )
}
