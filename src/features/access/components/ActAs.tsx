'use client'

import { useState, useMemo, useEffect } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useRouter, usePathname } from 'next/navigation'
import {
  actAsPartiesForV2,
  actAsPartiesV2,
  actAsClients,
  actAsManagerStart,
  actAsManagerStop,
  actAsStartFor,
  actAsStart,
  actAsStop,
  actAsExternalStart,
} from '../data/access'
import { errMsg, C, exo, Btn, Input, mono } from '@/shared/ui/kit'
import { INT_COLOR, InternalUserList, InternalBanner } from './InternalAs'
import {
  useActAs,
  ACT_OPEN,
  SCOPED,
  ACT_EVENT,
  lab,
  ACT_COLOR,
  ACT_TYPE,
  ACT_SEARCH,
  ACT_NONE,
  ACT_PORTAL,
} from './actAsShared'
import { ActAsTasks } from './ActAsExtras'

export { ActAsTasks, ActAsButton, UpgradeButton, UpgradeRequests } from './ActAsExtras'

/** The "ACT AS" control shown on every page to users allowed to act on behalf of partners. */
const ACT_PICK = 'or pick one of its external organizations below'

export default function ActAsBar() {
  const [supabase] = useState(() => createClient())
  const [st] = useActAs()
  const [open, setOpen] = useState(false)
  const [type, setType] = useState('')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<{ company_id: string; prt_code: string; name: string; country: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [client, setClient] = useState('')
  const [clients, setClients] = useState<{ client_id: string; name: string; manager: string | null }[]>([])
  const plat = !!st?.platform
  const router = useRouter()
  const pathname = usePathname()

  const types = useMemo(() => st?.types || [], [st?.types])
  useEffect(() => {
    if (!type) {
      if (types.length) setType(types[0])
      else if (st?.internal_ok) setType('INT')
    }
  }, [types, type, st])
  useEffect(() => {
    const h = () => {
      setOpen(true)
      setMsg('')
    }
    window.addEventListener(ACT_OPEN, h)
    return () => window.removeEventListener(ACT_OPEN, h)
  }, [])
  useEffect(() => {
    if (!open || !type || type === 'INT' || (plat && !client)) return
    const t = setTimeout(() => {
      ;(plat
        ? actAsPartiesForV2(supabase, { p_client: client, p_type: type, p_q: q || null })
        : actAsPartiesV2(supabase, { p_type: type, p_q: q || null })
      ).then(({ data, error }) => {
        if (error) {
          setMsg(errMsg(error))
          setRows([])
        } else {
          setRows(
            (data || []).map(r => ({
              company_id: r.company_id ?? '',
              prt_code: r.prt_code ?? '',
              name: r.name ?? '',
              country: r.country ?? '',
            })),
          )
          setMsg('')
        }
      })
    }, 250)
    return () => clearTimeout(t)
  }, [supabase, open, type, q, plat, client])
  useEffect(() => {
    if (!open || !plat || clients.length) return
    actAsClients(supabase).then(({ data }) => {
      const l = (data || []).map(c => ({ client_id: c.client_id ?? '', name: c.name ?? '', manager: c.manager }))
      setClients(l)
      setClient(c => c || st?.manager_client_id || st?.client_id || l[0]?.client_id || '')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fills the list when the panel opens; the choice made in it must not load it again
  }, [supabase, open, plat])
  useEffect(() => {
    const mc = st?.manager_client_id
    if (!mc || !SCOPED.includes(pathname || '')) return
    const u = new URLSearchParams(window.location.search)
    if (u.get('company')) return
    u.set('company', mc)
    router.replace(pathname + '?' + u.toString())
  }, [st?.manager_client_id, pathname, router])

  if (!st || (!types.length && !st.as_admin && !st.internal_ok && !st.internal_user_id)) return null
  const canExt = plat || !!st.manager_client_id || !!st.ext_ok

  async function startManager() {
    if (!client) return
    setBusy(true)
    const { error } = await actAsManagerStart(supabase, { p_client: client })
    setBusy(false)
    if (error) {
      setMsg(errMsg(error))
      return
    }
    setOpen(false)
    window.dispatchEvent(new Event(ACT_EVENT))
    if (SCOPED.includes(pathname || '')) router.push(pathname + '?company=' + client)
    else router.refresh()
  }
  async function stopManager() {
    setBusy(true)
    await actAsManagerStop(supabase)
    setBusy(false)
    window.dispatchEvent(new Event(ACT_EVENT))
    if (SCOPED.includes(pathname || '')) router.push(pathname || '/home')
    else router.refresh()
  }

  async function start(id: string) {
    setBusy(true)
    const { error } = await (plat
      ? actAsStartFor(supabase, { p_client: client, p_company: id, p_type: type })
      : actAsStart(supabase, { p_company: id, p_type: type }))
    setBusy(false)
    if (error) {
      setMsg(errMsg(error))
      return
    }
    setOpen(false)
    window.dispatchEvent(new Event(ACT_EVENT))
  }
  async function stop() {
    setBusy(true)
    const wasAdmin = !!st?.as_admin
    await actAsStop(supabase)
    setBusy(false)
    if (wasAdmin) {
      window.location.href = '/home'
      return
    }
    window.dispatchEvent(new Event(ACT_EVENT))
  }
  /** Act as the partner company's External Admin: the whole app then shows that company's admin view. */
  async function startExternal(id: string) {
    const cl = plat ? client : st?.manager_client_id || null
    if (plat && !cl) return
    setBusy(true)
    const { error } = await actAsExternalStart(supabase, { p_client: cl, p_company: id, p_type: type })
    setBusy(false)
    if (error) {
      setMsg(errMsg(error))
      return
    }
    window.location.href = '/home'
  }

  const picker = (
    <div
      onClick={() => setOpen(false)}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        zIndex: 2000,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: 'min(520px, 100vw)',
          height: '100%',
          background: C.surface,
          borderLeft: `1px solid ${C.border}`,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ padding: '18px 20px', borderBottom: `1px solid ${C.border}` }}>
          <div style={lab}>ACT AS · ON BEHALF</div>
          <div style={{ fontFamily: exo, fontSize: 18, fontWeight: 700, color: C.text, marginTop: 4 }}>
            {type === 'INT' ? 'Act as an internal user' : 'Act on behalf of an external organization'}
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6 }}>
            <span>
              {plat
                ? 'Choose the Portal Client you are working for (on behalf of its Logistics Manager), then one of its external organizations.'
                : "Only external organizations in your organization's data are listed."}
            </span>{' '}
            <span>Every step you do is recorded as done by you on their behalf.</span>
          </div>
          {plat && (
            <div style={{ marginTop: 12 }}>
              <div style={lab}>PORTAL CLIENT</div>
              <select
                aria-label="Portal Client"
                value={client}
                onChange={e => {
                  setClient(e.target.value)
                  setQ('')
                }}
                style={{
                  width: '100%',
                  marginTop: 4,
                  background: C.bg,
                  color: C.text,
                  border: `1px solid ${C.border}`,
                  borderRadius: 6,
                  padding: '7px 10px',
                  fontFamily: exo,
                  fontSize: 13,
                }}
              >
                {clients.map(c => (
                  <option key={c.client_id} value={c.client_id}>
                    {c.name}
                    {c.manager ? ` · ${c.manager}` : ''}
                  </option>
                ))}
              </select>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                {st.manager_client_id && st.manager_client_id === client ? (
                  <span style={{ ...lab, color: ACT_COLOR }}>
                    YOU ARE ACTING AS THIS CLIENT&apos;S LOGISTICS MANAGER
                  </span>
                ) : (
                  <Btn small color={ACT_COLOR} disabled={busy || !client} onClick={startManager}>
                    ACT AS ITS LOGISTICS MANAGER
                  </Btn>
                )}
                <span style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>{ACT_PICK}</span>
              </div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
            {types.map(t => (
              <Btn
                key={t}
                small
                variant={t === type ? undefined : 'ghost'}
                color={t === type ? ACT_COLOR : C.sec}
                onClick={() => {
                  setType(t)
                  setQ('')
                }}
              >
                {(ACT_TYPE[t] || t).toUpperCase()}
              </Btn>
            ))}
            {st.internal_ok && (
              <Btn
                small
                variant={type === 'INT' ? undefined : 'ghost'}
                color={type === 'INT' ? INT_COLOR : C.sec}
                onClick={() => {
                  setType('INT')
                  setQ('')
                }}
              >
                INTERNAL USER
              </Btn>
            )}
          </div>
          <div style={{ marginTop: 10 }}>
            <Input
              value={q}
              placeholder={ACT_SEARCH[type] || 'Search name or code'}
              onChange={e => setQ(e.target.value)}
            />
          </div>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {type === 'INT' ? (
            <InternalUserList q={q} currentId={st.internal_user_id} />
          ) : (
            <>
              {msg && <div style={{ fontFamily: exo, fontSize: 13, color: C.red, padding: 8 }}>{msg}</div>}
              {!msg && rows.length === 0 && (
                <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: 8 }}>
                  {ACT_NONE[type] || 'No external organizations found.'}
                </div>
              )}
              {rows.map(r => {
                const cur =
                  st.active &&
                  st.company_id === r.company_id &&
                  st.party_type === type &&
                  (!plat || st.client_id === client)
                return (
                  <div
                    key={r.company_id + r.prt_code}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      border: `1px solid ${cur ? ACT_COLOR : C.border}`,
                      borderRadius: 6,
                      padding: '8px 10px',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontFamily: exo,
                          fontSize: 14,
                          color: C.text,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={r.name}
                      >
                        {r.name}
                      </div>
                      <div style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
                        {r.prt_code}
                        {r.country ? ` · ${r.country}` : ''}
                      </div>
                    </div>
                    {cur ? (
                      <span style={{ ...lab, color: ACT_COLOR }}>CURRENT</span>
                    ) : (
                      <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <Btn small color={ACT_COLOR} disabled={busy} onClick={() => start(r.company_id)}>
                          ACT AS
                        </Btn>
                        {canExt && (
                          <Btn
                            small
                            variant="ghost"
                            color={ACT_COLOR}
                            disabled={busy}
                            onClick={() => startExternal(r.company_id)}
                          >
                            AS EXTERNAL ADMIN
                          </Btn>
                        )}
                      </span>
                    )}
                  </div>
                )
              })}
            </>
          )}
        </div>
        <div
          style={{
            padding: '12px 20px',
            borderTop: `1px solid ${C.border}`,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          {st.active ? (
            <Btn
              variant="ghost"
              color={C.red}
              disabled={busy}
              onClick={async () => {
                await stop()
                setOpen(false)
              }}
            >
              STOP ACTING
            </Btn>
          ) : (
            <span />
          )}
          <Btn variant="ghost" color={C.sec} onClick={() => setOpen(false)}>
            CLOSE
          </Btn>
        </div>
      </div>
    </div>
  )
  if (st.active && !st.as_admin)
    return (
      <>
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1800,
            background: C.surface,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 1,
              background: C.surface,
              borderBottom: `2px solid ${ACT_COLOR}`,
              padding: '14px 24px',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ ...lab, color: ACT_COLOR }}>
                <span>{ACT_PORTAL[st.party_type || ''] || 'EXTERNAL ORGANIZATION PORTAL'}</span> ·{' '}
                <span>YOU ARE ACTING ON THEIR BEHALF</span>
                {st.platform && st.client_name ? (
                  <>
                    {' '}
                    · <span>FOR</span> <span translate="no">{st.client_name.toUpperCase()}</span>
                  </>
                ) : null}
              </div>
              <div style={{ fontFamily: exo, fontSize: 20, fontWeight: 700, color: C.text, marginTop: 2 }}>
                {st.name}
                {st.prt_code ? (
                  <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, fontWeight: 400 }}>
                    {' '}
                    · {st.prt_code}
                  </span>
                ) : null}
              </div>
            </div>
            <Btn
              small
              variant="ghost"
              color={C.sec}
              disabled={busy}
              onClick={() => {
                setOpen(true)
                setMsg('')
              }}
            >
              SWITCH EXTERNAL ORGANIZATION
            </Btn>
            <Btn small color={C.red} disabled={busy} onClick={stop}>
              {st.manager_client_id ? 'STOP · BACK TO LOGISTICS MANAGER' : 'STOP · BACK TO MY PAGE'}
            </Btn>
          </div>
          <ActAsTasks header={false} />
        </div>
        {open && picker}
      </>
    )
  return (
    <>
      {st.active && st.as_admin && (
        <div
          className="byk-actbar"
          style={{
            position: 'fixed',
            top: 8,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1700,
            background: C.surface,
            border: `2px solid ${ACT_COLOR}`,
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
          <span className="byk-actbar-lab" style={{ ...lab, color: ACT_COLOR }}>
            ACTING AS EXTERNAL ADMIN
          </span>
          <span translate="no" style={{ fontFamily: exo, fontSize: 13, fontWeight: 700, color: C.text }}>
            {st.name}
            {st.prt_code ? (
              <span style={{ fontFamily: mono, fontSize: 11, fontWeight: 400, color: C.faint }}> · {st.prt_code}</span>
            ) : null}
            {st.client_name ? <span style={{ fontWeight: 400, color: C.sec }}> · {st.client_name}</span> : null}
          </span>
          <Btn small color={C.red} disabled={busy} onClick={stop}>
            STOP
          </Btn>
        </div>
      )}
      {st.internal_user_id && (
        <InternalBanner
          st={st}
          onSwitch={() => {
            setType('INT')
            setQ('')
            setOpen(true)
            setMsg('')
          }}
        />
      )}
      {st.manager_client_id && !st.internal_user_id && (
        <div
          className="byk-actbar"
          style={{
            position: 'fixed',
            top: 8,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1700,
            background: C.surface,
            border: `2px solid ${ACT_COLOR}`,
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
          <span className="byk-actbar-lab" style={{ ...lab, color: ACT_COLOR }}>
            ACTING AS LOGISTICS MANAGER
          </span>
          <span style={{ fontFamily: exo, fontSize: 13, fontWeight: 700, color: C.text }}>
            {st.manager_client_name}
            {st.manager_names ? <span style={{ fontWeight: 400, color: C.sec }}> · {st.manager_names}</span> : null}
          </span>
          <Btn
            small
            variant="ghost"
            color={C.sec}
            disabled={busy}
            onClick={() => {
              setOpen(true)
              setMsg('')
            }}
          >
            ACT AS EXTERNAL ORGANIZATION
          </Btn>
          <Btn small color={C.red} disabled={busy} onClick={stopManager}>
            STOP
          </Btn>
        </div>
      )}
      {open && picker}
    </>
  )
}
