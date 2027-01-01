'use client'
// One organization on USERS & LOGINS, with its people.
import Link from '@/shared/lib/nav'
import { ROLE_LABELS } from '@/shared/lib/roleLabel'
import { orgTypeLabel } from '@/shared/lib/orgType'
import { PlusBox } from '@/shared/ui/Collapse'
import { Btn, C, Empty, mono, orb } from '@/shared/ui/kit'
import { STATUS_LABELS, loginRights, orgKind, type Row, type Status, type ULCompany, type ULUser } from '../lib/logins'
import type { Role as RoleCode } from '../lib/people'
import { td, th } from './loginListStyles'
import { ROLE_COLOR } from './PeopleParts'
import type { LoginActionsState } from './useLoginActions'

const STATUS_COLOR: Record<Status, string> = {
  active: C.green,
  temp: C.amber,
  awaiting: C.amber,
  inactive: 'var(--byk-dim2)',
  removed: C.red,
}
const KIND_COLOR: Record<string, string> = { platform: C.purple, customer: C.blue, stakeholder: C.orange }

export function LoginGroup({
  a,
  c,
  rows,
  total,
  waiting,
  open,
  onToggle,
}: {
  a: LoginActionsState
  c: ULCompany
  /** the people who are shown, and how many there are */
  rows: Row[]
  total: number
  waiting: number
  open: boolean
  onToggle: () => void
}) {
  const t = orgKind(c)
  const color = KIND_COLOR[t] || C.sec
  return (
    <section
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
          onClick={onToggle}
          aria-expanded={open}
          className="byk-org-head"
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
            textAlign: 'start',
          }}
        >
          <PlusBox open={open} color={C.faint} />
          <span
            style={{
              fontFamily: mono,
              fontSize: 11,
              color: color,
              border: `1px solid ${color}55`,
              borderRadius: 3,
              padding: '2px 6px',
            }}
          >
            {orgTypeLabel(t)}
          </span>
          <span style={{ fontFamily: orb, fontWeight: 700, fontSize: 14, letterSpacing: '0.01em' }}>{c.name}</span>
          {c.is_active === false && <span style={{ fontFamily: mono, fontSize: 11, color: C.red }}>INACTIVE</span>}
        </button>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
          {rows.length !== total ? `${rows.length} OF ${total}` : total} {total === 1 ? 'PERSON' : 'PEOPLE'}
          {waiting > 0 && <span style={{ color: C.amber }}> · {waiting} AWAITING LOGIN</span>}
        </span>
        <Link
          href={`/platform/organizations?company=${c.id}`}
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
          <Empty>NO PEOPLE IN THIS ORGANIZATION YET</Empty>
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
                {rows.map(r =>
                  r.user ? <UserRow key={r.id} a={a} c={c} r={r} u={r.user} /> : <InviteRow key={r.id} c={c} r={r} />,
                )}
              </tbody>
            </table>
          </div>
        ))}
    </section>
  )
}

function Role({ role }: { role: RoleCode | null }) {
  if (!role) return '—'
  const clr = ROLE_COLOR[role]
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
      {ROLE_LABELS[role]}
    </span>
  )
}

function InviteRow({ c, r }: { c: ULCompany; r: Row }) {
  return (
    <tr>
      <td style={{ ...td, color: C.text, fontWeight: 600 }}>{r.name}</td>
      <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{r.login || '—'}</td>
      <td style={td}>—</td>
      <td style={td}>
        <Role role={r.role} />
      </td>
      <td style={{ ...td, fontFamily: mono, fontSize: 12, color: STATUS_COLOR.awaiting }}>{STATUS_LABELS.awaiting}</td>
      <td style={{ ...td, textAlign: 'end' }}>
        <Link
          href={`/platform/organizations?company=${c.id}`}
          style={{ fontFamily: mono, fontSize: 12, color: C.amber }}
        >
          CREATE LOGIN
        </Link>
      </td>
    </tr>
  )
}

function UserRow({ a, c, r, u }: { a: LoginActionsState; c: ULCompany; r: Row; u: ULUser }) {
  const { viewer, focusUser } = a
  const focused = focusUser === u.id
  return (
    <tr
      id={`ul-${u.id}`}
      style={
        focused
          ? {
              background: 'rgba(18,154,241,0.08)',
              outline: `1px solid ${C.blue}`,
              outlineOffset: -1,
            }
          : undefined
      }
    >
      <td style={{ ...td, color: C.text, fontWeight: 600 }}>
        {u.full_name}
        {u.is_protected && (
          <span title="Protected account" style={{ color: C.purple, marginInlineStart: 6 }}>
            ◆
          </span>
        )}
        {u.id === viewer.id && (
          <span style={{ fontFamily: mono, fontSize: 11, color: C.faint, marginInlineStart: 6 }}>YOU</span>
        )}
      </td>
      <td style={{ ...td, fontFamily: mono, fontSize: 13 }}>{r.login || '—'}</td>
      <td style={td}>{r.department || '—'}</td>
      <td style={td}>
        <Role role={r.role} />
      </td>
      <td
        style={{
          ...td,
          fontFamily: mono,
          fontSize: 12,
          color: STATUS_COLOR[r.status],
          whiteSpace: 'nowrap',
        }}
      >
        {STATUS_LABELS[r.status]}
      </td>
      <td style={{ ...td, textAlign: 'end' }}>
        <LoginActions a={a} c={c} u={u} />
      </td>
    </tr>
  )
}

function LoginActions({ a, c, u }: { a: LoginActionsState; c: ULCompany; u: ULUser }) {
  const { viewer, busy, asked, setAsked, giveSeat, setResetting } = a
  const can = loginRights(viewer, c, u)
  return (
    <>
      {asked?.id === u.id ? (
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: C.sec }}>
            {asked.to === 'lm'
              ? 'Make Logistics Manager? The current one becomes an internal user.'
              : 'Make Logistics Director?'}
          </span>
          <Btn small color={C.green} disabled={busy} onClick={() => giveSeat(u, asked.to)}>
            CONFIRM
          </Btn>
          <Btn small variant="ghost" color={C.muted} onClick={() => setAsked(null)}>
            CANCEL
          </Btn>
        </span>
      ) : (
        <>
          {can.makeManager && (
            <Btn
              small
              variant="ghost"
              color={C.green}
              onClick={() => setAsked({ id: u.id, to: 'lm' })}
              title="Make this person the organization's Logistics Manager"
            >
              MAKE LM
            </Btn>
          )}
          {can.makeDirector && (
            <Btn
              small
              variant="ghost"
              color={ROLE_COLOR.logistics_director}
              onClick={() => setAsked({ id: u.id, to: 'ld' })}
              title="Make this person a Logistics Director"
            >
              MAKE LD
            </Btn>
          )}
        </>
      )}
      {can.resetPassword && (
        <Btn
          small
          variant="ghost"
          color={C.blue}
          onClick={() => setResetting(u)}
          title="Set a temporary password; they choose their own at next sign-in"
        >
          RESET PASSWORD
        </Btn>
      )}
    </>
  )
}
