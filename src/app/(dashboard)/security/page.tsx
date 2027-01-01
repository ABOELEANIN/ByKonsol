'use client'
// Two-step sign-in settings (2026-12-17): turn an authenticator app (TOTP) on or off for your own account.
// Since 2026-12-21 it is required for the roles in MFA_ROLES: they cannot turn it off.
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { unread } from '@/shared/lib/answers'
import { codeRefusal, currentFactor, TRY_AGAIN } from '@/shared/lib/signInCode'
import { MFA_ROLES } from '@/features/access'
import { myRole } from '@/infra/session/auth'

const F = "'Poppins',sans-serif"
const ACCENT = '#129AF1'
const btn = (primary: boolean): CSSProperties => ({
  background: primary ? ACCENT : 'transparent',
  color: primary ? 'var(--byk-bg)' : 'var(--byk-sub)',
  border: primary ? 'none' : '1px solid var(--byk-muted)',
  borderRadius: 6,
  padding: '9px 18px',
  fontFamily: F,
  fontWeight: 700,
  fontSize: 12,
  letterSpacing: '0.03em',
  cursor: 'pointer',
})
const txt: CSSProperties = { fontSize: 13, color: 'var(--byk-sub)', lineHeight: 1.6 }

const SecurityUnknown = ({ why, again }: { why: string; again: () => void }) =>
  why ? <NoAnswer why={why} again={again} /> : <div style={txt}>…</div>

type Enroll = { id: string; qr: string; secret: string }
type EnrollProps = {
  enroll: Enroll
  code: string
  setCode: (code: string) => void
  busy: boolean
  confirm: (e: React.FormEvent) => void
  cancel: () => void
}
const EnrollForm = ({ enroll, code, setCode, busy, confirm, cancel }: EnrollProps) => (
  <form onSubmit={confirm} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    <div style={txt}>Scan this QR code with your authenticator app, then enter the 6-digit code it shows.</div>
    <div style={{ background: '#fff', borderRadius: 8, padding: 10, alignSelf: 'flex-start' }}>
      <img src={enroll.qr} alt="QR" width={180} height={180} />
    </div>
    <div style={txt}>
      <span>Can't scan? Type this key into the app:</span>{' '}
      <code style={{ color: 'var(--byk-text)', wordBreak: 'break-all' }}>{enroll.secret}</code>
    </div>
    <input
      value={code}
      onChange={e => setCode(e.target.value.replace(/[^0-9 ]/g, ''))}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={7}
      required
      style={{
        width: 180,
        background: 'var(--byk-bg)',
        border: '1px solid var(--byk-border)',
        borderRadius: 6,
        color: 'var(--byk-text)',
        padding: '10px 14px',
        fontFamily: F,
        fontSize: 18,
        letterSpacing: '0.3em',
        textAlign: 'center',
      }}
    />
    <div style={{ display: 'flex', gap: 10 }}>
      <button type="submit" disabled={busy} style={btn(true)}>
        VERIFY
      </button>
      <button type="button" disabled={busy} style={btn(false)} onClick={cancel}>
        CANCEL
      </button>
    </div>
  </form>
)

// The entry in the authenticator app keeps the name and address it was scanned with: only a new QR code changes them
const SetUpAgain = ({ busy, start }: { busy: boolean; start: () => void }) => (
  <>
    <div style={txt}>
      New phone, or an old name in your authenticator app? Set it up again with a new QR code. Your present codes work
      until the new one is confirmed.
    </div>
    <div>
      <button type="button" disabled={busy} style={btn(true)} onClick={start}>
        SET UP AGAIN
      </button>
    </div>
  </>
)

type OffProps = {
  required: boolean
  confirmOff: boolean
  setConfirmOff: (sure: boolean) => void
  busy: boolean
  off: () => void
}
function TurnOff({ required, confirmOff, setConfirmOff, busy, off }: OffProps) {
  return (
    <>
      {required ? (
        <div style={txt}>Your role requires two-step sign-in, so it cannot be turned off.</div>
      ) : !confirmOff ? (
        <div>
          <button type="button" style={btn(false)} onClick={() => setConfirmOff(true)}>
            TURN OFF
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={txt}>Turn off two-step sign-in? Your account will be protected by your password only.</div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" disabled={busy} style={{ ...btn(true), background: '#F87171' }} onClick={off}>
              YES, TURN OFF
            </button>
            <button type="button" style={btn(false)} onClick={() => setConfirmOff(false)}>
              CANCEL
            </button>
          </div>
        </div>
      )}
    </>
  )
}

/** Takes away every confirmed entry but the new one; false when one of them still works */
async function removeOlder(supabase: ReturnType<typeof createClient>, newId: string) {
  const { data, error } = await supabase.auth.mfa.listFactors()
  if (error) return false
  let gone = true
  for (const f of data.totp) {
    if (f.id === newId || f.status !== 'verified') continue
    const { error: kept } = await supabase.auth.mfa.unenroll({ factorId: f.id })
    if (kept) gone = false
  }
  return gone
}

