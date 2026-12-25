'use client'
// Act as an Internal User (2026-12-15): a Logistics Manager (own company), a Logistics Director (his companies),
// or anyone acting as a Portal Customer's Logistics Manager picks one Internal User of that company. The whole app then
// shows that person's view: the database answers as them (fn_act_as_internal_*). Stops after 2 hours.
import { useCallback, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, mono, exo, errMsg } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { actAsInternalStart, actAsInternalStop, actAsInternalUsers } from '../data/access'
import { useAnswer } from '../hooks/useAnswer'
import { PersonBar, Refusal } from './act-as/PersonBar'
import { lab, type ActAsState } from './actAsShared'

export const INT_COLOR = '#FBBF24'
type U = {
  user_id: string
  full_name: string
  username: string | null
  portal_role: string
  organization_id: string
  organization_name: string
  departments: string | null
}

function Depts({ text }: { text: string | null | undefined }) {
  const l = (text || '').split(', ').filter(Boolean)
  if (!l.length) return null
  return (
    <>
      {l.map((d, i) => (
        <span key={d + i}>
          {i ? ', ' : ' · '}
          <span>{d}</span>
        </span>
      ))}
    </>
  )
}

/** The list of Internal Users inside the ACT AS drawer (tab INTERNAL USER). */
export function InternalUserList({ q, currentId }: { q: string; currentId?: string | null }) {
  const [supabase] = useState(() => createClient())
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const ask = useCallback(() => actAsInternalUsers(supabase, { p_q: q || null }), [supabase, q])
  const { rows: found, why, again } = useAnswer(ask, 250)
  const rows = (found ?? []) as U[]
  async function start(id: string) {
    setBusy(true)
    const { error } = await actAsInternalStart(supabase, { p_user: id })
    setBusy(false)
    if (error) {
      setMsg(errMsg(error))
      return
    }
    window.location.href = '/home'
  }
  const multi = new Set(rows.map(r => r.organization_id)).size > 1
  return (
    <>
      <div style={{ fontFamily: exo, fontSize: 12, color: C.sec, lineHeight: 1.6, padding: '0 4px 4px' }}>
        <span>The app will show exactly what this person sees: their department&apos;s steps, queue and data.</span>{' '}
        <span>Every change is recorded as done by you.</span> <span>It stops by itself after 2 hours.</span>
      </div>
      <Refusal msg={msg} />
      <NoAnswer why={why} again={again} />
      {found && rows.length === 0 && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: 8 }}>No internal users found.</div>
      )}
      {rows.map(r => {
        const cur = currentId === r.user_id
        return (
          <div
            key={r.user_id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              border: `1px solid ${cur ? INT_COLOR : C.border}`,
              borderRadius: 6,
              padding: '8px 10px',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                translate="no"
                dir="auto"
                style={{
                  fontFamily: exo,
                  fontSize: 14,
                  color: C.text,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={r.full_name}
              >
                {r.full_name}
              </div>
              <div style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
                <span translate="no">{r.username || ''}</span>
                <Depts text={r.departments} />
                {multi ? (
                  <>
                    {' '}
                    · <span translate="no">{r.organization_name}</span>
                  </>
                ) : null}
                {r.portal_role === 'stakeholder_admin' ? (
                  <>
                    {' '}
                    · <span>ADMIN</span>
                  </>
                ) : null}
              </div>
            </div>
            {cur ? (
              <span style={{ ...lab, color: INT_COLOR }}>CURRENT</span>
            ) : (
              <Btn small color={INT_COLOR} disabled={busy} onClick={() => start(r.user_id)}>
                ACT AS
              </Btn>
            )}
          </div>
        )
      })}
    </>
  )
}

/** Top banner while acting as an Internal User. */
export function InternalBanner({ st, onSwitch }: { st: ActAsState; onSwitch: () => void }) {
  const [supabase] = useState(() => createClient())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  async function stop() {
    setBusy(true)
    const { error } = await actAsInternalStop(supabase)
    if (error) {
      setBusy(false)
      setMsg(errMsg(error))
      return
    }
    window.location.href = '/home'
  }
  return (
    <PersonBar
      color={INT_COLOR}
      title="ACTING AS INTERNAL USER"
      busy={busy}
      msg={msg}
      onStop={stop}
      stopText={st.manager_customer_id ? 'STOP · BACK TO LOGISTICS MANAGER' : 'STOP · BACK TO MY PAGE'}
      who={
        <>
          <span translate="no">{st.internal_user_name}</span>
          <span style={{ fontWeight: 400, color: C.sec }}>
            <Depts text={st.internal_departments} />
            {st.internal_company_name ? (
              <>
                {' '}
                · <span translate="no">{st.internal_company_name}</span>
              </>
            ) : null}
          </span>
        </>
      }
    >
      <Btn small variant="ghost" color={C.sec} disabled={busy} onClick={onSwitch}>
        SWITCH USER
      </Btn>
    </PersonBar>
  )
}
