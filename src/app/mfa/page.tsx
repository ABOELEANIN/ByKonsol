'use client'
// Two-step sign-in check (2026-12-17): shown after the password / Google / LinkedIn sign-in when the
// account has an authenticator app turned on. The dashboard layout sends aal1 sessions here.
import { useEffect, useState, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { endActing } from '@/infra/session/auth'
import { openStart } from '@/infra/session/openStart'
import { createClient } from '@/infra/supabase/client'
import { codeRefusal, TRY_AGAIN } from '@/shared/lib/signInCode'
import { NoAnswer } from '@/shared/ui/NoAnswer'

const F = "'Poppins',sans-serif"
const ACCENT = '#38BDF8'
const label: CSSProperties = {
  display: 'block',
  fontSize: 12,
  color: 'var(--byk-sub)',
  letterSpacing: '0.03em',
  marginBottom: 6,
}

type CodeProps = {
  code: string
  setCode: (code: string) => void
  err: string
  ready: boolean
  verify: (e: React.FormEvent) => void
}
function CodeForm({ code, setCode, err, ready, verify }: CodeProps) {
  return (
    <form onSubmit={verify} style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <label style={label} htmlFor="mfa-code">
          CODE
        </label>
        <input
          id="mfa-code"
          value={code}
          onChange={e => setCode(e.target.value.replace(/[^0-9 ]/g, ''))}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          autoFocus
          required
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: 'var(--byk-bg)',
            border: '1px solid var(--byk-border)',
            borderRadius: 6,
            color: 'var(--byk-text)',
            padding: '10px 14px',
            fontFamily: F,
            fontSize: 20,
            letterSpacing: '0.3em',
            textAlign: 'center',
          }}
        />
      </div>
      {err && <div style={{ color: '#F87171', fontSize: 12 }}>{err}</div>}
      <button
        type="submit"
        disabled={!ready}
        style={{
          background: ACCENT,
          color: 'var(--byk-bg)',
          border: 'none',
          borderRadius: 6,
          padding: '11px 24px',
          fontFamily: F,
          fontWeight: 700,
          fontSize: 13,
          letterSpacing: '0.03em',
          cursor: 'pointer',
        }}
      >
        VERIFY
      </button>
    </form>
  )
}

const SignOut = () => (
  <form action="/auth/signout" method="post" style={{ marginTop: 14, textAlign: 'center' }}>
    <button
      style={{
        background: 'transparent',
        border: '1px solid var(--byk-muted)',
        color: 'var(--byk-sub)',
        borderRadius: 6,
        padding: '6px 14px',
        fontFamily: F,
        cursor: 'pointer',
      }}
    >
      SIGN OUT
    </button>
  </form>
)

export default function MfaPage() {
  const router = useRouter()
  const [supabase] = useState(() => createClient())
  const [factorId, setFactorId] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const [round, setRound] = useState(0)

  useEffect(() => {
    supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (data && (data.nextLevel !== 'aal2' || data.currentLevel === 'aal2')) {
        window.location.href = '/start'
        return
      }
      supabase.auth.mfa.listFactors().then(({ data: f, error }) => {
        // the start page would send the person back here, again and again
        if (error) return setWhy(TRY_AGAIN)
        setWhy('')
        const v = f.totp.find(x => x.status === 'verified')
        if (v) setFactorId(v.id)
        else window.location.href = '/start'
      })
    })
  }, [supabase, round])

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (!factorId) return
    setBusy(true)
    setErr('')
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') })
    setBusy(false)
    if (error) {
      const refused = codeRefusal(error)
      setErr(refused.why)
      if (!refused.again) setCode('')
      return
    }
    await endActing(supabase, null)
    await openStart(supabase, router)
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--byk-bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: F,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 400,
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 12,
          padding: '36px 32px',
        }}
      >
        <div
          style={{
            fontWeight: 900,
            fontSize: 18,
            color: 'var(--byk-text)',
            letterSpacing: '0.03em',
            textAlign: 'center',
          }}
        >
          TWO-STEP SIGN-IN
        </div>
        <div style={{ fontSize: 13, color: 'var(--byk-sub)', marginTop: 10, textAlign: 'center' }}>
          Enter the 6-digit code from your authenticator app.
        </div>
        <NoAnswer why={why} again={() => setRound(n => n + 1)} />
        <CodeForm {...{ code, setCode, err, verify }} ready={!busy && !!factorId} />
        <SignOut />
      </div>
    </div>
  )
}
