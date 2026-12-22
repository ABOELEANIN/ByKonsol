'use client'
// Act as an Internal User (2026-12-15): a Logistics Manager (own company), a Logistics Director (his companies),
// or anyone acting as a client's Logistics Manager picks one Internal User of that company. The whole app then
// shows that person's view: the database answers as them (fn_act_as_internal_*). Stops after 2 hours.
import { useEffect, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, mono, exo, errMsg } from '@/shared/ui/kit'
import { actAsInternalStart, actAsInternalStop, actAsInternalUsers } from '../data/access'
import type { ActAsState } from './actAsShared'

export const INT_COLOR = '#FBBF24'
type U = {
  user_id: string
  full_name: string
  username: string | null
  portal_role: string
  company_id: string
  company_name: string
  departments: string | null
}
const lab: CSSProperties = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' }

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
  const [rows, setRows] = useState<U[]>([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => {
      actAsInternalUsers(supabase, { p_q: q || null }).then(({ data, error }) => {
        setLoaded(true)
        if (error) {
          setMsg(errMsg(error))
          setRows([])
        } else {
          setMsg('')
          setRows((data || []) as U[])
        }
      })
    }, 250)
    return () => clearTimeout(t)
  }, [supabase, q])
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
  const multi = new Set(rows.map(r => r.company_id)).size > 1
  return (
    <>
      <div style={{ fontFamily: exo, fontSize: 12, color: C.sec, lineHeight: 1.6, padding: '0 4px 4px' }}>
        <span>The app will show exactly what this person sees: their department&apos;s steps, queue and data.</span>{' '}
        <span>Every change is recorded as done by you.</span> <span>It stops by itself after 2 hours.</span>
      </div>
      {msg && <div style={{ fontFamily: exo, fontSize: 13, color: C.red, padding: 8 }}>{msg}</div>}
      {!msg && loaded && rows.length === 0 && (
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
                    · <span translate="no">{r.company_name}</span>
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
  async function stop() {
    setBusy(true)
    await actAsInternalStop(supabase)
    window.location.href = '/home'
  }
  return (
    <div
      className="byk-actbar"
      style={{
        position: 'fixed',
        top: 8,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 1700,
        background: C.surface,
        border: `2px solid ${INT_COLOR}`,
        borderRadius: 8,
        padding: '6px 12px',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        boxShadow: '0 4px 14px rgba(0,0,0,0.3)',
        maxWidth: '92vw',
        flexWrap: 'wrap',
      }}
    >
      <span className="byk-actbar-lab" style={{ ...lab, color: INT_COLOR }}>
        ACTING AS INTERNAL USER
      </span>
      <span style={{ fontFamily: exo, fontSize: 13, fontWeight: 700, color: C.text }}>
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
      </span>
      <Btn small variant="ghost" color={C.sec} disabled={busy} onClick={onSwitch}>
        SWITCH USER
      </Btn>
      <Btn small color={C.red} disabled={busy} onClick={stop}>
        {st.manager_client_id ? 'STOP · BACK TO LOGISTICS MANAGER' : 'STOP · BACK TO MY PAGE'}
      </Btn>
    </div>
  )
}
