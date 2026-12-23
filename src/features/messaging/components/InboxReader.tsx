'use client'
import type { InboxM } from './useInbox'
import { ownerKey } from '../lib/inbox'
import { chip, iconBtn } from './inboxStyles'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { formatSize } from '@/shared/lib/format'
import { agentState, intentText, Body } from './InboxClientParts'

export default function InboxReader({ m }: { m: InboxM }) {
  const {
    agents,
    pending,
    refs,
    busy,
    shipLinks,
    shipPick,
    setShipPick,
    open,
    setOpen,
    msgs,
    folders,
    download,
    startReply,
    moveThread,
    archive,
    takeOver,
    decide,
    linkShipment,
    unlinkShipment,
  } = m
  return (
    <>
      {open && (
        <div
          style={{
            border: `1px solid ${C.border}`,
            borderRadius: 10,
            background: C.surface,
            padding: 16,
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 10,
              alignItems: 'flex-start',
              marginBottom: 12,
            }}
          >
            <h2 style={{ margin: 0, fontFamily: exo, fontSize: 17, color: C.text }}>
              {open.subject || '(no subject)'}
            </h2>
            <div style={{ display: 'flex', gap: 6, flex: 'none' }}>
              <Btn small onClick={() => startReply('reply')}>
                Reply
              </Btn>
              <Btn small variant="ghost" onClick={() => startReply('reply_all')}>
                Reply all
              </Btn>
              <Btn small variant="ghost" onClick={() => startReply('forward')}>
                Forward
              </Btn>
              {(() => {
                const opts = folders.filter(f => ownerKey(f) === ownerKey(open))
                return (
                  <select
                    aria-label="Move to folder"
                    value={open.folder_id || ''}
                    onChange={e => moveThread(open.id, e.target.value || null)}
                    style={{
                      background: C.bg,
                      border: `1px solid ${C.border}`,
                      borderRadius: 6,
                      padding: '4px 6px',
                      color: C.text,
                      fontFamily: exo,
                      fontSize: 13,
                    }}
                  >
                    <option value="">{open.folder_id ? 'Move to Inbox' : 'In Inbox'}</option>
                    {opts.map(f => (
                      <option key={f.id} value={f.id}>
                        {open.folder_id === f.id ? `In ${f.name}` : `Move to ${f.name}`}
                      </option>
                    ))}
                  </select>
                )
              })()}
              <Btn small variant="ghost" onClick={() => setShipPick(p => (p ? null : { q: '', found: [] }))}>
                Link to shipment
              </Btn>
              <Btn small variant="ghost" onClick={() => archive(open)}>
                Archive
              </Btn>
              <Btn small variant="ghost" onClick={() => setOpen(null)}>
                Close
              </Btn>
            </div>
          </div>
          {(shipLinks.length > 0 || shipPick) && (
            <div
              style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                alignItems: 'center',
                marginBottom: 10,
                fontFamily: exo,
                fontSize: 13,
                color: C.sec,
              }}
            >
              {shipLinks.length > 0 && (
                <span title="The whole conversation is linked: earlier and later emails follow automatically. You can link it to several shipments.">
                  Linked to
                </span>
              )}
              {shipLinks.map(l => (
                <span
                  key={l.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    border: `1px solid ${C.border}`,
                    borderRadius: 6,
                    padding: '2px 4px 2px 8px',
                  }}
                >
                  <a href={`/shipments/${l.shipment_id}`} style={{ color: C.blue, fontFamily: mono, fontSize: 13 }}>
                    🔗 {l.reference}
                  </a>
                  {l.via_link_id && (
                    <span
                      title="Linked automatically: same email conversation"
                      style={{ fontFamily: mono, fontSize: 11, color: C.faint }}
                    >
                      AUTO
                    </span>
                  )}
                  {(!l.linked_by_agent_id || !!l.via_link_id) && (
                    <button
                      title="Unlink from the whole conversation"
                      onClick={() => unlinkShipment(l.id)}
                      style={iconBtn}
                    >
                      ✕
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
          {shipPick && (
            <div
              style={{
                border: `1px solid ${C.blue}`,
                borderRadius: 8,
                padding: 10,
                marginBottom: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <input
                autoFocus
                value={shipPick.q}
                onChange={e => setShipPick({ ...shipPick, q: e.target.value })}
                placeholder="Find a shipment by reference or counterparty"
                onKeyDown={e => {
                  if (e.key === 'Escape') setShipPick(null)
                }}
                style={{
                  background: 'transparent',
                  border: `1px solid ${C.border}`,
                  borderRadius: 6,
                  padding: '6px 10px',
                  color: C.text,
                  fontFamily: exo,
                  fontSize: 14,
                }}
              />
              {shipPick.found
                .filter(f => !shipLinks.some(l => l.shipment_id === f.id))
                .map(f => (
                  <button
                    key={f.id}
                    onClick={() => linkShipment(f.id)}
                    style={{
                      textAlign: 'left',
                      background: 'transparent',
                      border: `1px solid ${C.border}`,
                      borderRadius: 6,
                      padding: '6px 10px',
                      cursor: 'pointer',
                      color: C.text,
                      fontFamily: exo,
                      fontSize: 14,
                    }}
                  >
                    <span style={{ fontFamily: mono, fontSize: 13 }}>
                      {f.module_code} {f.reference || f.id.slice(0, 8).toUpperCase()}
                    </span>
                    {f.counterparty_name && <span style={{ color: C.faint }}> · {f.counterparty_name}</span>}
                  </button>
                ))}
              {!shipPick.found.length && (
                <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>No shipments match.</div>
              )}
              <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
                The whole conversation is linked: earlier and later emails follow automatically. You can link it to
                several shipments.
              </div>
            </div>
          )}
          {(() => {
            const a = agents.get(open.id)
            if (!a) return null
            const st = agentState(a),
              pd = pending.get(a.id)
            const canTake = !['action_taken', 'taken_over'].includes(a.status)
            return (
              <div
                style={{
                  border: `1px solid ${st.you ? C.amber : C.border}`,
                  background: st.you ? 'rgba(251,191,36,0.08)' : 'rgba(168,85,247,0.06)',
                  borderRadius: 8,
                  padding: '10px 12px',
                  marginBottom: 12,
                  fontFamily: exo,
                  fontSize: 14,
                  color: C.text,
                }}
              >
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em', color: st.color }}>
                    {st.icon} {st.label}
                  </span>
                  <span style={{ flex: 1, minWidth: 180, color: C.sec }}>
                    The ByKonsol AI started this email to ask for{' '}
                    <b style={{ color: C.text }}>{intentText(a.intent)}</b>
                    {a.shipment_id && (
                      <>
                        {' '}
                        on shipment{' '}
                        <a href={`/shipments/${a.shipment_id}`} style={{ color: C.blue }}>
                          {refs.get(a.shipment_id) || 'open'}
                        </a>
                      </>
                    )}
                    .
                    {a.status === 'awaiting_reply' && a.expires_at && (
                      <>
                        {' '}
                        If nobody answers by{' '}
                        {new Date(a.expires_at).toLocaleString([], {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        , it comes back to your team.
                      </>
                    )}
                    {a.follow_up_count > 0 && (
                      <>
                        {' '}
                        {a.follow_up_count} follow-up{a.follow_up_count > 1 ? 's' : ''} sent.
                      </>
                    )}
                  </span>
                  {canTake && (
                    <Btn
                      small
                      color={st.you ? C.amber : undefined}
                      variant={st.you ? undefined : 'ghost'}
                      disabled={busy === a.id}
                      onClick={() => takeOver(a)}
                    >
                      {busy === a.id ? 'Taking over…' : 'Take over'}
                    </Btn>
                  )}
                  {st.you && (
                    <Btn small onClick={() => startReply('reply')}>
                      Reply now
                    </Btn>
                  )}
                </div>
                {st.you && a.escalation_reason && (
                  <div style={{ marginTop: 6, color: C.sec }}>Why it came to you: {a.escalation_reason}</div>
                )}
                {a.reply_parsed?.summary && (
                  <div style={{ marginTop: 6, color: C.sec }}>
                    What the AI understood from the reply: {a.reply_parsed.summary}
                  </div>
                )}
                {a.status === 'taken_over' && (
                  <div style={{ marginTop: 6, color: C.sec }}>
                    A person took this over
                    {a.taken_over_at ? ` on ${new Date(a.taken_over_at).toLocaleDateString()}` : ''}. The AI no longer
                    follows up.
                  </div>
                )}
                {pd && (
                  <div style={{ marginTop: 10, borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
                    <div style={{ color: C.text, fontWeight: 600, marginBottom: 6 }}>
                      The AI wants to send a follow-up less than 24 hours after its last email. Send it?
                    </div>
                    <Body
                      m={{
                        id: pd.id,
                        from_address: '',
                        from_name: null,
                        to_addresses: null,
                        cc_addresses: null,
                        subject: pd.subject,
                        body_html: pd.body_html,
                        body_text: null,
                        sent_at: null,
                        is_sent: false,
                        sent_by_agent: true,
                        message_id_header: null,
                        attachments: null,
                      }}
                    />
                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      <Btn small disabled={busy === pd.id} onClick={() => decide(pd, true)}>
                        Send follow-up
                      </Btn>
                      <Btn small variant="ghost" disabled={busy === pd.id} onClick={() => decide(pd, false)}>
                        Don’t send
                      </Btn>
                    </div>
                  </div>
                )}
              </div>
            )
          })()}
          {!msgs.length && <div style={{ color: C.faint, fontFamily: mono, fontSize: 13 }}>Loading…</div>}
          {msgs.map(m => (
            <div key={m.id} style={{ borderTop: `1px solid ${C.border}`, padding: '12px 0' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 8,
                  fontFamily: exo,
                  fontSize: 14,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ color: C.text, fontWeight: 600 }}>
                    {m.from_name ? `${m.from_name} ` : ''}
                    <span style={{ color: C.sec, fontWeight: 400 }}>&lt;{m.from_address}&gt;</span>
                    {m.is_sent && (
                      <span style={{ marginLeft: 8, fontFamily: mono, fontSize: 12, color: C.green }}>
                        {m.sent_by_agent ? '🤖 SENT BY AGENT' : 'SENT'}
                      </span>
                    )}
                  </div>
                  <div style={{ color: C.faint, fontSize: 13 }}>
                    To: {(m.to_addresses || []).join(', ')}
                    {m.cc_addresses?.length ? ` · Cc: ${m.cc_addresses.join(', ')}` : ''}
                  </div>
                </div>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, flex: 'none' }}>
                  {m.sent_at ? new Date(m.sent_at).toLocaleString() : ''}
                </div>
              </div>
              {m.sent_by_agent && (
                <div style={{ fontFamily: exo, fontSize: 13, color: C.purple, margin: '0 0 6px' }}>
                  🤖 Written and sent by the ByKonsol AI
                </div>
              )}
              <Body m={m} />
              {!!m.attachments?.length && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                  {m.attachments.map((a, i) => (
                    <button
                      key={i}
                      onClick={() => download(a)}
                      style={{ ...chip(false), fontFamily: exo, fontSize: 13, letterSpacing: 0 }}
                    >
                      📎 {a.name} · {formatSize(a.size)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
