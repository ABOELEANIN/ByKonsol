'use client'
import type { InboxM } from './useInbox'
import { boxOfThread, ownerKey } from '../lib/inbox'
import { C, exo, mono } from '@/shared/ui/kit'
import { agentState, when } from './InboxClientParts'

export default function InboxList({ m }: { m: InboxM }) {
  const {
    scope,
    filter,
    agents,
    pending,
    refs,
    folder,
    loading,
    q,
    open,
    folders,
    setDropOn,
    setDragging,
    openThread,
    shown,
  } = m
  return (
    <>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', background: C.surface }}>
        {loading ? (
          <div style={{ padding: 20, color: C.faint, fontFamily: mono, fontSize: 13 }}>Loading…</div>
        ) : !shown.length ? (
          <div style={{ padding: 20, color: C.sec, fontFamily: exo, fontSize: 14 }}>
            {q
              ? 'Nothing matches that search.'
              : folder === 'sent'
                ? 'Nothing sent yet. Emails you send from ByKonsol or Gmail appear here.'
                : folder === 'inbox'
                  ? filter !== 'all'
                    ? 'Nothing matches this filter.'
                    : 'No emails in the last 30 days.'
                  : 'This folder is empty. Drag emails here from the Inbox.'}
          </div>
        ) : (
          shown.map(t => {
            const b = boxOfThread(m.boxes, t)
            const ag = agents.get(t.id),
              st = ag ? agentState(ag) : null,
              pd = ag ? pending.get(ag.id) : undefined
            return (
              <button
                key={t.id}
                onClick={() => openThread(t)}
                draggable
                onDragStart={e => {
                  e.dataTransfer.setData('text/x-byk-thread', t.id)
                  e.dataTransfer.effectAllowed = 'move'
                  setDragging(ownerKey(t))
                }}
                onDragEnd={() => {
                  setDragging(null)
                  setDropOn(null)
                }}
                title="Drag onto a folder to move it"
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '11px 14px',
                  cursor: 'grab',
                  background:
                    open?.id === t.id ? 'rgba(56,189,248,0.08)' : st?.you ? 'rgba(251,191,36,0.07)' : 'transparent',
                  border: 0,
                  borderBottom: `1px solid ${C.border}`,
                  borderLeft: `3px solid ${st?.you || pd ? C.amber : 'transparent'}`,
                  color: C.text,
                }}
              >
                <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                  {!t.is_read && (
                    <span style={{ width: 7, height: 7, borderRadius: 7, background: C.blue, flex: 'none' }} />
                  )}
                  <span
                    style={{
                      fontFamily: exo,
                      fontSize: 14,
                      fontWeight: t.is_read ? 400 : 700,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                    }}
                  >
                    {t.from_address || '—'}
                  </span>
                  <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, flex: 'none' }}>
                    {when(t.last_message_at)}
                  </span>
                </div>
                <div
                  style={{
                    fontFamily: exo,
                    fontSize: 14,
                    fontWeight: t.is_read ? 400 : 600,
                    marginTop: 2,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {t.subject || '(no subject)'}
                  {t.message_count > 1 && <span style={{ color: C.faint, fontWeight: 400 }}> ({t.message_count})</span>}
                </div>
                <div
                  style={{
                    fontFamily: exo,
                    fontSize: 13,
                    color: C.sec,
                    marginTop: 2,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {t.has_attachments && '📎 '}
                  {t.snippet}
                </div>
                {st && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 5 }}>
                    <span
                      style={{
                        fontFamily: mono,
                        fontSize: 12,
                        letterSpacing: '0.03em',
                        color: st.color,
                        border: `1px solid ${st.color}`,
                        borderRadius: 4,
                        padding: '1px 6px',
                      }}
                    >
                      {st.icon} {st.label}
                    </span>
                    {pd && (
                      <span
                        style={{
                          fontFamily: mono,
                          fontSize: 12,
                          letterSpacing: '0.03em',
                          color: C.amber,
                          border: `1px solid ${C.amber}`,
                          borderRadius: 4,
                          padding: '1px 6px',
                        }}
                      >
                        FOLLOW-UP NEEDS OK
                      </span>
                    )}
                    {ag?.shipment_id && (
                      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, padding: '2px 0' }}>
                        🔗 {refs.get(ag.shipment_id) || 'SHIPMENT'}
                      </span>
                    )}
                  </div>
                )}
                {(scope === 'all' && b) || (folder === 'sent' && t.folder_id) ? (
                  <div
                    style={{
                      fontFamily: mono,
                      fontSize: 12,
                      color: C.faint,
                      marginTop: 4,
                      letterSpacing: '0.03em',
                    }}
                  >
                    {scope === 'all' && b
                      ? b.kind === 'personal'
                        ? 'MY EMAIL'
                        : (b.function_name || b.email_address).toUpperCase()
                      : ''}
                    {folder === 'sent' && t.folder_id
                      ? `${scope === 'all' && b ? ' · ' : ''}📁 ${(folders.find(f => f.id === t.folder_id)?.name || '').toUpperCase()}`
                      : ''}
                  </div>
                ) : null}
              </button>
            )
          })
        )}
      </div>
    </>
  )
}
