'use client'
import { useEffect, useState } from 'react'

type Theme = 'dark' | 'light'

function readTheme(): Theme {
  if (typeof document === 'undefined') return 'dark'
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

export default function ThemeToggle({ floating = false }: { floating?: boolean }) {
  const [theme, setTheme] = useState<Theme>('dark')
  useEffect(() => setTheme(readTheme()), [])

  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('byk-theme', next)
    } catch {}
    setTheme(next)
  }

  const isDark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={toggle}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-muted)',
        borderRadius: 999,
        padding: '3px 9px',
        cursor: 'pointer',
        color: 'var(--byk-sub)',
        fontFamily: "'Poppins',sans-serif",
        fontSize: 12,
        letterSpacing: '0.03em',
        ...(floating ? { position: 'fixed', top: 14, right: 14, zIndex: 50 } : {}),
      }}
    >
      <span style={{ fontSize: 13, lineHeight: 1 }}>{isDark ? '☀' : '☾'}</span>
      {isDark ? 'LIGHT' : 'DARK'}
    </button>
  )
}
