'use client'
import Link from '@/shared/lib/nav'
import { plural } from '@/shared/lib/format'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { dayText, momentText } from '@/shared/lib/when'
import type { Agent, Thread } from '../../lib/inbox'
import { agentState, Body, intentText } from '../InboxClientParts'
import type { InboxM } from '../useInbox'
import { Sign } from '@/shared/ui/Sign'

type Pending = NonNullable<ReturnType<InboxM['pending']['get']>>

function WhatFor({ m, a }: { m: InboxM; a: Agent }) {
  const { refs } = m
  return (
    <span style={{ flex: 1, minWidth: 180, color: C.sec }}>
      The MyLogistics AI started this email to ask for <b style={{ color: C.text }}>{intentText(a.intent)}</b>
      {a.shipment_id && (
        <>
          {' '}
          on shipment{' '}
          <Link href={`/shipments/${a.shipment_id}`} style={{ color: C.blue }}>
            {refs.get(a.shipment_id) || 'open'}
          </Link>
        </>
      )}
      .
      {a.status === 'awaiting_reply' && a.expires_at && (
        <>
          {' '}
          If nobody answers by{' '}
          {momentText(a.expires_at, undefined, {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}
          , it comes back to your team.
        </>
      )}
      {a.follow_up_count > 0 && <> {`${plural(a.follow_up_count, 'follow-up')} sent.`}</>}
    </span>
  )
}

function FollowUp({ m, pd }: { m: InboxM; pd: Pending }) {
  const { busy, decide } = m
  return (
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
  )
}

type CardProps = { m: InboxM; a: Agent }

function CardButtons({ m: { busy, takeOver, startReply }, a }: CardProps) {
  const { you } = agentState(a)
  const canTake = !['action_taken', 'taken_over'].includes(a.status)
  return (
    <>
      {canTake && (
        <Btn
          small
          color={you ? C.amber : undefined}
          variant={you ? undefined : 'ghost'}
          disabled={busy === a.id}
          onClick={() => takeOver(a)}
        >
          {busy === a.id ? 'Taking over…' : 'Take over'}
        </Btn>
      )}
      {you && (
        <Btn small onClick={() => startReply('reply')}>
          Reply now
        </Btn>
      )}
    </>
  )
}
/** Why it came to a person, what the AI understood and who took over */
function CardNotes({ a }: { a: Agent }) {
  return (
    <>
      {agentState(a).you && a.escalation_reason && (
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
          {a.taken_over_at ? ` on ${dayText(a.taken_over_at)}` : ''}. The AI no longer follows up.
        </div>
      )}
    </>
  )
}

/** What the AI does with the open e-mail, and taking it over. */
export function AgentCard({ m, open }: { m: InboxM; open: Thread }) {
  const { agents, pending } = m
  const a = agents.get(open.id)
  if (!a) return null
  const st = agentState(a)
  const pd = pending.get(a.id)
  return (
    <div
      style={{
        border: `1px solid ${st.you ? C.amber : C.border}`,
        background: st.you ? 'rgba(251,191,36,0.08)' : 'rgba(136,68,245,0.06)',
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
          <Sign name={st.icon} /> {st.label}
        </span>
        <WhatFor m={m} a={a} />
        <CardButtons m={m} a={a} />
      </div>
      <CardNotes a={a} />
      {pd && <FollowUp m={m} pd={pd} />}
    </div>
  )
}
