'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useLocale } from '@/infra/i18n/client'
import AuthShell, { fieldStyle, Labelled, LINK, Notice, primaryBtn } from './AuthShell'
import { post } from '../lib/post'

export default function ForgotClient() {
  const locale = useLocale()
  const [login, setLogin] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<'' | 'sent' | 'off'>('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    const r = await post('/api/account/forgot', { login: login.trim(), language: locale })
    setBusy(false)
    if (r.ok) setDone('sent')
    else if (r.code === 'mail_off') setDone('off')
    else setErr(r.error || 'Something went wrong. Please try again')
  }

  return (
    <AuthShell
      title="Forgot password"
      sub={done ? undefined : 'Enter your username or email. We will email you a link to choose a new password.'}
    >
      {done ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {done === 'sent' ? (
            <Notice tone="good">
              If we can reach this account by email, a link is on its way. It works once, for one hour.
            </Notice>
          ) : (
            <Notice tone="info">Password reset by email is not switched on yet.</Notice>
          )}
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--byk-sub)' }}>
            If you sign in with a username and never added a recovery email, ask your Logistics Manager or ByKonsol to
            set a new password for you.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Labelled label="Username or email">
            <input
              autoComplete="username"
              style={fieldStyle}
              value={login}
              onChange={e => setLogin(e.target.value)}
              placeholder="Karim.Ahmed or you@company.com"
              required
            />
          </Labelled>
          {err && <Notice tone="bad">{err}</Notice>}
          <button type="submit" disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>
            Send me the link
          </button>
        </form>
      )}
      <p style={{ margin: '22px 0 0', textAlign: 'center', fontSize: 14 }}>
        <Link href="/login" style={LINK}>
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  )
}
