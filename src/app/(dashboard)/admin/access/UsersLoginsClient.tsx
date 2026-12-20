'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Btn, C, Drawer, Empty, Field, Input, exo, mono, orb, useToast } from '@/components/ui/kit'
import type { PortalRole } from '@/lib/me'
import { PlusBox } from '@/components/ui/Collapse'
import { createClient as _ulClient } from '@/lib/supabase/client'

const ROLE_LABELS: Record<PortalRole, string> = {
  ...({ logistics_director: 'LOGISTICS DIRECTOR' } as any),
  super_admin: 'SUPER ADMIN',
  portal_admin: 'PORTAL ADMIN',
  logistics_manager: 'LOGISTICS MANAGER',
  stakeholder_admin: 'EXTERNAL ADMIN',
  stakeholder_user: 'INTERNAL USER',
}
const ROLE_COLORS: Record<PortalRole, string> = {
  ...({ logistics_director: '#EAB308' } as any),
  super_admin: '#A855F7',
  portal_admin: '#38BDF8',
  logistics_manager: '#22C55E',
  stakeholder_admin: '#F97316',
  stakeholder_user: '#FBBF24',
}

export interface ULCompany {
  id: string
  name: string
  company_type: string | null
  is_platform: boolean | null
  is_active: boolean | null
  tax_id: string | null
}
export interface ULUser {
  id: string
  full_name: string
  username: string | null
  email: string | null
  tenant_id: string
  portal_role: PortalRole | null
  is_active: boolean | null
  is_protected: boolean | null
  must_change_password: boolean | null
  removed_at: string | null
  department_id: string | null
}
export interface ULInvite {
  id: string
  full_name: string
  company_id: string
  portal_role: PortalRole | null
  email: string | null
  username: string | null
}

type Status = 'active' | 'inactive' | 'removed' | 'awaiting' | 'temp'
const STATUS: Record<Status, { label: string; color: string }> = {
  active: { label: 'ACTIVE', color: C.green },
  temp: { label: 'TEMPORARY PASSWORD', color: C.amber },
  awaiting: { label: 'AWAITING LOGIN', color: C.amber },
  inactive: { label: 'INACTIVE', color: 'var(--byk-dim2)' },
  removed: { label: 'REMOVED', color: C.red },
}
const ROLES: PortalRole[] = [
  'super_admin',
  'portal_admin',
  'logistics_manager',
  'logistics_director' as any,
  'stakeholder_admin',
  'stakeholder_user',
]

type Row = { kind: 'user'; u: ULUser; status: Status } | { kind: 'invite'; i: ULInvite; status: Status }

