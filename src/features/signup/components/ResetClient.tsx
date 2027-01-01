'use client'
// Opened from the link in a registration or forgot-password e-mail. The link is used only when the person
// presses the button, so a mail scanner that opens it does not spend it.
import { useEffect, useState } from 'react'
import Link from '@/shared/lib/nav'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { createClient } from '@/infra/supabase/client'
import { PasswordBox } from '@/shared/ui/PasswordBox'
import { passwordChanged } from '../data/signup'
import AuthShell, { fieldStyle, Labelled, LINK, Notice, primaryBtn } from './AuthShell'
import { newPasswordProblem } from '../lib/rules'
import { currentFactor } from '@/shared/lib/signInCode'
import { LEAKED_PASSWORD, leakedPassword, passwordRefusal } from '@/shared/lib/password'

type Stage = 'loading' | 'form' | 'code' | 'dead'

const DeadLink = () => (
  <AuthShell title="This link no longer works">
    <Notice tone="info">The link was already used or is older than one hour. Ask for a new one.</Notice>
    <p style={{ margin: '22px 0 0', textAlign: 'center', fontSize: 14 }}>
      <Link href="/forgot" style={LINK}>
        Send me a new link
      </Link>
    </p>
  </AuthShell>
)

type Send = (e: React.FormEvent) => void
type CodeProps = { code: string; setCode: (v: string) => void; err: string; busy: boolean; verifyCode: Send }
const CodeForm = ({ code, setCode, err, busy, verifyCode }: CodeProps) => (
  <AuthShell title="Two-step sign-in" sub="Enter the 6-digit code from your authenticator app.">
    <form onSubmit={verifyCode} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Labelled label="Code">
        <input
          style={{ ...fieldStyle, textAlign: 'center', fontSize: 20, letterSpacing: '0.3em' }}
          dir="ltr"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          autoFocus
          value={code}
          onChange={e => setCode(e.target.value.replace(/[^0-9 ]/g, ''))}
          required
        />
      </Labelled>
      {err && <Notice tone="bad">{err}</Notice>}
      <button type="submit" disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>
        Continue
      </button>
    </form>
  </AuthShell>
)

type PasswordProps = {
  pw: string
  setPw: (v: string) => void
  pw2: string
  setPw2: (v: string) => void
  err: string
  busy: boolean
  submit: Send
}
function PasswordForm({ pw, setPw, pw2, setPw2, err, busy, submit }: PasswordProps) {
  return (
    <AuthShell title="Choose your password" sub="Use at least 8 characters, with letters and numbers.">
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Labelled label="New password">
          <PasswordBox
            autoComplete="new-password"
            style={fieldStyle}
            aria-label="New password"
            value={pw}
            onChange={e => setPw(e.target.value)}
            required
          />
        </Labelled>
        <Labelled label="Confirm new password">
          <PasswordBox
            autoComplete="new-password"
            style={fieldStyle}
            aria-label="Confirm new password"
            value={pw2}
            onChange={e => setPw2(e.target.value)}
            required
          />
        </Labelled>
        {err && <Notice tone="bad">{err}</Notice>}
        <button type="submit" disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>
          Save and continue
        </button>
      </form>
    </AuthShell>
  )
}

export default function ResetClient() {
  const [supabase] = useState(() => createClient())
  const [token, setToken] = useState('')
  const [stage, setStage] = useState<Stage>('loading')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('token_hash') || ''
    // Keep the token out of the address bar, the history and the referrer
    if (t) window.history.replaceState(null, '', '/reset')
    setToken(t)
    setStage(t ? 'form' : 'dead')
  }, [])

  async function save() {
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) {
      setErr(passwordRefusal(error.message))
      return
    }
    // eslint-disable-next-line local/answer-read -- the password is changed; at worst the app asks for a new one again
    await passwordChanged(supabase)
    await supabase.auth.signOut({ scope: 'others' })
    window.location.href = '/home'
  }

  /** The link in the e-mail works once; false: the person was told why it did not */
  async function spendLink() {
    const { error } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: token })
    if (!error) {
      setToken('')
      return true
    }
    // no connection is not a used link: the person can press the button again
    if (isAuthRetryableFetchError(error)) setErr('Something went wrong. Please try again')
    else setStage('dead')
    return false
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    const problem = newPasswordProblem(pw, pw2)
    if (problem) {
      setErr(problem)
      return
    }
    setBusy(true)
    try {
      // before the link is spent
      if (await leakedPassword(pw)) {
        setErr(LEAKED_PASSWORD)
        return
      }
      if (token && !(await spendLink())) return
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        setStage('code')
        return
      }
      await save()
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const { data, error: unread } = await supabase.auth.mfa.listFactors()
      const factor = currentFactor(data?.totp ?? [])
      const { error } = factor
        ? await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.replace(/\s/g, '') })
        : { error: unread ?? new Error('no factor') }
      if (isAuthRetryableFetchError(error)) return setErr('Something went wrong. Please try again')
      if (error) {
        setCode('')
        setErr('That code did not work. Try again with the newest code.')
        return
      }
      setStage('form')
      await save()
    } finally {
      setBusy(false)
    }
  }

  if (stage === 'loading') return <AuthShell title="Choose your password">{null}</AuthShell>

  if (stage === 'dead') return <DeadLink />

  if (stage === 'code') return <CodeForm {...{ code, setCode, err, busy, verifyCode }} />

  return <PasswordForm {...{ pw, setPw, pw2, setPw2, err, busy, submit }} />
}
