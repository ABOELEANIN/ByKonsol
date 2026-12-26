'use client'
import type { ReactNode } from 'react'
import { GoogleLogo, LinkedInLogo } from '@/shared/ui/SocialLogos'
import { PROVIDERS, type Provider } from './loginRules'
import { FONT, inputStyle, wideButton } from './loginStyles'
import type { Login } from './useLogin'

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
        <Social
          m={m}
          provider="google"
          icon={<GoogleLogo />}
          background="#FFFFFF"
          color="#1F1F1F"
          border="1px solid #DADCE0"
        />
        <Social
          m={m}
          provider="linkedin_oidc"
          icon={<LinkedInLogo />}
          background="#0A66C2"
          color="#FFFFFF"
          border="0"
        />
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
            background: '#129AF1',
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
