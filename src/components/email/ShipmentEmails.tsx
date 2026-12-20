'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Btn, C, exo, mono, useToast, errMsg } from '@/components/ui/kit'
import { CollapseCard } from '@/components/ui/Collapse'

type T = {
  id: string
  subject: string | null
  from_address: string | null
  last_message_at: string | null
  message_count: number
  user_mailbox_id: string | null
  is_read: boolean
}
type Link = {
  id: string
  thread_id: string
  linked_at: string
  linked_by_agent_id: string | null
  linked_by_user_id: string | null
  via_link_id: string | null
}
type Agent = { id: string; thread_id: string; status: string; intent: string | null; escalation_reason: string | null }

const CHIP: Record<string, { icon: string; label: string; color: string }> = {
  awaiting_reply: { icon: '⏳', label: 'WAITING FOR REPLY', color: C.blue },
  reply_received: { icon: '🤖', label: 'REPLY BEING READ', color: C.purple },
  action_taken: { icon: '🤖', label: 'DONE BY AI', color: C.green },
  escalated: { icon: '⚠️', label: 'NEEDS A PERSON', color: C.amber },
  expired: { icon: '⚠️', label: 'NO REPLY', color: C.amber },
  taken_over: { icon: '👤', label: 'TAKEN OVER', color: C.sec },
}
const when = (s: string | null) =>
  s ? new Date(s).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

