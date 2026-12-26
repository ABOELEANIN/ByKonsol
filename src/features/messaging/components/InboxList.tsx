'use client'
import type { ReactNode } from 'react'
import type { InboxM } from './useInbox'
import { type Agent, boxOfThread, emptyText, ownerKey } from '../lib/inbox'
import { C, exo, mono } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { agentState, when } from './InboxClientParts'
import { Sign } from '@/shared/ui/Sign'

type Thread = InboxM['shown'][number]
const oneLine = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
const small = { fontFamily: mono, fontSize: 12 } as const

const Tag = ({ color, children }: { color: string; children: ReactNode }) => (
  <span
    style={{
      ...small,
      letterSpacing: '0.03em',
      color,
      border: `1px solid ${color}`,
      borderRadius: 4,
      padding: '1px 6px',
    }}
  >
    {children}
  </span>
)

/** What the AI agent of this conversation is doing, and the shipment it is about. */
function AgentLine({ m, agent }: { m: InboxM; agent: Agent }) {
  const st = agentState(agent)
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 5 }}>
      <Tag color={st.color}>
        <Sign name={st.icon} /> {st.label}
      </Tag>
      {m.pending.get(agent.id) && <Tag color={C.amber}>FOLLOW-UP NEEDS OK</Tag>}
      {agent.shipment_id && (
        <span style={{ ...small, color: C.faint, padding: '2px 0' }}>
          <Sign name="hyperlink" /> {m.refs.get(agent.shipment_id) || 'SHIPMENT'}
        </span>
      )}
    </div>
  )
}

/** In which mailbox and folder the conversation is, where the list shows more than one. */
function placeOf({ scope, boxes, folder, folders }: InboxM, t: Thread) {
  const b = scope === 'all' ? boxOfThread(boxes, t) : undefined
  const mailbox = b && (b.kind === 'personal' ? 'MY EMAIL' : (b.function_name || b.email_address).toUpperCase())
  const kept = folder === 'sent' && t.folder_id
  if (!kept) return mailbox
  return (
    <>
      {mailbox && `${mailbox} · `}
      <Sign name="folder" /> {(folders.find(f => f.id === kept)?.name || '').toUpperCase()}
    </>
  )
}

/** Who wrote, about what, and how it begins. What was not read yet is bold. */
function ThreadWords({ t }: { t: Thread }) {
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
        {!t.is_read && <span style={{ width: 7, height: 7, borderRadius: 7, background: C.blue, flex: 'none' }} />}
        <span style={{ fontFamily: exo, fontSize: 14, fontWeight: t.is_read ? 400 : 700, ...oneLine, flex: 1 }}>
          {t.from_address || '—'}
        </span>
        <span style={{ ...small, color: C.faint, flex: 'none' }}>{when(t.last_message_at)}</span>
      </div>
      <div style={{ fontFamily: exo, fontSize: 14, fontWeight: t.is_read ? 400 : 600, marginTop: 2, ...oneLine }}>
        {t.subject || '(no subject)'}
        {t.message_count > 1 && <span style={{ color: C.faint, fontWeight: 400 }}> ({t.message_count})</span>}
      </div>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 2, ...oneLine }}>
        {t.has_attachments && <Sign name="attachment" />}
        {t.has_attachments && ' '}
        {t.snippet}
      </div>
    </>
  )
}

function ThreadRow({ m, t }: { m: InboxM; t: Thread }) {
  const agent = m.agents.get(t.id)
  const answerNow = !!agent && agentState(agent).you
  const waits = answerNow || (!!agent && !!m.pending.get(agent.id))
  const place = placeOf(m, t)
  const back = answerNow ? 'rgba(251,191,36,0.07)' : 'transparent'
  return (
    <button
      onClick={() => m.openThread(t)}
      draggable
      onDragStart={e => {
        e.dataTransfer.setData('text/x-byk-thread', t.id)
        e.dataTransfer.effectAllowed = 'move'
        m.setDragging(ownerKey(t))
      }}
      onDragEnd={() => {
        m.setDragging(null)
        m.setDropOn(null)
      }}
      title="Drag onto a folder to move it"
      style={{
        display: 'block',
        width: '100%',
        textAlign: 'start',
        padding: '11px 14px',
        cursor: 'grab',
        background: m.open?.id === t.id ? 'rgba(18,154,241,0.08)' : back,
        border: 0,
        borderBottom: `1px solid ${C.border}`,
        borderInlineStart: `3px solid ${waits ? C.amber : 'transparent'}`,
        color: C.text,
      }}
    >
      <ThreadWords t={t} />
      {agent && <AgentLine m={m} agent={agent} />}
      {place && <div style={{ ...small, color: C.faint, marginTop: 4, letterSpacing: '0.03em' }}>{place}</div>}
    </button>
  )
}

export default function InboxList({ m }: { m: InboxM }) {
  const nothing = !m.loading && !m.shown.length && !m.listWhy
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', background: C.surface }}>
      <NoAnswer why={m.listWhy} again={m.load} />
      {m.loading && <div style={{ padding: 20, color: C.faint, fontFamily: mono, fontSize: 13 }}>Loading…</div>}
      {nothing && (
        <div style={{ padding: 20, color: C.sec, fontFamily: exo, fontSize: 14 }}>
          {emptyText(m.q, m.filter, m.folder)}
        </div>
      )}
      {!m.loading && m.shown.map(t => <ThreadRow key={t.id} m={m} t={t} />)}
    </div>
  )
}
