'use client'
import NextLink from '@/shared/lib/nav'
import { C, mono } from '@/shared/ui/kit'

const TABS = [
  { key: 'learning', href: '/platform/learning', label: 'LEARNING ENGINE' },
  { key: 'legal', href: '/platform/learning/legal', label: 'LEGAL & REGULATORY INTELLIGENCE' },
]

export function AiManagerTabs({ active }: { active: 'learning' | 'legal' }) {
  return (
    <nav
      aria-label="AI Logistics Manager sections"
      style={{ display: 'flex', gap: 4, marginBottom: 20, borderBottom: `1px solid ${C.border}` }}
    >
      {TABS.map(t => (
        <NextLink
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? 'page' : undefined}
          style={{
            padding: '8px 14px',
            fontFamily: mono,
            fontSize: 12,
            letterSpacing: '0.03em',
            textDecoration: 'none',
            color: t.key === active ? C.purple : C.faint,
            borderBottom: `2px solid ${t.key === active ? C.purple : 'transparent'}`,
            marginBottom: -1,
          }}
        >
          {t.label}
        </NextLink>
      ))}
    </nav>
  )
}
