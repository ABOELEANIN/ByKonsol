'use client'
// The two tables of the SESSIONS screen: the people with their open sessions, and the forced sign-outs.
import { Fragment } from 'react'
import { Badge, Btn, C, Empty, Panel, Td, Th, exo, mono } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'
import { ago, browserName, openCount, reasonWord, roleWord, type SessionUser, type SignOut } from '../../lib/sessions'
import type { Sessions } from './useSessions'
import { Sign } from '@/shared/ui/Sign'

const PURPLE = '#8844F5'
const REASON_COLOR: Record<string, string> = { bot: C.red, limit: C.amber }
const when = (s: string | null) =>
  s ? momentText(s, undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

function Device({ device }: { device: string }) {
  const phone = device === 'mobile'
  return <Badge color={phone ? C.green : PURPLE}>{phone ? 'PHONE' : 'BROWSER'}</Badge>
}

function EndAll({ m, u }: { m: Sessions; u: SessionUser }) {
  if (m.confirm !== u.user_id)
    return (
      <Btn small variant="ghost" color={C.red} onClick={() => m.setConfirm(u.user_id)}>
        END ALL SESSIONS
      </Btn>
    )
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginInlineStart: 6 }}>
      <span style={{ fontSize: 12, color: C.sec }}>Sign this user out everywhere?</span>
      <Btn small color={C.red} disabled={m.busy} onClick={() => m.endAll(u)}>
        CONFIRM
      </Btn>
      <Btn small variant="ghost" color={C.muted} onClick={() => m.setConfirm(null)}>
        CANCEL
      </Btn>
    </span>
  )
}

type UserProps = { m: Sessions; u: SessionUser }
const WhoCell = ({ u }: { u: SessionUser }) => (
  <Td>
    <div style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600 }}>
      {u.full_name || u.username || u.email}
    </div>
    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{u.username || u.email}</div>
  </Td>
)
function RowButtons({ m, u }: UserProps) {
  const tot = openCount(u)
  const isOpen = m.open === u.user_id
  return (
    <Td style={{ whiteSpace: 'nowrap', textAlign: 'end' }}>
      {tot > 0 && (
        <Btn small variant="ghost" color={C.blue} onClick={() => m.setOpen(isOpen ? null : u.user_id)}>
          {isOpen ? 'HIDE' : 'DETAILS'}
        </Btn>
      )}
      {(tot > 0 || u.signins > 0) && <EndAll m={m} u={u} />}
    </Td>
  )
}
function UserRow({ m, u }: UserProps) {
  const tot = openCount(u)
  return (
    <tr style={{ verticalAlign: 'middle' }}>
      <WhoCell u={u} />
      <Td style={{ fontFamily: exo, fontSize: 13 }}>{u.company || '—'}</Td>
      <Td>
        <Badge color={C.sec}>{roleWord(u.portal_role)}</Badge>
      </Td>
      <Td>
        <Badge color={u.mobile ? C.green : C.faint}>{u.mobile}</Badge>
      </Td>
      <Td>
        <Badge color={u.browser ? PURPLE : C.faint}>{u.browser}</Badge>
      </Td>
      <Td>
        <span style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: tot ? C.text : C.faint }}>{tot}</span>
        {u.kicks_7d > 0 && (
          <span title="Forced sign-outs in the last 7 days" style={{ marginInlineStart: 8 }}>
            <Badge color={C.amber}>
              {u.kicks_7d} <Sign name="warning" />
            </Badge>
          </span>
        )}
      </Td>
      <Td style={{ fontFamily: mono, fontSize: 13, color: C.sec }}>{ago(u.last_seen)}</Td>
      <RowButtons m={m} u={u} />
    </tr>
  )
}

function UserSessions({ u }: { u: SessionUser }) {
  return (
    <tr>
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
                  <Device device={s.device} />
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
  )
}

export function UsersTable({ m }: { m: Sessions }) {
  if (!m.rows.length)
    return (
      <Panel>
        <Empty>{m.onlyOpen && !m.q.trim() ? 'Nobody is signed in right now.' : 'No users found.'}</Empty>
      </Panel>
    )
  return (
    <Panel>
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
            {m.rows.map(u => (
              <Fragment key={u.user_id}>
                <UserRow m={m} u={u} />
                {m.open === u.user_id && openCount(u) > 0 && <UserSessions u={u} />}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function SignOutRow({ e }: { e: SignOut }) {
  return (
    <tr>
      <Td style={{ fontFamily: mono, fontSize: 13 }}>{when(e.ended_at)}</Td>
      <Td style={{ fontFamily: exo, fontSize: 14 }}>{e.full_name || '—'}</Td>
      <Td>
        <Badge color={REASON_COLOR[e.reason] || C.blue}>{reasonWord(e.reason)}</Badge>
      </Td>
      <Td>
        <Device device={e.device} />
      </Td>
      <Td style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
        {e.signal || (e.reason === 'limit' ? 'One sign-in too many' : '—')}
      </Td>
    </tr>
  )
}

export function SignOuts({ events }: { events: SignOut[] }) {
  if (!events.length)
    return (
      <Panel>
        <Empty>No forced sign-outs.</Empty>
      </Panel>
    )
  return (
    <Panel>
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
              <SignOutRow key={i} e={e} />
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}
