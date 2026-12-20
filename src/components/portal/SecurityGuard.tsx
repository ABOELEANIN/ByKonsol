'use client'
// Security guard (2026-12-17), mounted once in the dashboard layout.
// Two-step sign-in reminder for Super Admin, Portal Admin, Logistics Director and Logistics Manager
// who have not turned it on yet (links to /security). Hidden for this browser tab after LATER.
import { useEffect, useState, type CSSProperties } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const F = "'Poppins',sans-serif"
const ACCENT = '#38BDF8'
const MFA_ROLES = ['super_admin', 'portal_admin', 'logistics_director', 'logistics_manager']
const btn = (primary: boolean): CSSProperties => ({
  background: primary ? ACCENT : 'transparent',
  color: primary ? 'var(--byk-bg)' : 'var(--byk-sub)',
  border: primary ? 'none' : '1px solid var(--byk-muted)',
  borderRadius: 6,
  padding: '8px 16px',
  fontFamily: F,
  fontWeight: 700,
  fontSize: 12,
  letterSpacing: '0.03em',
  cursor: 'pointer',
})

export default function SecurityGuard({ role }: { role?: string | null; k?: string }) {
  const [supabase] = useState(() => createClient())
  const pathname = usePathname()
  const [nudge, setNudge] = useState(false)

  // two-step sign-in reminder
  useEffect(() => {
    if (!role || !MFA_ROLES.includes(role) || pathname === '/security') {
      setNudge(false)
      return
    }
    try {
      if (sessionStorage.getItem('byk_mfa_later') === '1') return
    } catch {}
    supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (error) return
      setNudge(!(data?.totp || []).some((f: any) => f.status === 'verified'))
    })
  }, [supabase, role, pathname])

  return (
    <>
      {nudge && (
        <div
          className="byk-mfa-nudge"
          style={{
            position: 'fixed',
            bottom: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: 'var(--byk-surface)',
            border: '1px solid ' + ACCENT,
            borderRadius: 10,
            padding: '10px 14px',
            boxShadow: '0 6px 24px rgba(0,0,0,.35)',
            fontFamily: F,
            maxWidth: '92vw',
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--byk-text)' }}>
            Protect your account: turn on two-step sign-in.
          </span>
          <a href="/security" style={{ ...btn(true), textDecoration: 'none' }}>
            SET UP NOW
          </a>
          <button
            type="button"
            style={btn(false)}
            onClick={() => {
              try {
                sessionStorage.setItem('byk_mfa_later', '1')
              } catch {}
              setNudge(false)
            }}
          >
            LATER
          </button>
        </div>
      )}
    </>
  )
}
