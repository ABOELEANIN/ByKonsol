'use client'
import Link from '@/shared/lib/nav'
import { PasswordBox } from '@/shared/ui/PasswordBox'
import type { LoginContent } from './loginContent'
import { FONT, inputStyle, labelStyle } from './loginStyles'
import type { Login } from './useLogin'

/** Already signed in: go on, or use another account. */
export function SignedIn({ m }: { m: Login }) {
  const { current, switching, goOn, useAnotherAccount } = m
  if (!current) return null
  return (
    <div
      style={{
        marginBottom: 22,
        padding: '14px 16px',
        border: '1px solid var(--byk-border)',
        borderRadius: 8,
        background: 'var(--byk-bg)',
      }}
    >
      <div style={{ fontSize: 14, color: 'var(--byk-sub)', marginBottom: 10 }}>
        You're signed in as <strong style={{ color: 'var(--byk-text)' }}>{current.name}</strong>
        {current.login !== current.name && <span style={{ color: 'var(--byk-dim)' }}> ({current.login})</span>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={goOn}
          style={{
            flex: 1,
            minHeight: 44,
            background: '#129AF1',
            color: 'var(--byk-bg)',
            border: 0,
            borderRadius: 6,
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: 13,
            letterSpacing: '0.03em',
            cursor: 'pointer',
          }}
        >
          CONTINUE
        </button>
        <button
          type="button"
          onClick={useAnotherAccount}
          disabled={switching}
          style={{
            flex: 1,
            minHeight: 44,
            background: 'transparent',
            color: 'var(--byk-sub)',
            border: '1px solid var(--byk-border)',
            borderRadius: 6,
            fontFamily: FONT,
            fontWeight: 600,
            fontSize: 14,
            cursor: 'pointer',
          }}
        >
          {switching ? 'Signing out…' : 'Use another account'}
        </button>
      </div>
      <div style={{ fontSize: 13, color: 'var(--byk-dim)', marginTop: 10 }}>
        Or sign in below as someone else. That replaces this session.
      </div>
    </div>
  )
}

/** Username and password. */
export function LoginForm({ m, c }: { m: Login; c: LoginContent }) {
  const { email, setEmail, password, setPassword, error, loading, signIn } = m
  return (
    <form onSubmit={signIn} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <label htmlFor="login-name" style={labelStyle}>
          {c.userLabel}
        </label>
        <input
          id="login-name"
          type="text"
          autoComplete="username"
          value={email}
          onChange={e => setEmail(e.target.value)}
          required
          style={inputStyle}
          placeholder={c.userPlaceholder}
        />
      </div>
      <div>
        <label htmlFor="login-password" style={labelStyle}>
          {c.passLabel}
        </label>
        <PasswordBox
          id="login-password"
          autoComplete="current-password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          required
          style={inputStyle}
          placeholder="••••••••"
        />
        <div style={{ textAlign: 'end', marginTop: 8 }}>
          <Link href="/forgot" style={{ color: '#129AF1', fontSize: 13, textDecoration: 'none' }}>
            Forgot password?
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            background: 'rgba(251,113,133,0.1)',
            border: '1px solid rgba(251,113,133,0.3)',
            borderRadius: 6,
            padding: '8px 12px',
            color: '#FB7185',
            fontSize: 14,
          }}
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        style={{
          background: loading ? 'var(--byk-muted)' : '#129AF1',
          color: loading ? 'var(--byk-sub)' : 'var(--byk-bg)',
          border: 'none',
          borderRadius: 6,
          padding: '11px 24px',
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: 13,
          letterSpacing: '0.03em',
          cursor: loading ? 'not-allowed' : 'pointer',
          marginTop: 4,
        }}
      >
        {loading ? 'AUTHENTICATING...' : c.signIn}
      </button>
    </form>
  )
}
