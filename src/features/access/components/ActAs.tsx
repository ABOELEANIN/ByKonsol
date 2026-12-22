'use client'
// "Act as" (on behalf): Logistics Manager -> Customer/Vendor/LSP, Sales -> Customer, Purchasing -> Vendor, Logistics -> LSP.
// Only partners in the user's own company data; the database checks every call (fn_act_as_*).
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { usePathname, useRouter } from 'next/navigation'
import { Btn, C, Input, mono, exo, errMsg } from '@/shared/ui/kit'
import { InternalUserList, InternalBanner, INT_COLOR } from './InternalAs'
import {
  actAsClients,
  actAsCurrent,
  actAsExternalStart,
  actAsManagerStart,
  actAsManagerStop,
  actAsPartiesForV2,
  actAsPartiesV2,
  actAsSetStep,
  actAsStart,
  actAsStartFor,
  actAsSteps,
  actAsStop,
  upgradeDecide,
  upgradeRequest,
  upgradeRequests,
  upgradeStatus,
} from '../data/access'

type ActAsState = {
  manager_client_id?: string | null
  manager_client_name?: string | null
  manager_names?: string | null
  types: string[]
  active: boolean
  as_admin?: boolean
  platform?: boolean
  client_id?: string | null
  client_name?: string | null
  company_id?: string | null
  party_type?: string | null
  name?: string | null
  prt_code?: string | null
  started_at?: string | null
}
const ACT_TYPE: Record<string, string> = { CUS: 'Customer', VND: 'Vendor', LSP: 'LSP' }
const ACT_COLOR = '#F59E0B'
const ACT_SEARCH: Record<string, string> = {
  INT: 'Search name, username or department',
  CUS: 'Search customer name or code',
  VND: 'Search vendor name or code',
  LSP: 'Search LSP name or code',
}
const ACT_NONE: Record<string, string> = {
  CUS: 'No customer partners found.',
  VND: 'No vendor partners found.',
  LSP: 'No LSP partners found.',
}
const ACT_PORTAL: Record<string, string> = { CUS: 'CUSTOMER PORTAL', VND: 'VENDOR PORTAL', LSP: 'LSP PORTAL' }
const ACT_EVENT = 'bykonsol-act-as'
const ACT_OPEN = 'bykonsol-act-as-open'

function useActAs(): [ActAsState | null, () => void] {
  const [supabase] = useState(() => createClient())
  const [st, setSt] = useState<ActAsState | null>(null)
  const load = useCallback(() => {
    actAsCurrent(supabase).then(({ data, error }: any) => {
      if (!error && data) setSt(data as ActAsState)
    })
  }, [supabase])
  useEffect(() => {
    load()
    const h = () => load()
    window.addEventListener(ACT_EVENT, h)
    return () => window.removeEventListener(ACT_EVENT, h)
  }, [load])
  return [st, load]
}

const lab: CSSProperties = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' }

/** Pages whose company picker (?company=) opens on the client while acting as its Logistics Manager */
const SCOPED = ['/templates', '/admin/process-map', '/shipments', '/shipments/new', '/stakeholders']
/** The Portal Client a Portal Admin is acting for as its Logistics Manager ('' when not) */
export function useActingClient(): string {
  const [st] = useActAs()
  return st?.manager_client_id || ''
}

