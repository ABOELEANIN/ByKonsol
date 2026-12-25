'use client'
// The card used by the registration, forgot password and new password pages. Same look as sign-in.
import type { CSSProperties, ReactNode } from 'react'
import ThemeToggle from '@/shared/ui/ThemeToggle'
import LoginLanguageMenu from '@/components/login/LoginLanguageMenu'
import { BykMark } from '@/shared/ui/BykMark'

const FONT = "'Poppins',sans-serif"
export const LINK: CSSProperties = { color: '#38BDF8', fontWeight: 600, textDecoration: 'none' }
export const fieldStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  color: 'var(--byk-text)',
  padding: '10px 14px',
  fontFamily: FONT,
  fontSize: 14,
}
export const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 13,
  color: 'var(--byk-sub)',
  marginBottom: 6,
}
export const primaryBtn: CSSProperties = {
  width: '100%',
  minHeight: 44,
  background: '#38BDF8',
  color: '#06080D',
  border: 0,
  borderRadius: 6,
  padding: '0 20px',
  fontFamily: FONT,
  fontWeight: 700,
  fontSize: 14,
  cursor: 'pointer',
}
export const plainBtn: CSSProperties = {
  ...primaryBtn,
  background: 'transparent',
  color: 'var(--byk-text)',
  border: '1px solid var(--byk-border)',
  fontWeight: 600,
}

export function Labelled({
  label,
  required,
  hint,
  children,
}: {
  label: string
  required?: boolean
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <label style={{ display: 'block' }}>
      <span style={labelStyle}>
        <span>{label}</span>
        {required && <span style={{ color: '#FB7185', marginInlineStart: 4 }}>*</span>}
      </span>
      {children}
      {hint && <span style={{ display: 'block', fontSize: 12, color: 'var(--byk-dim2)', marginTop: 6 }}>{hint}</span>}
    </label>
  )
}

export function Notice({ tone, children }: { tone: 'bad' | 'good' | 'info'; children: ReactNode }) {
  const c = { bad: '251,113,133', good: '34,197,94', info: '56,189,248' }[tone]
  return (
    <div
      role={tone === 'bad' ? 'alert' : 'status'}
      style={{
        background: `rgba(${c},0.1)`,
        border: `1px solid rgba(${c},0.35)`,
        borderRadius: 6,
        padding: '10px 14px',
        color: tone === 'bad' ? '#FB7185' : 'var(--byk-text)',
        fontSize: 14,
        lineHeight: 1.5,
      }}
    >
      {children}
    </div>
  )
}

export default function AuthShell({
  title,
  sub,
  width = 420,
  children,
}: {
  title: string
  sub?: string
  width?: number
  children: ReactNode
}) {
  return (
    <div
      style={{
        minHeight: '100vh',
        boxSizing: 'border-box',
        padding: '64px 16px 32px',
        background: 'var(--byk-bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: FONT,
      }}
    >
      <ThemeToggle floating />
      <LoginLanguageMenu />
      <div
        style={{
          position: 'fixed',
          top: 0,
          insetInlineStart: 0,
          insetInlineEnd: 0,
          height: 3,
          background: 'linear-gradient(90deg,#38BDF8,#6366F1,#A855F7)',
        }}
      />
      <main
        style={{
          width: '100%',
          maxWidth: width,
          boxSizing: 'border-box',
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 12,
          padding: '32px clamp(20px, 5vw, 36px)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <BykMark size={64} />
          </div>
          <h1 style={{ margin: 0, fontWeight: 700, fontSize: 20, color: 'var(--byk-text)' }}>{title}</h1>
          {sub && <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--byk-sub)' }}>{sub}</p>}
        </div>
        {children}
      </main>
    </div>
  )
}
