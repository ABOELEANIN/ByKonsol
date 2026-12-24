'use client'

import { AppIcon } from '@/shared/ui/PageIcon'
import { useState, useCallback, useEffect, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { actAsSteps, actAsSetStep, upgradeStatus, upgradeRequest, upgradeRequests, upgradeDecide } from '../data/access'
import { unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { errMsg, mono, C, exo, Btn, Input } from '@/shared/ui/kit'
import { useActAs, ACT_EVENT, ACT_COLOR, ACT_TYPE, ACT_OPEN } from './actAsShared'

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
  const ask = useLatest()
  const load = useCallback(() => {
    const newest = ask()
    actAsSteps(supabase).then(({ data, error }) => {
      if (!newest()) return
      if (error) {
        setMsg({ t: errMsg(error), ok: false })
      } else setRows((data || []) as Row[])
    })
  }, [supabase, ask])
  useEffect(() => {
    load()
    const h = () => {
      // the steps of the organization acted for before must not stand under the name of the new one
      setRows(null)
      setMsg(null)
      load()
    }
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
              'Act on behalf of an external organization'
            )}
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6 }}>
            {st && !st.types.length
              ? 'Your role cannot act on behalf of external organizations.'
              : st?.active
                ? "Open steps this external organization must do on your organization's shipments. What you do here is recorded as done by you on their behalf."
                : 'Choose an external organization with ACT AS… beside SIGN OUT.'}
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
          !msg && <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>Loading…</div>
        ) : rows.length === 0 ? (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
            No open steps for this external organization right now.
          </div>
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
                            title="No external organization of this type is named on the shipment yet"
                          >
                            NO EXTERNAL ORGANIZATION NAMED YET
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
  if (!st || (!st.types.length && !st.internal_ok) || st.as_admin) return null
  return (
    <button
      type="button"
      title="Act on behalf of an external organization"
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
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        whiteSpace: 'nowrap',
      }}
    >
      <AppIcon name="act-as" size={compact ? 22 : 18} style={{ display: 'block' }} />
      {!compact && 'ACT AS'}
    </button>
  )
}

// UPGRADE TO PORTAL CUSTOMER (beside SIGN OUT): a partner's External Admin asks ByKonsol to make the company a Portal Customer.
type UpStatus = {
  can_request: boolean
  organization_name?: string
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
            : 'Ask ByKonsol to make your organization a Portal Customer'
        }
      >
        {compact ? '⇧' : pending ? 'UPGRADE REQUESTED' : 'UPGRADE TO PORTAL CUSTOMER'}
      </button>
      {open && (
        <div
          role="presentation"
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
            role="dialog"
            aria-modal="true"
            aria-label="UPGRADE TO PORTAL CUSTOMER"
            onKeyDown={e => e.key === 'Escape' && setOpen(false)}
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
              UPGRADE TO PORTAL CUSTOMER
            </div>
            <div style={{ fontFamily: exo, fontSize: 14, color: C.text, lineHeight: 1.5 }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{st.organization_name}</div>
              <div>
                Ask ByKonsol to make this organization a Portal Customer. As a Portal Customer you get a Logistics
                Manager, your own processes and your own external organizations.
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
  organization_id: string
  organization_name: string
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
    const answer = await upgradeRequests(supabase)
    if (answer.error) return setMsg(unread(answer))
    setRows(((answer.data as UpReq[]) || []).filter(r => r.status === 'pending'))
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
        ? 'Approved. The organization is now a Portal Customer. Open it below to assign its Logistics Manager.'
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
            <div style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600 }}>{r.organization_name}</div>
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
