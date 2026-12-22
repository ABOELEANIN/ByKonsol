'use client'
// MY PROFILE (20 Dec 2026): own account details, change own password, security links.
// Always the real signed-in person (public.fn_my_profile uses auth.uid()), never the person being acted as.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createClient } from '@/infra/supabase/client'
import { changeMyPassword, myProfile, myProfileSave } from '../data/account'
import { RecoveryEmailPanel } from '@/features/signup'
import { Badge, Btn, C, PageHeader, Panel, errMsg, exo, mono, useToast } from '@/shared/ui/kit'

type P = {
  id: string
  full_name: string | null
  username: string | null
  email: string | null
  phone: string | null
  portal_role: string | null
  company: string | null
  department: string | null
  member_since: string | null
  must_change_password: boolean
  last_sign_in: string | null
  password_changed: string | null
  open_sessions: number
  two_step: boolean
  acting: boolean
}
const ROLE: Record<string, [string, string]> = {
  super_admin: ['SUPER ADMIN', '#A855F7'],
  portal_admin: ['PORTAL ADMIN', '#38BDF8'],
  logistics_director: ['LOGISTICS DIRECTOR', '#14B8A6'],
  logistics_manager: ['LOGISTICS MANAGER', '#22C55E'],
  stakeholder_admin: ['EXTERNAL ADMIN', '#F97316'],
  stakeholder_user: ['INTERNAL USER', '#FBBF24'],
}
const when = (s: string | null) =>
  s
    ? new Date(s).toLocaleString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—'
const inp: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '9px 12px',
  borderRadius: 6,
  border: '1px solid var(--byk-border, #2a2f3a)',
  background: 'var(--byk-input, transparent)',
  color: 'var(--byk-text)',
  fontFamily: "'Poppins',sans-serif",
  fontSize: 14,
  outline: 'none',
}

function strength(p: string) {
  let s = 0
  if (p.length >= 8) s++
  if (p.length >= 12) s++
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++
  if (/[0-9]/.test(p)) s++
  if (/[^A-Za-z0-9]/.test(p)) s++
  return Math.min(4, s)
}
const STRENGTH: [string, string][] = [
  ['Too weak', '#EF4444'],
  ['Weak', '#F97316'],
  ['Fair', '#FBBF24'],
  ['Good', '#22C55E'],
  ['Strong', '#16A34A'],
]