export default function UsersLoginsClient({
  companies,
  users,
  invites,
  departments,
  viewerId,
  viewerCompany,
}: {
  companies: ULCompany[]
  users: ULUser[]
  invites: ULInvite[]
  departments: { id: string; name: string }[]
  viewerId: string
  viewerCompany: string
}) {
  const { flash, node } = useToast()
  const [q, setQ] = useState('')
  const [ctype, setCtype] = useState<'all' | 'platform' | 'client' | 'stakeholder'>('all')
  const [role, setRole] = useState<'' | PortalRole>('')
  const [status, setStatus] = useState<'' | Status>('')
  const [company, setCompany] = useState('')
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [focusUser, setFocusUser] = useState<string | null>(null)
  const [resetting, setResetting] = useState<ULUser | null>(null)
  const [rp, setRp] = useState({ a: '', b: '', show: false })
  const [busy, setBusy] = useState(false)
  const [tempIds, setTempIds] = useState<Set<string>>(new Set())
  const [pendRole, setPendRole] = useState<{ id: string; to: 'lm' | 'ld' } | null>(null)
  const viewerRole = (users.find(x => x.id === viewerId)?.portal_role || '') as string
  async function setSeat(u: ULUser, company: string, to: 'lm' | 'ld') {
    setBusy(true)
    const sb: any = _ulClient()
    const { error } =
      to === 'lm'
        ? await sb.rpc('fn_set_logistics_manager', { p_company: company, p_user: u.id })
        : await sb.rpc('fn_director_make', { p_user: u.id, p_on: true })
    setBusy(false)
    setPendRole(null)
    if (error) {
      flash(error.message, false)
      return
    }
    flash(to === 'lm' ? 'Logistics Manager set' : 'Logistics Director set')
    setTimeout(() => window.location.reload(), 600)
  }

  // Deep links from the portal search: ?q=text, ?company=<id>, ?user=<id>
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    if (p.get('q')) setQ(p.get('q')!)
    if (p.get('company')) setCompany(p.get('company')!)
    const st = p.get('status')
    if (st && st in STATUS) setStatus(st as Status)
    const uid = p.get('user')
    if (uid) {
      setFocusUser(uid)
      const u = users.find(x => x.id === uid)
      if (u) setCompany(u.tenant_id)
      setTimeout(
        () => document.getElementById(`ul-${uid}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
        150,
      )
    }
  }, [users])

  const dept = useMemo(() => new Map(departments.map(d => [d.id, d.name])), [departments])
  const typeOf = (c: ULCompany) => (c.is_platform ? 'platform' : c.company_type || 'client')

  const rowsByCompany = useMemo(() => {
    const m = new Map<string, Row[]>()
    for (const u of users) {
      const st: Status = u.removed_at
        ? 'removed'
        : !u.is_active
          ? 'inactive'
          : u.must_change_password || tempIds.has(u.id)
            ? 'temp'
            : 'active'
      const a = m.get(u.tenant_id) || []
      a.push({ kind: 'user', u, status: st })
      m.set(u.tenant_id, a)
    }
    for (const i of invites) {
      const a = m.get(i.company_id) || []
      a.push({ kind: 'invite', i, status: 'awaiting' })
      m.set(i.company_id, a)
    }
    return m
  }, [users, invites, tempIds])

  const needle = q.trim().toLowerCase()
  const rowMatches = (r: Row, c: ULCompany) => {
    const name = r.kind === 'user' ? r.u.full_name : r.i.full_name
    const login =
      r.kind === 'user' ? `${r.u.username || ''} ${r.u.email || ''}` : `${r.i.username || ''} ${r.i.email || ''}`
    const rRole = r.kind === 'user' ? r.u.portal_role : r.i.portal_role
    const d = r.kind === 'user' && r.u.department_id ? dept.get(r.u.department_id) || '' : ''
    if (role && rRole !== role) return false
    if (status && r.status !== status) return false
    if (needle) {
      const hay = `${name} ${login} ${d} ${rRole ? ROLE_LABELS[rRole] : ''}`.toLowerCase()
      if (!hay.includes(needle) && !c.name.toLowerCase().includes(needle)) return false
    }
    return true
  }

  const filtering = !!(needle || role || status || company || ctype !== 'all')
  const groups = useMemo(
    () =>
      companies
        .filter(c => (ctype === 'all' || typeOf(c) === ctype) && (!company || c.id === company))
        .map(c => ({ c, rows: (rowsByCompany.get(c.id) || []).filter(r => rowMatches(r, c)) }))
        .filter(g => g.rows.length > 0 || (!needle && !role && !status)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [companies, rowsByCompany, ctype, company, needle, role, status],
  )

  const total = groups.reduce((n, g) => n + g.rows.length, 0)
  const allOpen = groups.every(g => closed.has(g.c.id))
  const toggle = (id: string) =>
    setClosed(s => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })
  const clear = () => {
    setQ('')
    setCtype('all')
    setRole('')
    setStatus('')
    setCompany('')
    setFocusUser(null)
  }

  async function resetPassword() {
    if (!resetting) return
    setBusy(true)
    try {
      const res = await fetch('/api/admin/logins/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: resetting.id, password: rp.a }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'Could not reset the password')
      setTempIds(s => new Set(s).add(resetting.id))
      flash(`Password reset. Give ${resetting.full_name} the temporary password; they choose their own at next sign-in`)
      setResetting(null)
    } catch (e: any) {
      flash(e.message, false)
    } finally {
      setBusy(false)
    }
  }

  const chip = (on: boolean, label: string, click: () => void, color = C.blue) => (
    <button
      type="button"
      onClick={click}
      aria-pressed={on}
      style={{
        background: on ? `${color}1f` : 'transparent',
        border: `1px solid ${on ? color : 'var(--byk-border)'}`,
        color: on ? color : C.sec,
        borderRadius: 999,
        padding: '5px 12px',
        fontFamily: mono,
        fontSize: 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  )
  const sel: React.CSSProperties = {
    background: 'var(--byk-bg)',
    border: '1px solid var(--byk-border)',
    color: C.text,
    borderRadius: 6,
    padding: '7px 10px',
    fontFamily: exo,
    fontSize: 13,
  }
  const th: React.CSSProperties = {
    padding: '8px 14px',
    textAlign: 'left',
    fontFamily: mono,
    fontSize: 11,
    color: C.faint,
    letterSpacing: '0.03em',
    fontWeight: 400,
    borderBottom: '1px solid var(--byk-border)',
    whiteSpace: 'nowrap',
  }
  const td: React.CSSProperties = {
    padding: '9px 14px',
    fontFamily: exo,
    fontSize: 13,
    color: C.sec,
    borderBottom: '1px solid var(--byk-border)',
    verticalAlign: 'middle',
  }
  const typeColor: Record<string, string> = { platform: C.purple, client: C.blue, stakeholder: C.orange }

  // Roles are shown relative to the person's own company: a company's users are its internal users
  const badge = (r: PortalRole | null, _cid: string) => {
    if (!r) return '—'
    const clr = ROLE_COLORS[r]
    return (
      <span
        style={{
          fontFamily: mono,
          fontSize: 11,
          color: clr,
          border: `1px solid ${clr}44`,
          borderRadius: 3,
          padding: '2px 6px',
          whiteSpace: 'nowrap',
        }}
      >
        {ROLE_LABELS[r]}
      </span>
    )
  }

  return (
    <div>
      {/* Filters */}
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          padding: 14,
          marginBottom: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Filter by name, username, email, department or company"
            aria-label="Filter people"
            style={{ ...sel, flex: '1 1 280px', minWidth: 200 }}
          />
          <select aria-label="Company" value={company} onChange={e => setCompany(e.target.value)} style={sel}>
            <option value="">All companies</option>
            {companies.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select aria-label="Role" value={role} onChange={e => setRole(e.target.value as PortalRole | '')} style={sel}>
            <option value="">All roles</option>
            {ROLES.map(r => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <select
            aria-label="Status"
            value={status}
            onChange={e => setStatus(e.target.value as Status | '')}
            style={sel}
          >
            <option value="">All statuses</option>
            {(Object.keys(STATUS) as Status[]).map(s => (
              <option key={s} value={s}>
                {STATUS[s].label}
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {chip(ctype === 'all', 'ALL COMPANIES', () => setCtype('all'))}
          {chip(ctype === 'platform', 'PLATFORM', () => setCtype('platform'), C.purple)}
          {chip(ctype === 'client', 'CLIENTS', () => setCtype('client'))}
          {chip(ctype === 'stakeholder', 'PARTNERS', () => setCtype('stakeholder'), C.orange)}
          <span style={{ flex: 1 }} />
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
            {total} {total === 1 ? 'PERSON' : 'PEOPLE'} IN {groups.length}{' '}
            {groups.length === 1 ? 'COMPANY' : 'COMPANIES'}
          </span>
          {filtering && (
            <Btn small variant="ghost" color={C.muted} onClick={clear}>
              CLEAR FILTERS
            </Btn>
          )}
          <Btn
            small
            variant="ghost"
            color={C.sec}
            onClick={() => setClosed(allOpen ? new Set() : new Set(groups.map(g => g.c.id)))}
          >
            {allOpen ? 'COLLAPSE ALL' : 'EXPAND ALL'}
          </Btn>
        </div>
      </div>

      {groups.length === 0 && (
        <div style={{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)', borderRadius: 10 }}>
          <Empty>NOBODY MATCHES THESE FILTERS</Empty>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {groups.map(({ c, rows }) => {
          const open = closed.has(c.id)
          const t = typeOf(c)
          const all = rowsByCompany.get(c.id) || []
          const waiting = all.filter(r => r.status === 'awaiting').length
          return (
            <section
              key={c.id}
              style={{
                background: 'var(--byk-surface)',
                border: '1px solid var(--byk-border)',
                borderRadius: 10,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 16px',
                  borderBottom: open ? '1px solid var(--byk-border)' : 'none',
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  onClick={() => toggle(c.id)}
                  aria-expanded={open}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: C.text,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: 0,
                    flex: '1 1 260px',
                    textAlign: 'left',
                  }}
                >
                  <PlusBox open={open} color={C.faint} />
                  <span style={{ fontFamily: orb, fontWeight: 700, fontSize: 14, letterSpacing: '0.01em' }}>
                    {c.name}
                  </span>
                  <span
                    style={{
                      fontFamily: mono,
                      fontSize: 11,
                      color: typeColor[t] || C.sec,
                      border: `1px solid ${typeColor[t] || '#888'}55`,
                      borderRadius: 3,
                      padding: '2px 6px',
                    }}
                  >
                    {t.toUpperCase()}
                  </span>
                  {c.is_active === false && (
                    <span style={{ fontFamily: mono, fontSize: 11, color: C.red }}>INACTIVE</span>
                  )}
                </button>
                <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
                  {filtering && rows.length !== all.length ? `${rows.length} OF ${all.length}` : all.length}{' '}
                  {all.length === 1 ? 'PERSON' : 'PEOPLE'}
                  {waiting > 0 && <span style={{ color: C.amber }}> · {waiting} AWAITING LOGIN</span>}
                </span>
                <Link
                  href={`/platform/companies?company=${c.id}`}
                  style={{
                    fontFamily: mono,
                    fontSize: 12,
                    color: C.blue,
                    letterSpacing: '0.03em',
                    textDecoration: 'none',
                    border: `1px solid ${C.blue}55`,
                    borderRadius: 4,
                    padding: '4px 9px',
                  }}
                >
                  MANAGE PEOPLE
                </Link>
              </div>
              {open &&
                (rows.length === 0 ? (
                  <Empty>NO PEOPLE IN THIS COMPANY YET</Empty>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr>
                          {['NAME', 'USERNAME / EMAIL', 'DEPARTMENT', 'ROLE', 'STATUS', ''].map(h => (
                            <th key={h} style={th}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(r => {
                          if (r.kind === 'invite')
                            return (
                              <tr key={`i-${r.i.id}`}>
                                <td style={{ ...td, color: C.text, fontWeight: 600 }}>{r.i.full_name}</td>
                                <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>
                                  {r.i.username || r.i.email || '—'}
                                </td>
                                <td style={td}>—</td>
                                <td style={td}>{badge(r.i.portal_role, c.id)}</td>
                                <td style={{ ...td, fontFamily: mono, fontSize: 12, color: STATUS.awaiting.color }}>
                                  {STATUS.awaiting.label}
                                </td>
                                <td style={{ ...td, textAlign: 'right' }}>
                                  <Link
                                    href={`/platform/companies?company=${c.id}`}
                                    style={{ fontFamily: mono, fontSize: 12, color: C.amber }}
                                  >
                                    CREATE LOGIN
                                  </Link>
                                </td>
                              </tr>
                            )
                          const u = r.u
                          const canReset =
                            u.portal_role === 'logistics_manager' &&
                            !u.is_protected &&
                            u.id !== viewerId &&
                            !u.removed_at &&
                            !!u.username
                          const seatOk =
                            c.company_type === 'client' &&
                            !u.is_protected &&
                            !u.removed_at &&
                            u.is_active !== false &&
                            !['super_admin', 'portal_admin', 'logistics_director'].includes(String(u.portal_role))
                          const canLM =
                            seatOk &&
                            u.portal_role !== 'logistics_manager' &&
                            (viewerRole === 'super_admin' || viewerRole === 'portal_admin')
                          const canLD = seatOk && viewerRole === 'super_admin'
                          const hl = focusUser === u.id
                          return (
                            <tr
                              key={u.id}
                              id={`ul-${u.id}`}
                              style={
                                hl
                                  ? {
                                      background: 'rgba(56,189,248,0.08)',
                                      outline: `1px solid ${C.blue}`,
                                      outlineOffset: -1,
                                    }
                                  : undefined
                              }
                            >
                              <td style={{ ...td, color: C.text, fontWeight: 600 }}>
                                {u.full_name}
                                {u.is_protected && (
                                  <span title="Protected account" style={{ color: C.purple, marginLeft: 6 }}>
                                    ◆
                                  </span>
                                )}
                                {u.id === viewerId && (
                                  <span style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginLeft: 6 }}>
                                    YOU
                                  </span>
                                )}
                              </td>
                              <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{u.username || u.email || '—'}</td>
                              <td style={td}>{(u.department_id && dept.get(u.department_id)) || '—'}</td>
                              <td style={td}>{badge(u.portal_role, c.id)}</td>
                              <td
                                style={{
                                  ...td,
                                  fontFamily: mono,
                                  fontSize: 12,
                                  color: STATUS[r.status].color,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {STATUS[r.status].label}
                              </td>
                              <td style={{ ...td, textAlign: 'right' }}>
                                {pendRole && pendRole.id === u.id ? (
                                  <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                    <span style={{ fontSize: 12, color: C.sec }}>
                                      {pendRole.to === 'lm'
                                        ? 'Make Logistics Manager? The current one becomes an internal user.'
                                        : 'Make Logistics Director?'}
                                    </span>
                                    <Btn
                                      small
                                      color={C.green}
                                      disabled={busy}
                                      onClick={() => setSeat(u, c.id, pendRole.to)}
                                    >
                                      CONFIRM
                                    </Btn>
                                    <Btn small variant="ghost" color={C.muted} onClick={() => setPendRole(null)}>
                                      CANCEL
                                    </Btn>
                                  </span>
                                ) : (
                                  <>
                                    {canLM && (
                                      <Btn
                                        small
                                        variant="ghost"
                                        color={C.green}
                                        onClick={() => setPendRole({ id: u.id, to: 'lm' })}
                                        title="Make this person the company's Logistics Manager"
                                      >
                                        MAKE LM
                                      </Btn>
                                    )}
                                    {canLD && (
                                      <Btn
                                        small
                                        variant="ghost"
                                        color="#EAB308"
                                        onClick={() => setPendRole({ id: u.id, to: 'ld' })}
                                        title="Make this person a Logistics Director"
                                      >
                                        MAKE LD
                                      </Btn>
                                    )}
                                  </>
                                )}
                                {canReset && (
                                  <Btn
                                    small
                                    variant="ghost"
                                    color={C.blue}
                                    onClick={() => {
                                      setRp({ a: '', b: '', show: false })
                                      setResetting(u)
                                    }}
                                    title="Set a temporary password; they choose their own at next sign-in"
                                  >
                                    RESET PASSWORD
                                  </Btn>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                ))}
            </section>
          )
        })}
      </div>

      <Drawer
        open={!!resetting}
        onClose={() => setResetting(null)}
        kicker="RESET PASSWORD"
        title={(resetting?.full_name || '').toUpperCase()}
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setResetting(null)}>
              CANCEL
            </Btn>
            <Btn disabled={busy || rp.a.length < 8 || rp.a !== rp.b} onClick={resetPassword}>
              {busy ? 'RESETTING…' : 'RESET PASSWORD'}
            </Btn>
          </>
        }
      >
        <div style={{ fontSize: 14, color: C.sec, lineHeight: 1.5, marginBottom: 12 }}>
          Type a temporary password and give it to {resetting?.full_name} ({resetting?.username}). Their old password
          stops working now, and ByKonsol asks them to choose their own the next time they sign in.
        </div>
        <Field label="TEMPORARY PASSWORD" required>
          <Input
            type={rp.show ? 'text' : 'password'}
            autoComplete="new-password"
            value={rp.a}
            onChange={e => setRp(r => ({ ...r, a: e.target.value }))}
            placeholder="At least 8 characters"
          />
        </Field>
        <Field label="TYPE IT AGAIN" required>
          <Input
            type={rp.show ? 'text' : 'password'}
            autoComplete="new-password"
            value={rp.b}
            onChange={e => setRp(r => ({ ...r, b: e.target.value }))}
          />
        </Field>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: C.sec, cursor: 'pointer' }}>
          <input type="checkbox" checked={rp.show} onChange={e => setRp(r => ({ ...r, show: e.target.checked }))} />{' '}
          Show password
        </label>
        {rp.b && rp.a !== rp.b && (
          <div style={{ color: C.red, fontSize: 13, marginTop: 8 }}>The two passwords do not match.</div>
        )}
      </Drawer>
      {node}
    </div>
  )
}
