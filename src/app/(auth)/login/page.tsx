'use client'
import Link from 'next/link'
import { BykMark } from '@/shared/ui/BykMark'
import { DemoSignIn } from '@/components/login/DemoSignIn'
import { loginBackground, useLoginContent } from '@/components/login/loginContent'
import { LoginForm, SignedIn } from '@/components/login/LoginForm'
import LoginLanguageMenu from '@/components/login/LoginLanguageMenu'
import { LoginOthers } from '@/components/login/LoginOthers'
import { FONT } from '@/components/login/loginStyles'
import { useLogin } from '@/components/login/useLogin'
import ThemeToggle from '@/shared/ui/ThemeToggle'

export default function LoginPage() {
  const { c, ready } = useLoginContent()
  const m = useLogin()
  return (
    <div
      style={{
        minHeight: '100vh',
        background: loginBackground(c),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: FONT,
      }}
    >
      <ThemeToggle floating />
      <LoginLanguageMenu />
      {/* Top gradient bar */}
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

      <div
        className="byk-sign-card"
        style={{
          width: '100%',
          maxWidth: 400,
          opacity: ready ? 1 : 0,
          transition: 'opacity .15s',
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 12,
          padding: '40px 36px',
          boxShadow: '0 0 60px rgba(56,189,248,0.06)',
        }}
      >
        {/* Brand */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
            {c.logo ? (
              <img src={c.logo} alt="" style={{ maxWidth: 160, maxHeight: 64, objectFit: 'contain' }} />
            ) : (
              <BykMark size={64} />
            )}
          </div>
          <div
            style={{
              fontFamily: FONT,
              fontWeight: 900,
              fontSize: 22,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
            }}
          >
            {c.brand}
          </div>
          <div
            style={{
              fontFamily: FONT,
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
              marginTop: 4,
            }}
          >
            {c.tagline}
          </div>
          {c.note && (
            <div
              style={{
                fontFamily: FONT,
                fontSize: 13,
                color: 'var(--byk-sub)',
                marginTop: 12,
                whiteSpace: 'pre-line',
              }}
            >
              {c.note}
            </div>
          )}
        </div>

        <SignedIn m={m} />
        <LoginForm m={m} c={c} />
        <LoginOthers m={m} />
        <DemoSignIn />

        <div
          style={{
            marginTop: 20,
            paddingTop: 18,
            borderTop: '1px solid var(--byk-border)',
            textAlign: 'center',
            fontSize: 14,
            color: 'var(--byk-sub)',
          }}
        >
          <span>New to MyLogistics?</span>{' '}
          <Link href="/signup" style={{ color: '#38BDF8', fontWeight: 600, textDecoration: 'none' }}>
            Register your organization
          </Link>
        </div>

        <div
          style={{
            marginTop: 24,
            textAlign: 'center',
            fontFamily: FONT,
            fontSize: 12,
            color: 'var(--byk-muted)',
            letterSpacing: '0.03em',
          }}
        >
          {c.footer}
        </div>
      </div>
    </div>
  )
}