export default function ProfileClient() {
  const supabase: any = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [p, setP] = useState<P | null>(null)
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [cur, setCur] = useState('')
  const [nw, setNw] = useState('')
  const [nw2, setNw2] = useState('')
  const [show, setShow] = useState(false)
  const [others, setOthers] = useState(true)
  const [pwMsg, setPwMsg] = useState<[string, boolean] | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await myProfile(supabase)
    setLoading(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    const d = data as P | null
    setP(d)
    if (d) {
      setName(d.full_name || '')
      setPhone(d.phone || '')
    }
    // load once: flash (toast) is a new function on every redraw, so it must not re-create load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  const dirty = !!p && (name.trim() !== (p.full_name || '') || phone.trim() !== (p.phone || ''))
  async function saveDetails() {
    setBusy(true)
    const { data, error } = await myProfileSave(supabase, { p_full_name: name, p_phone: phone })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    if (!data?.ok) {
      flash(data?.reason || 'Not saved', false)
      return
    }
    flash('Your details are saved')
    load()
  }

  const st = strength(nw)
  const pwProblem = !cur
    ? 'Enter your current password'
    : nw.length < 8 || !/[A-Za-z]/.test(nw) || !/[0-9]/.test(nw)
      ? 'New password needs at least 8 characters, with letters and numbers'
      : nw !== nw2
        ? 'The two new passwords are not the same'
        : nw === cur
          ? 'New password must be different from the current one'
          : ''
  async function changePassword() {
    if (pwProblem) {
      setPwMsg([pwProblem, false])
      return
    }
    setBusy(true)
    setPwMsg(null)
    const { data, error } = await changeMyPassword(supabase, {
      p_current: cur,
      p_new: nw,
      p_sign_out_others: others,
    })
    setBusy(false)
    if (error) {
      setPwMsg([errMsg(error), false])
      return
    }
    if (!data?.ok) {
      setPwMsg([data?.reason || 'Password not changed', false])
      return
    }
    setCur('')
    setNw('')
    setNw2('')
    setPwMsg([others && data.ended ? 'Password changed. Your other devices were signed out' : 'Password changed', true])
    flash('Password changed')
    load()
  }

  const label = (t: string) => (
    <span
      style={{
        display: 'block',
        fontFamily: exo,
        fontSize: 12,
        color: C.sec,
        letterSpacing: '0.03em',
        marginBottom: 6,
      }}
    >
      {t}
    </span>
  )
  const field = (t: string, v: ReactNode) => (
    <div style={{ minWidth: 0 }}>
      {label(t)}
      <div
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontSize: 14,
          color: C.text,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {v || '—'}
      </div>
    </div>
  )
  const title = (t: string) => (
    <div
      style={{
        fontFamily: exo,
        fontWeight: 700,
        fontSize: 15,
        color: C.text,
        letterSpacing: '0.03em',
        marginBottom: 14,
      }}
    >
      {t}
    </div>
  )
  const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }
  const role = p?.portal_role ? ROLE[p.portal_role] || [p.portal_role.toUpperCase(), C.sec] : null
  const initials = (p?.full_name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const ro = !!p?.acting

  return (
    <div style={{ padding: '24px 32px', maxWidth: 980 }}>
      {node}
      <PageHeader kicker="MY ACCOUNT" title="MY PROFILE" sub="YOUR DETAILS, YOUR PASSWORD AND YOUR SIGN-IN SECURITY" />
      {loading && <div style={{ fontFamily: exo, color: C.sec, fontSize: 14 }}>Loading…</div>}
      {!loading && !p && (
        <div style={{ fontFamily: exo, color: C.sec, fontSize: 14 }}>
          Your profile could not be found. Ask your Portal Admin.
        </div>
      )}
      {p && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {p.acting && (
            <div
              style={{
                border: `1px solid ${C.amber}`,
                borderRadius: 6,
                padding: '10px 14px',
                fontFamily: exo,
                fontSize: 13,
                color: C.amber,
              }}
            >
              You are acting as another user. This page shows your own account. Stop acting as another user before
              changing your profile or password.
            </div>
          )}
          {p.must_change_password && (
            <div
              style={{
                border: `1px solid ${C.amber}`,
                borderRadius: 6,
                padding: '10px 14px',
                fontFamily: exo,
                fontSize: 13,
                color: C.amber,
              }}
            >
              Your password was set by an admin. Please choose your own password below.
            </div>
          )}

          <Panel>
            <div style={{ padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    border: `2px solid ${role?.[1] || C.sec}`,
                    color: role?.[1] || C.sec,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 700,
                    fontSize: 18,
                    flexShrink: 0,
                  }}
                >
                  {initials}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 600, fontSize: 18, color: C.text }}>
                    {p.full_name}
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
                    {role && <Badge color={role[1]}>{role[0]}</Badge>}
                    <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>{p.company}</span>
                  </div>
                </div>
              </div>
              {title('MY DETAILS')}
              <div style={grid}>
                <label style={{ display: 'block' }}>
                  {label('FULL NAME')}
                  <input
                    style={inp}
                    value={name}
                    disabled={ro}
                    onChange={e => setName(e.target.value)}
                    maxLength={120}
                  />
                </label>
                <label style={{ display: 'block' }}>
                  {label('PHONE')}
                  <input
                    style={inp}
                    value={phone}
                    disabled={ro}
                    onChange={e => setPhone(e.target.value)}
                    maxLength={40}
                    placeholder="+20 …"
                  />
                </label>
              </div>
              <div style={{ ...grid, marginTop: 16 }}>
                {field('USERNAME', p.username && <span style={{ fontFamily: mono }}>{p.username}</span>)}
                {field('E-MAIL', p.email)}
                {field('ORGANIZATION', p.company)}
                {field('DEPARTMENT', p.department)}
                {field('MEMBER SINCE', when(p.member_since))}
                {field('LAST SIGN-IN', when(p.last_sign_in))}
              </div>
              <div style={{ fontFamily: exo, fontSize: 12, color: C.muted, marginTop: 12 }}>
                Your username, e-mail, role and organization are managed by your admin.
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 10,
                  justifyContent: 'flex-end',
                  paddingTop: 12,
                  marginTop: 12,
                  borderTop: `1px solid ${C.border}`,
                }}
              >
                <Btn
                  small
                  variant="ghost"
                  color={C.muted}
                  disabled={!dirty || busy}
                  onClick={() => {
                    setName(p.full_name || '')
                    setPhone(p.phone || '')
                  }}
                >
                  CANCEL
                </Btn>
                <Btn small color={C.green} disabled={!dirty || busy || ro} onClick={saveDetails}>
                  SAVE DETAILS
                </Btn>
              </div>
            </div>
          </Panel>

          <Panel>
            <div style={{ padding: '16px 18px' }}>
              {title('CHANGE PASSWORD')}
              <div style={{ fontFamily: exo, fontSize: 12, color: C.muted, marginBottom: 14 }}>
                Last changed here: {when(p.password_changed)}
              </div>
              <form
                onSubmit={e => e.preventDefault()}
                style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 420 }}
              >
                <input
                  type="text"
                  name="username"
                  autoComplete="username"
                  value={p.username || p.email || ''}
                  readOnly
                  hidden
                />
                <label style={{ display: 'block' }}>
                  {label('CURRENT PASSWORD')}
                  <input
                    style={inp}
                    type={show ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={cur}
                    disabled={ro}
                    onChange={e => setCur(e.target.value)}
                  />
                </label>
                <div>
                  <label style={{ display: 'block' }}>
                    {label('NEW PASSWORD')}
                    <input
                      style={inp}
                      type={show ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={nw}
                      disabled={ro}
                      onChange={e => setNw(e.target.value)}
                    />
                  </label>
                  {nw && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                      <div style={{ flex: 1, height: 4, borderRadius: 2, background: C.border, overflow: 'hidden' }}>
                        <div style={{ width: `${(st + 1) * 20}%`, height: '100%', background: STRENGTH[st][1] }} />
                      </div>
                      <span style={{ fontFamily: exo, fontSize: 12, color: STRENGTH[st][1] }}>{STRENGTH[st][0]}</span>
                    </div>
                  )}
                </div>
                <label style={{ display: 'block' }}>
                  {label('CONFIRM NEW PASSWORD')}
                  <input
                    style={inp}
                    type={show ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={nw2}
                    disabled={ro}
                    onChange={e => setNw2(e.target.value)}
                  />
                </label>
                <div style={{ fontFamily: exo, fontSize: 12, color: C.muted }}>
                  At least 8 characters, with letters and numbers. Do not use your username.
                </div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: exo,
                    fontSize: 13,
                    color: C.text,
                    cursor: 'pointer',
                  }}
                >
                  <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show passwords
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: exo,
                    fontSize: 13,
                    color: C.text,
                    cursor: 'pointer',
                  }}
                >
                  <input type="checkbox" checked={others} onChange={e => setOthers(e.target.checked)} /> Sign me out on
                  my other devices
                </label>
                {pwMsg && (
                  <div style={{ fontFamily: exo, fontSize: 13, color: pwMsg[1] ? C.green : C.red }}>{pwMsg[0]}</div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Btn small color={C.green} disabled={busy || ro || !cur || !nw || !nw2} onClick={changePassword}>
                    CHANGE PASSWORD
                  </Btn>
                </div>
              </form>
            </div>
          </Panel>

          <RecoveryEmailPanel disabled={ro} />

          <Panel>
            <div style={{ padding: '16px 18px' }}>
              {title('SIGN-IN SECURITY')}
              <div style={grid}>
                {field(
                  'TWO-STEP SIGN-IN',
                  <Badge color={p.two_step ? C.green : C.muted}>{p.two_step ? 'ON' : 'OFF'}</Badge>,
                )}
                {field('OPEN SESSIONS', <span style={{ fontFamily: mono }}>{p.open_sessions}</span>)}
              </div>
              <div style={{ paddingTop: 12, marginTop: 12, borderTop: `1px solid ${C.border}` }}>
                <a href="/security" style={{ color: C.blue, fontFamily: exo, fontSize: 13 }}>
                  SET UP TWO-STEP SIGN-IN
                </a>
              </div>
            </div>
          </Panel>
        </div>
      )}
    </div>
  )
}
