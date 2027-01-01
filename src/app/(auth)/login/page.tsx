'use client'
import Link from '@/shared/lib/nav'
import { DemoSignIn } from '@/components/login/DemoSignIn'
import { loginBackground, useLoginContent } from '@/components/login/loginContent'
import { LoginBrand } from '@/components/login/LoginBrand'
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
          background: 'linear-gradient(90deg,#129AF1,#4754E8,#8844F5)',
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
          boxShadow: '0 0 60px rgba(18,154,241,0.06)',
        }}
      >
        <LoginBrand c={c} />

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
          <Link href="/signup" style={{ color: '#129AF1', fontWeight: 600, textDecoration: 'none' }}>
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
