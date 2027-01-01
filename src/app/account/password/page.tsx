'use client'
import { useState } from 'react'
import { useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { PasswordBox } from '@/shared/ui/PasswordBox'
import ThemeToggle from '@/shared/ui/ThemeToggle'
import { passwordChanged } from '@/infra/session/auth'
import { LEAKED_PASSWORD, leakedPassword, passwordRefusal } from '@/shared/lib/password'
import { whyNot } from '@/shared/lib/answers'

const inp: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  color: 'var(--byk-text)',
  padding: '10px 14px',
  fontFamily: "'Poppins',sans-serif",
  fontSize: 14,
  outline: 'none',
}
const lab: React.CSSProperties = {
  display: 'block',
  fontFamily: "'Poppins',sans-serif",
  fontSize: 12,
  color: 'var(--byk-sub)',
  letterSpacing: '0.03em',
  marginBottom: 6,
}

const NewPassword = ({ name, value, set }: { name: string; value: string; set: (v: string) => void }) => (
  <div>
    <label style={lab}>{name}</label>
    <PasswordBox
      autoComplete="new-password"
      aria-label={name}
      value={value}
      onChange={e => set(e.target.value)}
      style={inp}
      required
    />
  </div>
)

export default function ChangePasswordPage() {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const router = useRouter()

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    if (pw.length < 8) {
      setErr('Use at least 8 characters.')
      return
    }
    if (pw !== pw2) {
      setErr('The two passwords do not match.')
      return
    }
    setBusy(true)
    if (await leakedPassword(pw)) {
      setErr(LEAKED_PASSWORD)
      setBusy(false)
      return
    }
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) {
      setErr(passwordRefusal(error.message))
      setBusy(false)
      return
    }
    const refused = whyNot(await passwordChanged(supabase))
    if (refused) {
      setErr(refused)
      setBusy(false)
      return
    }
    router.push('/start')
    router.refresh()
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--byk-bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <ThemeToggle floating />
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
      <form
        onSubmit={submit}
        style={{
          width: '100%',
          maxWidth: 400,
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 12,
          padding: '36px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div>
          <div style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 700, fontSize: 18, color: 'var(--byk-text)' }}>
            SET YOUR PASSWORD
          </div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim2)',
              letterSpacing: '0.03em',
              marginTop: 6,
            }}
          >
            YOUR ACCOUNT WAS CREATED WITH A TEMPORARY PASSWORD. CHOOSE YOUR OWN TO CONTINUE.
          </div>
        </div>
        <NewPassword name="NEW PASSWORD" value={pw} set={setPw} />
        <NewPassword name="CONFIRM PASSWORD" value={pw2} set={setPw2} />
        {err && <div style={{ color: '#FB7185', fontSize: 14, fontFamily: "'Poppins',sans-serif" }}>{err}</div>}
        <button
          type="submit"
          disabled={busy}
          style={{
            background: '#129AF1',
            color: 'var(--byk-bg)',
            border: 'none',
            borderRadius: 6,
            padding: '11px',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            cursor: 'pointer',
            opacity: busy ? 0.6 : 1,
          }}
        >
          {busy ? 'SAVING…' : 'SAVE AND CONTINUE'}
        </button>
      </form>
    </div>
  )
}
