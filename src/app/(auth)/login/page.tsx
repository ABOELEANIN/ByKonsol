'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { loginToEmail } from '@/infra/session/login'
import ThemeToggle from '@/shared/ui/ThemeToggle'
import LoginLanguageMenu from '@/components/login/LoginLanguageMenu'
import { useLoginContent, loginBackground } from '@/components/login/loginContent'
import { BykMark } from '@/components/login/BykMark'
import { fullNameById, MAP_FULL, startPageOr } from '@/infra/session/auth'

/** Opens the chosen start page. The browser allows full screen only shortly after a click, so ask for it now;
 *  with two-step sign-in the code comes first. */
async function openStart(router: ReturnType<typeof useRouter>, codeFirst: boolean) {
  const start = await startPageOr(createClient(), '/home')
  if (start === MAP_FULL && !codeFirst) await document.documentElement.requestFullscreen?.().catch(() => {})
  router.push(start)
  router.refresh()
}

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const lc = useLoginContent()

  // Already signed in? Offer to continue, or to sign out and use another account.
  const [current, setCurrent] = useState<{ name: string; login: string } | null>(null)
  const [switching, setSwitching] = useState(false)
  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(async ({ data }) => {
      const u = data.user
      if (!u) return
      const mail = u.email || ''
      const login = mail.endsWith('@portal.bykonsol.com') ? mail.split('@')[0] : mail
      let name = login
      try {
        const { data: row } = await fullNameById(supabase, u.id)
        if (row?.full_name) name = row.full_name
      } catch {}
      setCurrent({ name, login })
    })
  }, [])
  // Back from LinkedIn with a problem? Show it.
  useEffect(() => {
    try {
      sessionStorage.removeItem('byk_role_tab')
    } catch {}
  }, [])
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get('error')
    if (m) {
      setError(m)
      window.history.replaceState(null, '', '/login')
    }
  }, [])
  const [ssoOpen, setSsoOpen] = useState(false)
  const [ssoEmail, setSsoEmail] = useState('')
  const [ssoBusy, setSsoBusy] = useState(false)
  async function companySso(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const domain = ssoEmail.trim().toLowerCase().split('@')[1]
    if (!domain || !domain.includes('.')) {
      setError('Enter your work email, for example you@company.com')
      return
    }
    setSsoBusy(true)
    const { data, error } = await createClient().auth.signInWithSSO({
      domain,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    if (error || !data?.url) {
      setSsoBusy(false)
      setError(
        /no sso provider|not found|identity provider/i.test(error?.message || '') || !error
          ? `Organization sign-in is not set up for ${domain}. Use your username and password, or ask the Portal Super Admin to connect your organization.`
          : /disabled|not enabled/i.test(error.message)
            ? 'Organization sign-in is not switched on yet.'
            : error.message,
      )
      return
    }
    window.location.href = data.url
  }
  const [socialBusy, setSocialBusy] = useState<'' | 'google' | 'linkedin_oidc'>('')
  async function social(provider: 'google' | 'linkedin_oidc') {
    setSocialBusy(provider)
    setError('')
    const { error } = await createClient().auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    })
    const name = provider === 'google' ? 'Google' : 'LinkedIn'
    if (error) {
      setError(/not enabled/i.test(error.message) ? `${name} sign-in is not switched on yet.` : error.message)
      setSocialBusy('')
    }
  }

  async function useAnotherAccount() {
    setSwitching(true)
    try {
      await createClient().auth.signOut()
    } catch {}
    setCurrent(null)
    setSwitching(false)
    setEmail('')
    setPassword('')
    router.refresh()
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { data, error } = await supabase.auth.signInWithPassword({ email: loginToEmail(email), password })
    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }
    await openStart(router, !!data.user?.factors?.some(f => f.status === 'verified'))
  }

  const inp: React.CSSProperties = {
    width: '100%',
    background: 'var(--byk-bg)',
    border: '1px solid var(--byk-border)',
    borderRadius: 6,
    color: 'var(--byk-text)',
    padding: '10px 14px',
    fontFamily: "'Poppins',sans-serif",
    fontSize: 14,
    outline: 'none',
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: loginBackground(lc.c),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: "'Poppins',sans-serif",
      }}
    >
      <ThemeToggle floating />
      <LoginLanguageMenu />
      {/* Top gradient bar */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          background: 'linear-gradient(90deg,#38BDF8,#6366F1,#A855F7)',
        }}
      />

      <div
        style={{
          width: '100%',
          maxWidth: 400,
          opacity: lc.ready ? 1 : 0,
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
            {lc.c.logo ? (
              <img src={lc.c.logo} alt="" style={{ maxWidth: 160, maxHeight: 64, objectFit: 'contain' }} />
            ) : (
              <BykMark />
            )}
          </div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 900,
              fontSize: 22,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
            }}
          >
            {lc.c.brand}
          </div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
              marginTop: 4,
            }}
          >
            {lc.c.tagline}
          </div>
          {lc.c.note && (
            <div
              style={{
                fontFamily: "'Poppins',sans-serif",
                fontSize: 13,
                color: 'var(--byk-sub)',
                marginTop: 12,
                whiteSpace: 'pre-line',
              }}
            >
              {lc.c.note}
            </div>
          )}
        </div>

        {current && (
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
                onClick={() => openStart(router, false)}
                style={{
                  flex: 1,
                  minHeight: 44,
                  background: '#38BDF8',
                  color: 'var(--byk-bg)',
                  border: 0,
                  borderRadius: 6,
                  fontFamily: "'Poppins',sans-serif",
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
                  fontFamily: "'Poppins',sans-serif",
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
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label
              style={{
                display: 'block',
                fontFamily: "'Poppins',sans-serif",
                fontSize: 12,
                color: 'var(--byk-sub)',
                letterSpacing: '0.03em',
                marginBottom: 6,
              }}
            >
              {lc.c.userLabel}
            </label>
            <input
              type="text"
              autoComplete="username"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              style={inp}
              placeholder={lc.c.userPlaceholder}
            />
          </div>
          <div>
            <label
              style={{
                display: 'block',
                fontFamily: "'Poppins',sans-serif",
                fontSize: 12,
                color: 'var(--byk-sub)',
                letterSpacing: '0.03em',
                marginBottom: 6,
              }}
            >
              {lc.c.passLabel}
            </label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              style={inp}
              placeholder="••••••••"
            />
            <div style={{ textAlign: 'end', marginTop: 8 }}>
              <Link href="/forgot" style={{ color: '#38BDF8', fontSize: 13, textDecoration: 'none' }}>
                Forgot password?
              </Link>
            </div>
          </div>

          {error && (
            <div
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
              background: loading ? 'var(--byk-muted)' : '#38BDF8',
              color: loading ? 'var(--byk-sub)' : 'var(--byk-bg)',
              border: 'none',
              borderRadius: 6,
              padding: '11px 24px',
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              letterSpacing: '0.03em',
              cursor: loading ? 'not-allowed' : 'pointer',
              marginTop: 4,
            }}
          >
            {loading ? 'AUTHENTICATING...' : lc.c.signIn}
          </button>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '18px 0 12px' }}>
          <div style={{ flex: 1, height: 1, background: 'var(--byk-border)' }} />
          <span
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            OR
          </span>
          <div style={{ flex: 1, height: 1, background: 'var(--byk-border)' }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            onClick={() => social('google')}
            disabled={!!socialBusy}
            style={{
              width: '100%',
              minHeight: 44,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              background: '#FFFFFF',
              color: '#1F1F1F',
              border: '1px solid #DADCE0',
              borderRadius: 6,
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 600,
              fontSize: 14,
              cursor: socialBusy ? 'wait' : 'pointer',
              opacity: socialBusy && socialBusy !== 'google' ? 0.5 : 1,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"
              />
              <path
                fill="#FBBC05"
                d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"
              />
            </svg>
            {socialBusy === 'google' ? 'Opening Google…' : 'Sign in with Google'}
          </button>
          <button
            type="button"
            onClick={() => social('linkedin_oidc')}
            disabled={!!socialBusy}
            style={{
              width: '100%',
              minHeight: 44,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              background: '#0A66C2',
              color: '#FFFFFF',
              border: 0,
              borderRadius: 6,
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 600,
              fontSize: 14,
              cursor: socialBusy ? 'wait' : 'pointer',
              opacity: socialBusy && socialBusy !== 'linkedin_oidc' ? 0.5 : 1,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <rect width="24" height="24" rx="4" fill="#FFFFFF" />
              <path
                fill="#0A66C2"
                d="M6.9 9.5h2.6V18H6.9zM8.2 5.4a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM11.2 9.5h2.5v1.2c.4-.7 1.2-1.4 2.6-1.4 2.7 0 3.2 1.8 3.2 4.1V18h-2.6v-4.1c0-1 0-2.2-1.4-2.2s-1.6 1.1-1.6 2.2V18h-2.6z"
              />
            </svg>
            {socialBusy === 'linkedin_oidc' ? 'Opening LinkedIn…' : 'Sign in with LinkedIn'}
          </button>
          {!ssoOpen ? (
            <button
              type="button"
              onClick={() => setSsoOpen(true)}
              disabled={!!socialBusy}
              style={{
                width: '100%',
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                background: 'transparent',
                color: 'var(--byk-text)',
                border: '1px solid var(--byk-border)',
                borderRadius: 6,
                fontFamily: "'Poppins',sans-serif",
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <rect x="3" y="7" width="18" height="13" rx="2" />
                <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" />
              </svg>
              Sign in with organization SSO
            </button>
          ) : (
            <form
              onSubmit={companySso}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                border: '1px solid var(--byk-border)',
                borderRadius: 6,
                padding: 10,
              }}
            >
              <label
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 12,
                  color: 'var(--byk-sub)',
                  letterSpacing: '0.03em',
                }}
              >
                WORK EMAIL
              </label>
              <input
                type="email"
                autoFocus
                autoComplete="email"
                value={ssoEmail}
                onChange={e => setSsoEmail(e.target.value)}
                placeholder="you@company.com"
                style={inp}
                required
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    setSsoOpen(false)
                    setError('')
                  }}
                  style={{
                    flex: 1,
                    minHeight: 40,
                    background: 'transparent',
                    color: 'var(--byk-sub)',
                    border: '1px solid var(--byk-border)',
                    borderRadius: 6,
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 14,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={ssoBusy}
                  style={{
                    flex: 2,
                    minHeight: 40,
                    background: '#38BDF8',
                    color: 'var(--byk-bg)',
                    border: 0,
                    borderRadius: 6,
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 700,
                    fontSize: 13,
                    letterSpacing: '0.03em',
                    cursor: ssoBusy ? 'wait' : 'pointer',
                  }}
                >
                  {ssoBusy ? 'OPENING…' : 'CONTINUE'}
                </button>
              </div>
              <div style={{ fontSize: 13, color: 'var(--byk-dim)' }}>
                You will sign in on your organization's page (Microsoft, Okta, Google Workspace…).
              </div>
            </form>
          )}
        </div>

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
          <span>New to ByKonsol?</span>{' '}
          <Link href="/signup" style={{ color: '#38BDF8', fontWeight: 600, textDecoration: 'none' }}>
            Register your organization
          </Link>
        </div>

        <div
          style={{
            marginTop: 24,
            textAlign: 'center',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            color: 'var(--byk-muted)',
            letterSpacing: '0.03em',
          }}
        >
          {lc.c.footer}
        </div>
      </div>
    </div>
  )
}