/** The "ACT AS" control shown on every page to users allowed to act on behalf of partners. */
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
      else if ((st as any)?.internal_ok) setType('INT')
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
      ).then(({ data, error }: any) => {
        if (error) {
          setMsg(errMsg(error))
          setRows([])
        } else {
          setRows(data || [])
          setMsg('')
        }
      })
    }, 250)
    return () => clearTimeout(t)
  }, [supabase, open, type, q, plat, client])
  useEffect(() => {
    if (!open || !plat || clients.length) return
    actAsClients(supabase).then(({ data }: any) => {
      const l = data || []
      setClients(l)
      setClient(c => c || st?.manager_client_id || st?.client_id || l[0]?.client_id || '')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, open, plat])
  useEffect(() => {
    const mc = st?.manager_client_id
    if (!mc || !SCOPED.includes(pathname || '')) return
    const u = new URLSearchParams(window.location.search)
    if (u.get('company')) return
    u.set('company', mc)
    router.replace(pathname + '?' + u.toString())
  }, [st?.manager_client_id, pathname, router])

  if (!st || (!types.length && !st.as_admin && !(st as any).internal_ok && !(st as any).internal_user_id)) return null
  const canExt = plat || !!st.manager_client_id || !!(st as any).ext_ok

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
            {type === 'INT' ? 'Act as an internal user' : 'Act on behalf of a partner'}
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6 }}>
            <span>
              {plat
                ? 'Choose the Portal Client you are working for (on behalf of its Logistics Manager), then one of its partners.'
                : "Only partners in your organization's data are listed."}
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
                <span style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>or pick one of its partners below</span>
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
            {(st as any).internal_ok && (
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
            <InternalUserList q={q} currentId={(st as any).internal_user_id} />
          ) : (
            <>
              {msg && <div style={{ fontFamily: exo, fontSize: 13, color: C.red, padding: 8 }}>{msg}</div>}
              {!msg && rows.length === 0 && (
                <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: 8 }}>
                  {ACT_NONE[type] || 'No partners found.'}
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
                <span>{ACT_PORTAL[st.party_type || ''] || 'PARTNER PORTAL'}</span> ·{' '}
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
              SWITCH PARTNER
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
      {(st as any).internal_user_id && (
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
      {st.manager_client_id && !(st as any).internal_user_id && (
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
            ACT AS PARTNER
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

type Row = {
  ss_id: string
  shipment_id: string
  reference: string
  description: string | null
  step_name: string
  phase_name: string | null
  status: string
  due_at: string | null
  kind: string | null
  party_named: boolean
}

/** Open steps of the partner being acted as, with START / COMPLETE / YES / NO (portal body). */
export function ActAsTasks({ header = true }: { header?: boolean }) {
  const [supabase] = useState(() => createClient())
  const [st] = useActAs()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ t: string; ok: boolean; d?: string } | null>(null)
  const load = useCallback(() => {
    actAsSteps(supabase).then(({ data, error }: any) => {
      if (error) {
        setMsg({ t: errMsg(error), ok: false })
        setRows([])
      } else setRows((data || []) as Row[])
    })
  }, [supabase])
  useEffect(() => {
    load()
    const h = () => load()
    window.addEventListener(ACT_EVENT, h)
    return () => window.removeEventListener(ACT_EVENT, h)
  }, [load])

  async function act(r: Row, status: string, outcome?: string) {
    setBusy(r.ss_id)
    setMsg(null)
    const { error } = await actAsSetStep(supabase, {
      p_ss: r.ss_id,
      p_status: status,
      p_outcome: outcome || null,
    })
    setBusy('')
    if (error) {
      setMsg({ t: errMsg(error), ok: false })
      return
    }
    setMsg({
      t: status === 'COMPLETED' ? 'Step completed on their behalf.' : 'Step started on their behalf.',
      d: `${r.step_name} · ${r.reference}`,
      ok: true,
    })
    load()
  }

  const lab: CSSProperties = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' }
  const th: CSSProperties = { ...lab, textAlign: 'left', padding: '8px 10px', borderBottom: `1px solid ${C.border}` }
  const td: CSSProperties = {
    fontFamily: exo,
    fontSize: 13,
    color: C.text,
    padding: '8px 10px',
    borderBottom: `1px solid ${C.border}`,
    verticalAlign: 'middle',
  }
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {header && (
        <div>
          <div style={lab}>ACT AS · ON BEHALF</div>
          <div style={{ fontFamily: exo, fontSize: 22, fontWeight: 700, color: C.text, marginTop: 4 }}>
            {st?.active ? (
              <>
                <span>Tasks of</span>{' '}
                <span translate="no" style={{ color: ACT_COLOR }}>
                  {st.name}
                </span>{' '}
                <span style={{ fontSize: 14, color: C.sec }}>
                  ({ACT_TYPE[st.party_type || ''] || st.party_type}
                  {st.prt_code ? ` · ${st.prt_code}` : ''})
                </span>
              </>
            ) : (
              'Act on behalf of a partner'
            )}
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6 }}>
            {st && !st.types.length
              ? 'Your role cannot act on behalf of partners.'
              : st?.active
                ? "Open steps this partner must do on your organization's shipments. What you do here is recorded as done by you on their behalf."
                : 'Choose a partner with ACT AS… beside SIGN OUT.'}
          </div>
        </div>
      )}
      {msg && (
        <div style={{ fontFamily: exo, fontSize: 13, color: msg.ok ? C.green : C.red }}>
          <span>{msg.t}</span>
          {msg.d ? <span translate="no"> {msg.d}</span> : null}
        </div>
      )}
      {st?.active &&
        (rows === null ? (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>Loading…</div>
        ) : rows.length === 0 ? (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No open steps for this partner right now.</div>
        ) : (
          <div style={{ overflowX: 'auto', border: `1px solid ${C.border}`, borderRadius: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>SHIPMENT</th>
                  <th style={th}>PHASE</th>
                  <th style={th}>STEP</th>
                  <th style={th}>STATUS</th>
                  <th style={th}>DUE</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const yn = r.kind === 'DECISION' || r.kind === 'APPROVAL'
                  const b = busy === r.ss_id
                  return (
                    <tr key={r.ss_id}>
                      <td style={td}>
                        <span style={{ color: C.text, fontFamily: mono, fontSize: 12 }} title={r.description || ''}>
                          {r.reference}
                        </span>
                        {!r.party_named && (
                          <div
                            style={{ ...lab, color: C.muted }}
                            title="No partner of this type is named on the shipment yet"
                          >
                            NO PARTNER NAMED YET
                          </div>
                        )}
                      </td>
                      <td style={td}>{r.phase_name || '—'}</td>
                      <td style={td}>{r.step_name}</td>
                      <td style={{ ...td, fontFamily: mono, fontSize: 11 }}>
                        {r.status === 'IN_PROGRESS' ? 'IN PROGRESS' : r.status}
                      </td>
                      <td style={{ ...td, fontFamily: mono, fontSize: 11 }}>
                        {r.due_at ? new Date(r.due_at).toLocaleDateString() : '—'}
                      </td>
                      <td style={{ ...td, whiteSpace: 'nowrap', textAlign: 'right' }}>
                        {r.status === 'PENDING' && (
                          <Btn small variant="ghost" color={C.sec} disabled={b} onClick={() => act(r, 'IN_PROGRESS')}>
                            START
                          </Btn>
                        )}{' '}
                        {yn ? (
                          <>
                            <Btn small color={C.green} disabled={b} onClick={() => act(r, 'COMPLETED', 'YES')}>
                              {r.kind === 'APPROVAL' ? 'APPROVE' : 'YES'}
                            </Btn>{' '}
                            <Btn small color={C.red} disabled={b} onClick={() => act(r, 'COMPLETED', 'NO')}>
                              {r.kind === 'APPROVAL' ? 'REJECT' : 'NO'}
                            </Btn>
                          </>
                        ) : (
                          <Btn small color={ACT_COLOR} disabled={b} onClick={() => act(r, 'COMPLETED')}>
                            COMPLETE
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
    </div>
  )
}

/** ACT AS button shown beside SIGN OUT in the sidebar (only to roles allowed to act on behalf). */
export function ActAsButton({ compact }: { compact?: boolean }) {
  const [st] = useActAs()
  if (!st || (!st.types.length && !(st as any).internal_ok) || st.as_admin) return null
  return (
    <button
      type="button"
      title="Act on behalf of a partner"
      onClick={() => window.dispatchEvent(new Event(ACT_OPEN))}
      style={{
        background: 'transparent',
        border: `1px solid ${ACT_COLOR}`,
        color: ACT_COLOR,
        borderRadius: 6,
        padding: compact ? '2px 6px' : '4px 10px',
        fontFamily: "'Poppins',sans-serif",
        fontSize: compact ? 13 : 12,
        letterSpacing: '0.03em',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {compact ? '⇄' : 'ACT AS'}
    </button>
  )
}

// UPGRADE TO CLIENT (beside SIGN OUT): a partner's External Admin asks ByKonsol to make the company a Portal Client.
type UpStatus = {
  can_request: boolean
  company_name?: string
  status?: string | null
  requested_at?: string | null
  decision_note?: string | null
}
export function UpgradeButton({ compact }: { compact?: boolean }) {
  const supabase = createClient()
  const [st, setSt] = useState<UpStatus | null>(null)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data } = await upgradeStatus(supabase)
    setSt((data as UpStatus) || null)
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  if (!st?.can_request) return null
  const pending = st.status === 'pending'
  const GREEN = '#10B981'
  async function send() {
    setBusy(true)
    setErr('')
    const { error } = await upgradeRequest(supabase, { p_note: note || null })
    setBusy(false)
    if (error) {
      setErr(errMsg(error))
      return
    }
    setOpen(false)
    setNote('')
    load()
  }
  const btn: CSSProperties = {
    background: 'transparent',
    border: `1px solid ${pending ? 'var(--byk-dim2)' : GREEN}`,
    color: pending ? C.muted : GREEN,
    borderRadius: 6,
    padding: compact ? '2px 6px' : '4px 10px',
    fontFamily: "'Poppins',sans-serif",
    fontSize: compact ? 13 : 12,
    letterSpacing: '0.03em',
    cursor: pending ? 'default' : 'pointer',
    whiteSpace: 'nowrap',
  }
  return (
    <>
      <button
        type="button"
        style={btn}
        onClick={() => {
          if (!pending) setOpen(true)
        }}
        title={
          pending
            ? 'Upgrade requested. Waiting for ByKonsol approval'
            : 'Ask ByKonsol to make your organization a Portal Client'
        }
      >
        {compact ? '⇧' : pending ? 'UPGRADE REQUESTED' : 'UPGRADE TO CLIENT'}
      </button>
      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.45)',
            zIndex: 200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: C.surface,
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              padding: 22,
              width: 'min(440px, 92vw)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontFamily: mono, fontSize: 12, color: GREEN, letterSpacing: '0.05em' }}>
              UPGRADE TO CLIENT
            </div>
            <div style={{ fontFamily: exo, fontSize: 14, color: C.text, lineHeight: 1.5 }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{st.company_name}</div>
              <div>
                Ask ByKonsol to make this organization a Portal Client. As a client you get a Logistics Manager, your
                own processes and your own partners.
              </div>
            </div>
            {st.status === 'rejected' && (
              <div style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>
                <div>Your last request was not approved</div>
                {st.decision_note && <div>{st.decision_note}</div>}
              </div>
            )}
            <Input value={note} onChange={e => setNote(e.target.value)} placeholder="Message to ByKonsol (optional)" />
            {err && <div style={{ fontFamily: mono, fontSize: 12, color: C.red }}>{err}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Btn variant="ghost" color={C.muted} onClick={() => setOpen(false)}>
                CANCEL
              </Btn>
              <Btn color={GREEN} disabled={busy} onClick={send}>
                {busy ? 'SENDING…' : 'SEND REQUEST'}
              </Btn>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// Platform > Organizations: open upgrade requests for Portal Admins / Super Admin to approve or reject.
type UpReq = {
  id: string
  company_id: string
  company_name: string
  tax_id: string
  country_code: string | null
  requested_by_name: string
  requested_at: string
  note: string | null
  status: string
}
export function UpgradeRequests({ onChanged }: { onChanged?: () => void }) {
  const supabase = createClient()
  const [rows, setRows] = useState<UpReq[]>([])
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const load = useCallback(async () => {
    const { data } = await upgradeRequests(supabase)
    setRows(((data as UpReq[]) || []).filter(r => r.status === 'pending'))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  async function decide(r: UpReq, approve: boolean) {
    setBusy(r.id)
    setMsg('')
    const { error } = await upgradeDecide(supabase, { p_id: r.id, p_approve: approve, p_note: null })
    setBusy('')
    if (error) {
      setMsg(errMsg(error))
      return
    }
    setMsg(
      approve
        ? 'Approved. The organization is now a Portal Client. Open it below to assign its Logistics Manager.'
        : 'Request rejected',
    )
    load()
    onChanged?.()
  }
  if (!rows.length && !msg) return null
  return (
    <div
      style={{
        border: '1px solid #10B981',
        borderRadius: 10,
        padding: '12px 16px',
        marginBottom: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ fontFamily: mono, fontSize: 12, color: '#10B981', letterSpacing: '0.05em' }}>
        UPGRADE REQUESTS · {rows.length}
      </div>
      {msg && <div style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>{msg}</div>}
      {rows.map(r => (
        <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600 }}>{r.company_name}</div>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>
              TAX ID {r.tax_id} · {r.country_code || '—'} · {r.requested_by_name} ·{' '}
              {new Date(r.requested_at).toLocaleString()}
            </div>
            {r.note && <div style={{ fontFamily: exo, fontSize: 13, color: C.text, marginTop: 2 }}>“{r.note}”</div>}
          </div>
          <Btn small color="#10B981" disabled={busy === r.id} onClick={() => decide(r, true)}>
            APPROVE
          </Btn>
          <Btn small variant="ghost" color={C.red} disabled={busy === r.id} onClick={() => decide(r, false)}>
            REJECT
          </Btn>
        </div>
      ))}
    </div>
  )
}
