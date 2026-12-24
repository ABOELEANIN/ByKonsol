'use client'

import { AppIcon } from '@/shared/ui/PageIcon'
import { GoogleLogo, LinkedInLogo } from '@/shared/ui/SocialLogos'
import { MODULE_ICONS } from '@/shared/ui/iconMap'
import { useState, useEffect, useId } from 'react'
import { createClient } from '@/infra/supabase/client'

/** Lets someone who signs in with a username add Google or LinkedIn as another way in. */
export function SocialLinks() {
  const [have, setHave] = useState<Set<string> | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    createClient()
      .auth.getUserIdentities()
      .then(({ data }) => setHave(new Set((data?.identities || []).map(i => i.provider))))
      .catch(() => setHave(null))
    const q = new URLSearchParams(window.location.search)
    if (q.get('linked')) setMsg(`${q.get('linked') === 'google' ? 'Google' : 'LinkedIn'} linked`)
    if (q.get('link_error')) setMsg(q.get('link_error')!)
  }, [])
  const link = async (provider: 'google' | 'linkedin_oidc') => {
    const { error } = await createClient().auth.linkIdentity({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback?link=1&provider=${provider}` },
    })
    if (error)
      setMsg(
        /manual linking/i.test(error.message)
          ? 'Linking is not switched on yet'
          : /not enabled/i.test(error.message)
            ? 'That sign-in is not switched on yet'
            : error.message,
      )
  }
  if (!have) return null
  const logo = (p: string) => (
    <span className="byk-foot-icon">{p === 'google' ? <GoogleLogo /> : <LinkedInLogo />}</span>
  )
  const chip = (p: 'google' | 'linkedin_oidc', label: string, color: string) =>
    have.has(p) ? (
      <span
        key={p}
        title={`You can sign in with ${label}`}
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontSize: 11,
          color,
          letterSpacing: '0.03em',
          whiteSpace: 'nowrap',
        }}
      >
        {logo(p)}
        <span className="byk-foot-text">{label.slice(0, 1)} </span>✓
      </span>
    ) : (
      <button
        key={p}
        type="button"
        onClick={() => link(p)}
        title={msg || `Add ${label} as a way to sign in`}
        style={{
          background: 'transparent',
          border: `1px solid ${color}`,
          color,
          borderRadius: 3,
          padding: '1px 5px',
          fontFamily: "'Poppins',sans-serif",
          fontSize: 11,
          letterSpacing: '0.03em',
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        +{logo(p)}
        <span className="byk-foot-text">{label.toUpperCase()}</span>
      </button>
    )
  return (
    <span style={{ display: 'flex', gap: 4, alignItems: 'center' }} title={msg}>
      {chip('google', 'Google', '#4285F4')}
      {chip('linkedin_oidc', 'LinkedIn', '#0A66C2')}
    </span>
  )
}

export const BykMark = ({ size = 32 }: { size?: number }) => {
  const gradId = 'bykG' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
      </defs>
      <rect className="byk-mark-bg" width="80" height="80" rx="10" fill="#06080D" />
      <text x="20" y="63" fontFamily="Orbitron,sans-serif" fontWeight="900" fontSize="76" fill={`url(#${gradId})`}>
        K
      </text>
      <text
        x="3"
        y="73"
        fontFamily="Orbitron,sans-serif"
        fontWeight="900"
        fontSize="15"
        fill="#FFFFFF"
        letterSpacing="2"
        className="notranslate"
      >
        By
      </text>
    </svg>
  )
}

/** FOU, FIN, LOU or LIN with its picture. */
export function ModuleBadge({ code, color }: { code: string; color: string }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontFamily: "'Poppins',sans-serif",
        fontSize: 12,
        color: color,
        border: `1px solid ${color}33`,
        borderRadius: 4,
        padding: '2px 6px',
        background: `${color}10`,
      }}
    >
      <AppIcon name={MODULE_ICONS[code]} size={18} />
      {code}
    </span>
  )
}
