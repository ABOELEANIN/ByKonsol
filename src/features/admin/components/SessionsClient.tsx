'use client'
// Sessions (2026-12-15): open sessions per user (phone / computer browser), forced sign-outs, and the Super Admin settings.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { sessionAdminEnd, sessionAdminList } from '../data/admin'
import { Badge, Btn, C, Empty, Input, PageHeader, Panel, Td, Th, errMsg, exo, mono, useToast } from '@/shared/ui/kit'

type Sess = {
  session_id: string
  device: 'mobile' | 'browser'
  user_agent: string | null
  ip: string | null
  started_at: string
  last_seen: string
}
type U = {
  user_id: string
  full_name: string | null
  username: string | null
  email: string | null
  portal_role: string | null
  company: string | null
  mobile: number
  browser: number
  signins: number
  last_seen: string | null
  kicks_7d: number
  sessions: Sess[]
}
type Ev = {
  user_id: string
  full_name: string | null
  device: string
  reason: string
  signal: string | null
  started_at: string
  ended_at: string
}
type Lim = {
  enabled: boolean
  max_mobile: number
  max_browser: number
  idle_minutes: number
  bot_check: boolean
  bot_exempt_super: boolean
}

const ROLE: Record<string, string> = {
  super_admin: 'SUPER ADMIN',
  portal_admin: 'PORTAL ADMIN',
  logistics_director: 'LOGISTICS DIRECTOR',
  logistics_manager: 'LOGISTICS MANAGER',
  stakeholder_admin: 'EXTERNAL ADMIN',
  stakeholder_user: 'INTERNAL USER',
}
const WHY: Record<string, string> = {
  limit: 'TOO MANY SESSIONS',
  bot: 'AUTOMATION DETECTED',
  admin: 'ENDED BY AN ADMIN',
}
const WHY_C = (r: string) => (r === 'bot' ? C.red : r === 'limit' ? C.amber : C.blue)
const when = (s: string | null) =>
  s
    ? new Date(s).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—'
const ago = (s: string | null) => {
  if (!s) return '—'
  const m = Math.max(0, Math.round((Date.now() - new Date(s).getTime()) / 60000))
  return m < 1 ? 'NOW' : m < 60 ? `${m} MIN` : m < 1440 ? `${Math.round(m / 60)} H` : `${Math.round(m / 1440)} D`
}
const browserName = (ua: string | null) => {
  const u = ua || ''
  const os = /iPhone|iPad|iPod/.test(u)
    ? 'iOS'
    : /Android/.test(u)
      ? 'Android'
      : /Windows/.test(u)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(u)
          ? 'macOS'
          : /Linux/.test(u)
            ? 'Linux'
            : ''
  const br = /Edg\//.test(u)
    ? 'Edge'
    : /OPR\//.test(u)
      ? 'Opera'
      : /Chrome\//.test(u)
        ? 'Chrome'
        : /Firefox\//.test(u)
          ? 'Firefox'
          : /Safari\//.test(u)
            ? 'Safari'
            : ''
  return [br, os].filter(Boolean).join(' · ') || (u ? u.slice(0, 40) : '—')
}

