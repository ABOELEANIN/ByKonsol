'use client'
import type { ReactNode } from 'react'
import { PROVIDERS, type Provider } from './loginRules'
import { FONT, inputStyle, wideButton } from './loginStyles'
import type { Login } from './useLogin'

const GOOGLE = (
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
)
const LINKEDIN = (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <rect width="24" height="24" rx="4" fill="#FFFFFF" />
    <path
      fill="#0A66C2"
      d="M6.9 9.5h2.6V18H6.9zM8.2 5.4a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM11.2 9.5h2.5v1.2c.4-.7 1.2-1.4 2.6-1.4 2.7 0 3.2 1.8 3.2 4.1V18h-2.6v-4.1c0-1 0-2.2-1.4-2.2s-1.6 1.1-1.6 2.2V18h-2.6z"
    />
  </svg>
)

/** Google, LinkedIn, or the page of the organization. */
export function LoginOthers({ m }: { m: Login }) {
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '18px 0 12px' }}>
        <div style={{ flex: 1, height: 1, background: 'var(--byk-border)' }} />
        <span
          style={{
            fontFamily: FONT,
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
        <Social m={m} provider="google" icon={GOOGLE} background="#FFFFFF" color="#1F1F1F" border="1px solid #DADCE0" />
        <Social m={m} provider="linkedin_oidc" icon={LINKEDIN} background="#0A66C2" color="#FFFFFF" border="0" />
        <OrganizationSso m={m} />
      </div>
    </>
  )
}

function Social({
  m,
  provider,
  icon,
  ...look
}: {
  m: Login
  provider: Provider
  icon: ReactNode
  background: string
  color: string
  border: string
}) {
  const { socialBusy, social } = m
  return (
    <button
      type="button"
      onClick={() => social(provider)}
      disabled={!!socialBusy}
      style={{
        ...wideButton,
        ...look,
        cursor: socialBusy ? 'wait' : 'pointer',
        opacity: socialBusy && socialBusy !== provider ? 0.5 : 1,
      }}
    >
      {icon}
      {socialBusy === provider ? `Opening ${PROVIDERS[provider]}…` : `Sign in with ${PROVIDERS[provider]}`}
    </button>
  )
}

function OrganizationSso({ m }: { m: Login }) {
  const { ssoOpen, setSsoOpen, closeSso, ssoEmail, setSsoEmail, ssoBusy, socialBusy, organizationSso } = m
  if (!ssoOpen)
    return (
      <button
        type="button"
        onClick={() => setSsoOpen(true)}
        disabled={!!socialBusy}
        style={{
          ...wideButton,
          background: 'transparent',
          color: 'var(--byk-text)',
          border: '1px solid var(--byk-border)',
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
    )
  return (
    <form
      onSubmit={organizationSso}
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
        htmlFor="login-sso"
        style={{
          fontFamily: FONT,
          fontSize: 12,
          color: 'var(--byk-sub)',
          letterSpacing: '0.03em',
        }}
      >
        WORK EMAIL
      </label>
      <input
        id="login-sso"
        type="email"
        autoFocus
        autoComplete="email"
        value={ssoEmail}
        onChange={e => setSsoEmail(e.target.value)}
        placeholder="you@company.com"
        style={inputStyle}
        required
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          onClick={closeSso}
          style={{
            flex: 1,
            minHeight: 40,
            background: 'transparent',
            color: 'var(--byk-sub)',
            border: '1px solid var(--byk-border)',
            borderRadius: 6,
            fontFamily: FONT,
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
            fontFamily: FONT,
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
  )
}
