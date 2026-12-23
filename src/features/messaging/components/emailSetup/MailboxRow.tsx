'use client'
import { useState } from 'react'
import { Badge, Btn, C, exo, mono } from '@/shared/ui/kit'
import { ago, providerLabel, type Func, type Kind, type Mailbox } from '../../lib/emailSetup'
import type { ComposeMailbox } from '../../lib/compose'
import { StatusChip } from '../emailSetupShared'

export interface MailboxActions {
  compose: (m: ComposeMailbox) => void
  syncNow: (kind: Kind, id: string) => void
  edit: (e: { kind: Kind; func?: Func; mailbox?: Mailbox | null }) => void
  disconnect: (kind: Kind, id: string) => void
}

function DisconnectButton({ onOff }: { onOff: () => void }) {
  const [asked, setAsked] = useState(false)
  if (!asked)
    return (
      <Btn small variant="ghost" color={C.red} onClick={() => setAsked(true)}>
        DISCONNECT
      </Btn>
    )
  return (
    <span style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: exo, fontSize: 13, color: C.sec }}>
      Stop reading this mailbox? Synced mail stays.
      <Btn
        small
        color={C.red}
        onClick={() => {
          setAsked(false)
          onOff()
        }}
      >
        DISCONNECT
      </Btn>
      <Btn small variant="ghost" onClick={() => setAsked(false)}>
        KEEP
      </Btn>
    </span>
  )
}

/** One mailbox: its address and state, or that there is none, and what can be done with it */
export function MailboxRow({
  kind,
  m,
  title,
  sub,
  func,
  act,
}: {
  kind: Kind
  m: Mailbox | null | undefined
  title: string
  /** Shown when no mailbox is connected */
  sub: string
  func?: Func
  act: MailboxActions
}) {
  return (
    <div
      id={func ? `fn-${func.id}` : 'personal'}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '12px 16px',
        borderBottom: `1px solid ${C.border}`,
        flexWrap: 'wrap',
        opacity: func && func.is_active === false ? 0.55 : 1,
      }}
    >
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div style={{ fontFamily: exo, fontSize: 14, color: C.text }}>
          {title}
          {func?.module_code && (
            <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginLeft: 8 }}>{func.module_code}</span>
          )}
          {func && func.is_active === false && (
            <span style={{ fontFamily: mono, fontSize: 12, color: C.amber, marginLeft: 8 }}>FUNCTION SWITCHED OFF</span>
          )}
        </div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 3 }}>
          {m?.is_active ? m.email_address : sub}
        </div>
        {m?.is_active && m.sync_status === 'error' && m.sync_error && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.red, marginTop: 4 }}>{m.sync_error}</div>
        )}
      </div>
      {m?.is_active && <Badge color={C.indigo}>{providerLabel(m)}</Badge>}
      <StatusChip m={m} />
      {m?.is_active && (
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>synced {ago(m.last_synced_at)}</span>
      )}
      <div style={{ display: 'flex', gap: 6 }}>
        {m?.is_active && (
          <Btn
            small
            variant="ghost"
            onClick={() => act.compose({ kind, id: m.id, email: m.email_address, label: func?.name || 'My mailbox' })}
          >
            COMPOSE
          </Btn>
        )}
        {m?.is_active && (
          <Btn small variant="ghost" onClick={() => act.syncNow(kind, m.id)}>
            SYNC NOW
          </Btn>
        )}
        <Btn small variant={m?.is_active ? 'ghost' : 'solid'} onClick={() => act.edit({ kind, func, mailbox: m })}>
          {m?.is_active ? 'RECONNECT' : 'CONNECT'}
        </Btn>
        {m?.is_active && <DisconnectButton onOff={() => act.disconnect(kind, m.id)} />}
      </div>
    </div>
  )
}