export default function SessionsClient({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const supabase: any = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [users, setUsers] = useState<U[]>([])
  const [events, setEvents] = useState<Ev[]>([])
  const [lim, setLim] = useState<Lim | null>(null)
  const [loading, setLoading] = useState(true)
  const [onlyOpen, setOnlyOpen] = useState(true)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await sessionAdminList(supabase)
    setLoading(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setUsers((data?.users || []) as U[])
    setEvents((data?.events || []) as Ev[])
    setLim(data?.limits || null)
  }, [supabase, flash])
  useEffect(() => {
    load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [load])

  async function endAll(u: U) {
    setBusy(true)
    const { error } = await sessionAdminEnd(supabase, { p_user: u.user_id })
    setBusy(false)
    setConfirm(null)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash('All sessions ended')
    load()
  }
  const qq = q.trim().toLowerCase()
  const rows = users.filter(
    u =>
      (!onlyOpen || u.mobile + u.browser > 0) &&
      (!qq || [u.full_name, u.username, u.email, u.company].some(v => (v || '').toLowerCase().includes(qq))),
  )
  const totals = users.reduce(
    (a, u) => ({
      users: a.users + (u.mobile + u.browser > 0 ? 1 : 0),
      mobile: a.mobile + u.mobile,
      browser: a.browser + u.browser,
    }),
    { users: 0, mobile: 0, browser: 0 },
  )
  const tile = (label: string, value: number | string, color: string) => (
    <div
      style={{
        flex: '1 1 150px',
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: 8,
        padding: '12px 16px',
      }}
    >
      <div style={{ fontFamily: exo, fontSize: 12, color: C.sec, letterSpacing: '0.03em' }}>{label}</div>
      <div style={{ fontFamily: mono, fontSize: 26, fontWeight: 700, color }}>{value}</div>
    </div>
  )
  const toggle = (label: string, on: boolean, set: (v: boolean) => void, disabled?: boolean) => (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        fontFamily: exo,
        fontSize: 14,
        color: disabled ? C.muted : C.text,
        cursor: disabled ? 'default' : 'pointer',
      }}
    >
      <input type="checkbox" checked={on} disabled={disabled} onChange={e => set(e.target.checked)} />
      <span>{label}</span>
    </label>
  )

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {node}
      <PageHeader kicker="PLATFORM" title="SESSIONS" sub="WHO IS SIGNED IN, ON WHICH DEVICE, AND WHO WAS SIGNED OUT" />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        {tile('USERS SIGNED IN', totals.users, C.blue)}
        {tile('PHONE SESSIONS', totals.mobile, C.green)}
        {tile('BROWSER SESSIONS', totals.browser, '#A855F7')}
        {tile('FORCED SIGN-OUTS (7 DAYS)', events.length, events.length ? C.amber : C.faint)}
      </div>

      {lim && (
        <div
          style={{
            fontFamily: exo,
            fontSize: 13,
            color: C.sec,
            marginBottom: 6,
            display: 'flex',
            gap: 10,
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <span>{lim.enabled ? 'Session limit on' : 'Session limit off'}</span>
          <span>·</span>
          <span>Phones per user</span>
          <b style={{ fontFamily: mono, color: C.text }}>{lim.max_mobile}</b>
          <span>·</span>
          <span>Browsers per user</span>
          <b style={{ fontFamily: mono, color: C.text }}>{lim.max_browser}</b>
          <span>·</span>
          <span>{lim.bot_check ? 'AI agent check on' : 'AI agent check off'}</span>
          {isSuperAdmin && (
            <a href="/admin/settings" style={{ color: C.blue, fontFamily: exo, fontSize: 13 }}>
              CHANGE IN SUPER ADMIN SETTINGS
            </a>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', margin: '18px 0 10px' }}>
        <div style={{ minWidth: 260 }}>
          <Input value={q} placeholder="Search" onChange={e => setQ(e.target.value)} />
        </div>
        {toggle('Only users signed in now', onlyOpen, setOnlyOpen)}
        <Btn small variant="ghost" color={C.sec} onClick={load}>
          REFRESH
        </Btn>
      </div>

      <Panel>
        {loading ? (
          <Empty>Loading…</Empty>
        ) : rows.length === 0 ? (
          <Empty>{onlyOpen ? 'Nobody is signed in right now.' : 'No users found.'}</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>USER</Th>
                  <Th>ORGANIZATION</Th>
                  <Th>ROLE</Th>
                  <Th>PHONE</Th>
                  <Th>BROWSER</Th>
                  <Th>TOTAL</Th>
                  <Th>LAST ACTIVE</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody>
                {rows.map(u => {
                  const tot = u.mobile + u.browser
                  const isOpen = open === u.user_id
                  return [
                    <tr key={u.user_id} style={{ verticalAlign: 'middle' }}>
                      <Td>
                        <div style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600 }}>
                          {u.full_name || u.username || u.email}
                        </div>
                        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{u.username || u.email}</div>
                      </Td>
                      <Td style={{ fontFamily: exo, fontSize: 13 }}>{u.company || '—'}</Td>
                      <Td>
                        <Badge color={C.sec}>{ROLE[u.portal_role || ''] || (u.portal_role || '—').toUpperCase()}</Badge>
                      </Td>
                      <Td>
                        <Badge color={u.mobile ? C.green : C.faint}>{u.mobile}</Badge>
                      </Td>
                      <Td>
                        <Badge color={u.browser ? '#A855F7' : C.faint}>{u.browser}</Badge>
                      </Td>
                      <Td>
                        <span
                          style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: tot ? C.text : C.faint }}
                        >
                          {tot}
                        </span>
                        {u.kicks_7d > 0 && (
                          <span title="Forced sign-outs in the last 7 days" style={{ marginLeft: 8 }}>
                            <Badge color={C.amber}>{u.kicks_7d} ⚠</Badge>
                          </span>
                        )}
                      </Td>
                      <Td style={{ fontFamily: mono, fontSize: 13, color: C.sec }}>{ago(u.last_seen)}</Td>
                      <Td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                        {tot > 0 && (
                          <Btn small variant="ghost" color={C.blue} onClick={() => setOpen(isOpen ? null : u.user_id)}>
                            {isOpen ? 'HIDE' : 'DETAILS'}
                          </Btn>
                        )}
                        {(tot > 0 || u.signins > 0) &&
                          (confirm === u.user_id ? (
                            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginLeft: 6 }}>
                              <span style={{ fontSize: 12, color: C.sec }}>Sign this user out everywhere?</span>
                              <Btn small color={C.red} disabled={busy} onClick={() => endAll(u)}>
                                CONFIRM
                              </Btn>
                              <Btn small variant="ghost" color={C.muted} onClick={() => setConfirm(null)}>
                                CANCEL
                              </Btn>
                            </span>
                          ) : (
                            <Btn small variant="ghost" color={C.red} onClick={() => setConfirm(u.user_id)}>
                              END ALL SESSIONS
                            </Btn>
                          ))}
                      </Td>
                    </tr>,
                    isOpen && (
                      <tr key={u.user_id + ':d'}>
                        <td colSpan={8} style={{ padding: '4px 16px 14px', background: C.bg }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                              <tr>
                                <Th>DEVICE</Th>
                                <Th>BROWSER</Th>
                                <Th>IP ADDRESS</Th>
                                <Th>SIGNED IN</Th>
                                <Th>LAST ACTIVE</Th>
                              </tr>
                            </thead>
                            <tbody>
                              {u.sessions.map(s => (
                                <tr key={s.session_id}>
                                  <Td>
                                    <Badge color={s.device === 'mobile' ? C.green : '#A855F7'}>
                                      {s.device === 'mobile' ? 'PHONE' : 'BROWSER'}
                                    </Badge>
                                  </Td>
                                  <Td style={{ fontFamily: exo, fontSize: 13 }}>
                                    <span title={s.user_agent || ''}>{browserName(s.user_agent)}</span>
                                  </Td>
                                  <Td style={{ fontFamily: mono, fontSize: 13 }}>{s.ip || '—'}</Td>
                                  <Td style={{ fontFamily: mono, fontSize: 13 }}>{when(s.started_at)}</Td>
                                  <Td style={{ fontFamily: mono, fontSize: 13 }}>{ago(s.last_seen)}</Td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    ),
                  ]
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div
        style={{
          fontFamily: exo,
          fontWeight: 700,
          fontSize: 14,
          color: C.text,
          letterSpacing: '0.03em',
          margin: '22px 0 8px',
        }}
      >
        FORCED SIGN-OUTS · LAST 7 DAYS
      </div>
      <Panel>
        {events.length === 0 ? (
          <Empty>No forced sign-outs.</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <Th>WHEN</Th>
                  <Th>USER</Th>
                  <Th>REASON</Th>
                  <Th>DEVICE</Th>
                  <Th>WHAT WAS DETECTED</Th>
                </tr>
              </thead>
              <tbody>
                {events.map((e, i) => (
                  <tr key={i}>
                    <Td style={{ fontFamily: mono, fontSize: 13 }}>{when(e.ended_at)}</Td>
                    <Td style={{ fontFamily: exo, fontSize: 14 }}>{e.full_name || '—'}</Td>
                    <Td>
                      <Badge color={WHY_C(e.reason)}>{WHY[e.reason] || e.reason.toUpperCase()}</Badge>
                    </Td>
                    <Td>
                      <Badge color={e.device === 'mobile' ? C.green : '#A855F7'}>
                        {e.device === 'mobile' ? 'PHONE' : 'BROWSER'}
                      </Badge>
                    </Td>
                    <Td style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
                      {e.signal || (e.reason === 'limit' ? 'One sign-in too many' : '—')}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}
