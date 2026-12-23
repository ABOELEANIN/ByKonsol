'use client'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { AgentCard } from './reader/AgentCard'
import { MessageCard } from './reader/MessageCard'
import { ReaderHead } from './reader/ReaderHead'
import { LinkedShipments, ShipmentPicker } from './reader/ReaderShipments'
import type { InboxM } from './useInbox'

/** The conversation that is open. */
export default function InboxReader({ m }: { m: InboxM }) {
  const { open, msgs, msgsFailed } = m
  if (!open) return null
  return (
    <div
      style={{
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        background: C.surface,
        padding: 16,
        minWidth: 0,
      }}
    >
      <ReaderHead m={m} open={open} />
      <LinkedShipments m={m} />
      <ShipmentPicker m={m} />
      <AgentCard m={m} open={open} />
      {msgsFailed ? (
        <div style={{ color: C.red, fontFamily: exo, fontSize: 13 }}>
          <span role="alert">{msgsFailed}</span>{' '}
          <Btn small variant="ghost" onClick={() => m.openThread(open)}>
            Try again
          </Btn>
        </div>
      ) : (
        !msgs.length && <div style={{ color: C.faint, fontFamily: mono, fontSize: 13 }}>Loading…</div>
      )}
      {msgs.map(msg => (
        <MessageCard key={msg.id} m={m} msg={msg} />
      ))}
    </div>
  )
}