/** What the page says once the new code was accepted; `again`: there was an entry before */
async function afterCode(supabase: ReturnType<typeof createClient>, newId: string, again: boolean) {
  if (!again) return { msg: 'Two-step sign-in is now on. You will be asked for a code at each sign-in.', err: '' }
  return (await removeOlder(supabase, newId))
    ? { msg: 'The new codes are on. You can delete the old entry from your authenticator app.', err: '' }
    : { msg: '', err: 'The new codes work, but the old ones could not be switched off. Set it up again.' }
}

const Card = ({ children }: { children: React.ReactNode }) => (
  <div
    style={{
      marginTop: 22,
      background: 'var(--byk-surface)',
      border: '1px solid var(--byk-border)',
      borderRadius: 12,
      padding: 22,
    }}
  >
    {children}
  </div>
)

export default function SecurityPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const [loaded, setLoaded] = useState(false)
  const [factor, setFactor] = useState<string | null>(null)
  const [enroll, setEnroll] = useState<Enroll | null>(null)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmOff, setConfirmOff] = useState(false)
  const [required, setRequired] = useState(false)
  /** Why it is not known whether two-step sign-in is on */
  const [why, setWhy] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.auth.mfa.listFactors()
    setWhy(unread({ error }))
    setLoaded(!error)
    if (error) return
    const v = currentFactor(data?.totp || [])
    setFactor(v ? v.id : null)
  }, [supabase.auth.mfa])
  useEffect(() => {
    load()
    myRole(supabase).then(({ data }) => setRequired(MFA_ROLES.includes(String(data || ''))))
  }, [load, supabase])

  async function start() {
    setBusy(true)
    setErr('')
    setMsg('')
    const { data: all } = await supabase.auth.mfa.listFactors()
    for (const f of all?.all || []) if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id })
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'MyLogistics ' + new Date().toISOString().slice(0, 16),
    })
    setBusy(false)
    if (error || !data) {
      setErr(TRY_AGAIN)
      return
    }
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
  }
  async function confirm(e: React.FormEvent) {
    e.preventDefault()
    if (!enroll) return
    setBusy(true)
    setErr('')
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.replace(/\s/g, '') })
    if (error) {
      setBusy(false)
      const refused = codeRefusal(error)
      setErr(refused.why)
      if (!refused.again) setCode('')
      return
    }
    const said = await afterCode(supabase, enroll.id, !!factor)
    setBusy(false)
    setEnroll(null)
    setCode('')
    setMsg(said.msg)
    setErr(said.err)
    try {
      sessionStorage.removeItem('byk_mfa_later')
    } catch {}
    load()
    // The sign-in now counts as confirmed: show the admin menus without a new sign-in
    router.refresh()
  }
  async function cancel() {
    if (enroll) await supabase.auth.mfa.unenroll({ factorId: enroll.id })
    setEnroll(null)
    setCode('')
    setErr('')
  }
  async function off() {
    if (!factor) return
    setBusy(true)
    setErr('')
    setMsg('')
    const { error } = await supabase.auth.mfa.unenroll({ factorId: factor })
    setBusy(false)
    setConfirmOff(false)
    if (error) {
      setErr(TRY_AGAIN)
      return
    }
    setMsg('Two-step sign-in is now off.')
    load()
  }

  return (
    <div style={{ padding: '28px 32px', fontFamily: F, maxWidth: 640 }}>
      <div style={{ fontWeight: 900, fontSize: 20, color: 'var(--byk-text)', letterSpacing: '0.03em' }}>
        TWO-STEP SIGN-IN
      </div>
      <div style={{ ...txt, marginTop: 8 }}>
        Each sign-in will ask for a 6-digit code from an authenticator app on your phone (Google Authenticator,
        Microsoft Authenticator, Authy or 1Password).
      </div>
      {required && !factor && loaded && (
        <div style={{ marginTop: 14, fontSize: 13, color: '#FBBF24', fontWeight: 600 }}>
          Two-step sign-in is required for your role. Set it up to continue.
        </div>
      )}
      <Card>
        {!loaded ? (
          <SecurityUnknown why={why} again={load} />
        ) : enroll ? (
          <EnrollForm {...{ enroll, code, setCode, busy, confirm, cancel }} />
        ) : factor ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 14, color: '#34D399', fontWeight: 600 }}>
              Two-step sign-in is on for your account.
            </div>
            <SetUpAgain busy={busy} start={start} />
            <TurnOff {...{ required, confirmOff, setConfirmOff, busy, off }} />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 14, color: '#FBBF24', fontWeight: 600 }}>
              Two-step sign-in is off for your account.
            </div>
            <div>
              <button type="button" disabled={busy} style={btn(true)} onClick={start}>
                TURN ON
              </button>
            </div>
          </div>
        )}
        {msg && <div style={{ marginTop: 14, fontSize: 13, color: '#34D399' }}>{msg}</div>}
        {err && <div style={{ marginTop: 14, fontSize: 12, color: '#F87171' }}>{err}</div>}
      </Card>
    </div>
  )
}
