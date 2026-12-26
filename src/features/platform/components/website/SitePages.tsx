'use client'
// Website editor: one tab per public page the Portal Super Admin can change.
import { ReactNode, useEffect, useState } from 'react'

export default function SitePages({ landing, login }: { landing: ReactNode; login: ReactNode }) {
  const [tab, setTab] = useState<'home' | 'login'>('home')
  useEffect(() => {
    if (window.location.hash === '#login') setTab('login')
  }, [])
  const go = (t: 'home' | 'login') => {
    setTab(t)
    try {
      window.history.replaceState(null, '', t === 'login' ? '#login' : window.location.pathname)
    } catch {}
  }
  const btn = (t: 'home' | 'login', label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === t}
      onClick={() => go(t)}
      style={{
        fontFamily: "'Poppins',sans-serif",
        fontSize: 13,
        fontWeight: 600,
        minHeight: 36,
        padding: '0 14px',
        borderRadius: 8,
        cursor: 'pointer',
        border: `1px solid ${tab === t ? '#129AF1' : 'var(--byk-muted)'}`,
        background: tab === t ? '#129AF1' : 'transparent',
        color: tab === t ? '#04111A' : 'var(--byk-text)',
      }}
    >
      {label}
    </button>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <div
        role="tablist"
        aria-label="Website pages"
        style={{
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          padding: '10px 16px',
          borderBottom: '1px solid var(--byk-border)',
          background: 'var(--byk-bg)',
        }}
      >
        <span
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            color: 'var(--byk-sub)',
            letterSpacing: '0.03em',
            marginInlineEnd: 4,
          }}
        >
          PAGE
        </span>
        {btn('home', 'Home page')}
        {btn('login', 'Sign-in page')}
      </div>
      {tab === 'home' ? landing : login}
    </div>
  )
}
