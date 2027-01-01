'use client'
import { useState } from 'react'
import Link from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { useLocale } from '@/infra/i18n/client'
import AuthShell, { fieldStyle, Labelled, LINK, Notice, plainBtn, primaryBtn } from './AuthShell'
import { isEmail, isPortalAddress } from '../lib/rules'
import { post } from '../lib/post'

type Provider = 'google' | 'linkedin_oidc'

export default function SignupClient() {
  const locale = useLocale()
  const [email, setEmail] = useState('')
  const [fax, setFax] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(false)
  const [mailOff, setMailOff] = useState(false)

  async function social(provider: Provider) {
    setBusy(true)
    setErr('')
    const { error } = await createClient().auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    })
    if (error) {
      setErr(/not enabled/i.test(error.message) ? 'That sign-in option is not switched on yet.' : error.message)
      setBusy(false)
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    const v = email.trim()
    if (!isEmail(v) || isPortalAddress(v)) {
      setErr('Enter your work email, for example you@company.com')
      return
    }
    setBusy(true)
    const r = await post('/api/account/signup', { email: v, company_fax: fax, language: locale })
    setBusy(false)
    if (r.ok) setSent(true)
    else if (r.code === 'mail_off') setMailOff(true)
    else setErr(r.error || 'Something went wrong. Please try again')
  }

  if (sent)
    return (
      <AuthShell title="Check your email">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Notice tone="good">
            <div>We sent a link to this address. Open it to choose your password and register your organization.</div>
            <div translate="no" dir="ltr" style={{ fontWeight: 600, marginTop: 6 }}>
              {email.trim()}
            </div>
          </Notice>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--byk-sub)' }}>
            The link works once, for one hour. If you do not see it, look in your spam folder.
          </p>
          <button type="button" style={plainBtn} onClick={() => setSent(false)}>
            Use another email
          </button>
        </div>
      </AuthShell>
    )

  return (
    <AuthShell
      title="Register your organization"
      sub="Create your organization and look around right away. ByKONSOL then gives you your role."
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button type="button" disabled={busy} style={plainBtn} onClick={() => social('google')}>
          Continue with Google
        </button>
        <button type="button" disabled={busy} style={plainBtn} onClick={() => social('linkedin_oidc')}>
          Continue with LinkedIn
        </button>
      </div>
      <form onSubmit={submit} style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Labelled label="Or use your work email">
          <input
            type="email"
            autoComplete="email"
            dir="ltr"
            style={fieldStyle}
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="you@company.com"
            required
          />
        </Labelled>
        <div aria-hidden style={{ position: 'absolute', insetInlineStart: -9999, height: 0, overflow: 'hidden' }}>
          <input
            tabIndex={-1}
            autoComplete="off"
            name="company_fax"
            value={fax}
            onChange={e => setFax(e.target.value)}
          />
        </div>
        {err && <Notice tone="bad">{err}</Notice>}
        {mailOff && (
          <Notice tone="info">
            Registration by email is not switched on yet. Please continue with Google or LinkedIn.
          </Notice>
        )}
        <button type="submit" disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>
          Send me the link
        </button>
      </form>
      <p style={{ margin: '22px 0 0', textAlign: 'center', fontSize: 14, color: 'var(--byk-sub)' }}>
        <span>Already have an account?</span>{' '}
        <Link href="/login" style={LINK}>
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}
