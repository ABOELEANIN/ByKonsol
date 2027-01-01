'use client'
import Link from '@/shared/lib/nav'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import type { ShipmentEmailsState } from '../../hooks/useShipmentEmails'
import { canIntervene, canUnlink, needsPerson, type EmailLink, type EmailRow } from '../../lib/shipmentEmails'
import { when } from './when'
import { Sign, type SignName } from '@/shared/ui/Sign'

const CHIP: Record<string, { icon: SignName; label: string; color: string }> = {
  awaiting_reply: { icon: 'wait', label: 'WAITING FOR REPLY', color: C.blue },
  reply_received: { icon: 'ai-agent', label: 'REPLY BEING READ', color: C.purple },
  action_taken: { icon: 'ai-agent', label: 'DONE BY AI', color: C.green },
  escalated: { icon: 'warning', label: 'NEEDS A PERSON', color: C.amber },
  expired: { icon: 'warning', label: 'NO REPLY', color: C.amber },
  taken_over: { icon: 'my-profile', label: 'TAKEN OVER', color: C.sec },
}

function LinkedHow({ link }: { link?: EmailLink }) {
  if (link?.via_link_id)
    return (
      <span title="Linked automatically: same email conversation"> · linked automatically (same conversation)</span>
    )
  return link?.linked_by_agent_id ? <> · linked by AI</> : null
}

type Agent = NonNullable<EmailRow['agent']>
type RowProps = { row: EmailRow; m: ShipmentEmailsState }

const Subject = ({ row: { id, thread } }: { row: EmailRow }) => (
  <Link
    href={`/inbox?thread=${id}`}
    style={{
      fontFamily: exo,
      fontSize: 14,
      fontWeight: thread.is_read ? 500 : 700,
      color: C.text,
      textDecoration: 'none',
    }}
  >
    {thread.subject || '(no subject)'}
    {thread.message_count > 1 && <span style={{ color: C.faint, fontWeight: 400 }}> ({thread.message_count})</span>}
  </Link>
)
/** What the AI did with it */
function Chip({ agent }: { agent: Agent }) {
  const chip = CHIP[agent.status] || { icon: 'ai-agent', label: agent.status.toUpperCase(), color: C.sec }
  return (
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
      <Sign name={chip.icon} /> {chip.label}
    </span>
  )
}
const Actions = ({ row: { id, link, agent }, m }: RowProps) => (
  <div style={{ display: 'flex', gap: 6 }}>
    {agent && canIntervene(agent) && (
      <Btn
        small
        color={needsPerson(agent) ? C.amber : undefined}
        disabled={m.busy === agent.id}
        onClick={() => m.intervene(agent)}
        title="Stop the AI and handle this email yourself"
      >
        {m.busy === agent.id ? '…' : 'Intervene'}
      </Btn>
    )}
    <Link href={`/inbox?thread=${id}`} style={{ fontFamily: exo, fontSize: 13, color: C.blue, padding: '5px 6px' }}>
      Open
    </Link>
    {link && canUnlink(link) && (
      <Btn
        small
        variant="ghost"
        disabled={m.busy === link.id}
        onClick={() => m.unlink(link)}
        title="Unlink from the whole conversation"
      >
        Unlink
      </Btn>
    )}
  </div>
)

/** One conversation: subject, sender, what the AI did with it, and what a person can do. */
export function EmailRowView({ row, m }: RowProps) {
  const { thread, link, agent } = row
  return (
    <div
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
        <Subject row={row} />
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 2 }}>
          {thread.from_address} · {when(thread.last_message_at)}
          {thread.user_mailbox_id ? ' · personal mailbox' : ''}
          <LinkedHow link={link} />
        </div>
        {agent?.escalation_reason && needsPerson(agent) && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.amber, marginTop: 2 }}>{agent.escalation_reason}</div>
        )}
      </div>
      {agent && <Chip agent={agent} />}
      <Actions row={row} m={m} />
    </div>
  )
}