/** Every email linked to one shipment, with the AI's status for emails it started. */
export default function ShipmentEmails({ shipmentId, companyId }: { shipmentId: string; companyId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const { flash, node } = useToast()
  const [links, setLinks] = useState<Link[]>([])
  const [threads, setThreads] = useState<Map<string, T>>(new Map())
  const [agents, setAgents] = useState<Map<string, Agent>>(new Map())
  const [loading, setLoading] = useState(true)
  const [picking, setPicking] = useState(false)
  const [q, setQ] = useState('')
  const [found, setFound] = useState<T[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [me, setMe] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [{ data: l }, { data: a }, { data: u }] = await Promise.all([
      supabase
        .from('shipment_email_links')
        .select('id,thread_id,linked_at,linked_by_agent_id,linked_by_user_id,via_link_id')
        .eq('shipment_id', shipmentId)
        .order('linked_at', { ascending: false }),
      supabase
        .from('agent_email_threads')
        .select('id,thread_id,status,intent,escalation_reason')
        .eq('shipment_id', shipmentId),
      supabase.auth.getUser(),
    ])
    setMe(u.user?.id || null)
    const ls = (l || []) as Link[]
    setLinks(ls)
    setAgents(new Map(((a || []) as Agent[]).map(x => [x.thread_id, x])))
    const ids = Array.from(new Set([...ls.map(x => x.thread_id), ...((a || []) as Agent[]).map(x => x.thread_id)]))
    if (ids.length) {
      const { data: t } = await supabase
        .from('email_threads')
        .select('id,subject,from_address,last_message_at,message_count,user_mailbox_id,is_read')
        .in('id', ids)
      setThreads(new Map(((t || []) as T[]).map(x => [x.id, x])))
    } else setThreads(new Map())
    setLoading(false)
  }, [supabase, shipmentId])
  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!picking) return
    const h = setTimeout(async () => {
      let qq = supabase
        .from('email_threads')
        .select('id,subject,from_address,last_message_at,message_count,user_mailbox_id,is_read')
        .order('last_message_at', { ascending: false })
        .limit(15)
      const s = q.trim().replace(/[%,()]/g, ' ')
      if (s) qq = qq.or(`subject.ilike.%${s}%,from_address.ilike.%${s}%`)
      const { data } = await qq
      setFound((data || []) as T[])
    }, 250)
    return () => clearTimeout(h)
  }, [picking, q, supabase])

  const link = async (t: T) => {
    setBusy(t.id)
    void companyId
    void me
    const { error } = await supabase.rpc('fn_email_link_shipments', { p_thread: t.id, p_shipments: [shipmentId] })
    setBusy(null)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash('Linked. Every earlier and later email of this conversation is linked too', true)
    setPicking(false)
    setQ('')
    load()
  }
  const unlink = async (l: Link) => {
    setBusy(l.id)
    const { error, data: count } = await supabase.rpc('fn_email_unlink_shipment', {
      p_thread: l.thread_id,
      p_shipment: shipmentId,
    })
    setBusy(null)
    if (error || !count) {
      flash(error ? errMsg(error) : 'Only the person who linked it, or an admin, can unlink this email', false)
      return
    }
    flash('Unlinked. The email stays in the Inbox', true)
    load()
  }
  const intervene = async (a: Agent) => {
    setBusy(a.id)
    const { error } = await supabase.rpc('fn_agent_email_take_over', { p_agent_thread: a.id })
    setBusy(null)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    router.push(`/inbox?thread=${a.thread_id}`)
  }

  const rows = Array.from(new Set([...links.map(l => l.thread_id), ...Array.from(agents.keys())]))
    .map(id => ({ id, t: threads.get(id), l: links.find(x => x.thread_id === id), a: agents.get(id) }))
    .filter(r => r.t) // emails the viewer may not see (someone's personal mailbox) are left out
    .sort((x, y) => (y.t!.last_message_at || '').localeCompare(x.t!.last_message_at || ''))
  const attention = rows.filter(r => r.a && ['escalated', 'expired'].includes(r.a.status)).length

  return (
    <CollapseCard
      id="shipment-emails"
      style={{ padding: '20px 24px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 12 }}
      header={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
          <span
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
            }}
          >
            EMAILS
          </span>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{loading ? '' : rows.length}</span>
          {attention > 0 && (
            <span
              style={{
                fontFamily: mono,
                fontSize: 12,
                color: C.amber,
                border: `1px solid ${C.amber}`,
                borderRadius: 4,
                padding: '1px 6px',
              }}
            >
              ⚠️ {attention} NEED A PERSON
            </span>
          )}
        </div>
      }
    >
      {node}
      {loading ? (
        <div style={{ fontFamily: mono, fontSize: 13, color: C.faint }}>Loading…</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {!rows.length && (
            <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, padding: '4px 0 10px' }}>
              No emails linked yet. Link one from here or from the Inbox; the whole conversation follows (earlier and
              later emails), and emails the AI sends for this shipment appear here by themselves.
            </div>
          )}
          {rows.map(({ id, t, l, a }) => {
            const chip = a ? CHIP[a.status] || { icon: '🤖', label: a.status.toUpperCase(), color: C.sec } : null
            const live = a && !['action_taken', 'taken_over'].includes(a.status)
            return (
              <div
                key={id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 0',
                  borderTop: `1px solid ${C.border}`,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: 1, minWidth: 220 }}>
                  <a
                    href={`/inbox?thread=${id}`}
                    style={{
                      fontFamily: exo,
                      fontSize: 14,
                      fontWeight: t!.is_read ? 500 : 700,
                      color: C.text,
                      textDecoration: 'none',
                    }}
                  >
                    {t!.subject || '(no subject)'}
                    {t!.message_count > 1 && (
                      <span style={{ color: C.faint, fontWeight: 400 }}> ({t!.message_count})</span>
                    )}
                  </a>
                  <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 2 }}>
                    {t!.from_address} · {when(t!.last_message_at)}
                    {t!.user_mailbox_id ? ' · personal mailbox' : ''}
                    {l ? (
                      l.via_link_id ? (
                        <span title="Linked automatically: same email conversation">
                          {' '}
                          · linked automatically (same conversation)
                        </span>
                      ) : l.linked_by_agent_id ? (
                        ' · linked by AI'
                      ) : (
                        ''
                      )
                    ) : (
                      ''
                    )}
                  </div>
                  {a?.escalation_reason && ['escalated', 'expired'].includes(a.status) && (
                    <div style={{ fontFamily: exo, fontSize: 13, color: C.amber, marginTop: 2 }}>
                      {a.escalation_reason}
                    </div>
                  )}
                </div>
                {chip && (
                  <span
                    style={{
                      fontFamily: mono,
                      fontSize: 12,
                      letterSpacing: '0.03em',
                      color: chip.color,
                      border: `1px solid ${chip.color}`,
                      borderRadius: 4,
                      padding: '2px 7px',
                    }}
                  >
                    {chip.icon} {chip.label}
                  </span>
                )}
                <div style={{ display: 'flex', gap: 6 }}>
                  {live && (
                    <Btn
                      small
                      color={['escalated', 'expired'].includes(a!.status) ? C.amber : undefined}
                      disabled={busy === a!.id}
                      onClick={() => intervene(a!)}
                      title="Stop the AI and handle this email yourself"
                    >
                      {busy === a!.id ? '…' : 'Intervene'}
                    </Btn>
                  )}
                  <a
                    href={`/inbox?thread=${id}`}
                    style={{ fontFamily: exo, fontSize: 13, color: C.blue, padding: '5px 6px' }}
                  >
                    Open
                  </a>
                  {l && (!l.linked_by_agent_id || !!l.via_link_id) && (
                    <Btn
                      small
                      variant="ghost"
                      disabled={busy === l.id}
                      onClick={() => unlink(l)}
                      title="Unlink from the whole conversation"
                    >
                      Unlink
                    </Btn>
                  )}
                </div>
              </div>
            )
          })}
          <div style={{ borderTop: rows.length ? `1px solid ${C.border}` : undefined, paddingTop: 10 }}>
            {!picking ? (
              <Btn small variant="ghost" onClick={() => setPicking(true)}>
                + Link another email
              </Btn>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    autoFocus
                    value={q}
                    onChange={e => setQ(e.target.value)}
                    placeholder="Search your emails by subject or sender"
                    onKeyDown={e => {
                      if (e.key === 'Escape') setPicking(false)
                    }}
                    style={{
                      flex: 1,
                      background: 'transparent',
                      border: `1px solid ${C.border}`,
                      borderRadius: 6,
                      padding: '6px 10px',
                      color: C.text,
                      fontFamily: exo,
                      fontSize: 14,
                    }}
                  />
                  <Btn
                    small
                    variant="ghost"
                    onClick={() => {
                      setPicking(false)
                      setQ('')
                    }}
                  >
                    Cancel
                  </Btn>
                </div>
                {found
                  .filter(f => !rows.some(r => r.id === f.id))
                  .map(f => (
                    <button
                      key={f.id}
                      disabled={busy === f.id}
                      onClick={() => link(f)}
                      style={{
                        textAlign: 'left',
                        background: 'transparent',
                        border: `1px solid ${C.border}`,
                        borderRadius: 6,
                        padding: '7px 10px',
                        cursor: 'pointer',
                        color: C.text,
                        fontFamily: exo,
                        fontSize: 14,
                      }}
                    >
                      {f.subject || '(no subject)'}{' '}
                      <span style={{ color: C.faint, fontSize: 13 }}>
                        · {f.from_address} · {when(f.last_message_at)}
                      </span>
                    </button>
                  ))}
                {!found.length && <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No emails match.</div>}
              </div>
            )}
          </div>
        </div>
      )}
    </CollapseCard>
  )
}
