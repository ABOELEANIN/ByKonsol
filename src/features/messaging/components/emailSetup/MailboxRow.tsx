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
    <span
      className="byk-wrap"
      style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: exo, fontSize: 13, color: C.sec }}
    >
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

/** The function a mailbox belongs to, or "My mailbox" */
const Title = ({ title, func }: { title: string; func?: Func }) => (
  <div style={{ fontFamily: exo, fontSize: 14, color: C.text }}>
    {title}
    {func?.module_code && (
      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginInlineStart: 8 }}>{func.module_code}</span>
    )}
    {func?.is_active === false && (
      <span style={{ fontFamily: mono, fontSize: 12, color: C.amber, marginInlineStart: 8 }}>
        FUNCTION SWITCHED OFF
      </span>
    )}
  </div>
)
/** The address of the mailbox and why it was not read, or what is said without one */
const Address = ({ box, sub }: { box: Mailbox | null; sub: string }) => (
  <>
    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginTop: 3 }}>{box ? box.email_address : sub}</div>
    {box?.sync_status === 'error' && box.sync_error && (
      <div style={{ fontFamily: exo, fontSize: 13, color: C.red, marginTop: 4 }}>{box.sync_error}</div>
    )}
  </>
)
const State = ({ m }: { m: Mailbox }) => (
  <>
    <Badge color={C.indigo}>{providerLabel(m)}</Badge>
    <StatusChip m={m} />
    <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>synced {ago(m.last_synced_at)}</span>
  </>
)

type RowProps = {
  kind: Kind
  m: Mailbox | null | undefined
  title: string
  /** Shown when no mailbox is connected */
  sub: string
  func?: Func
  act: MailboxActions
}

/** What can be done with a mailbox that is connected */
function Connected({ kind, m, func, act }: Pick<RowProps, 'kind' | 'func' | 'act'> & { m: Mailbox }) {
  const write = () => act.compose({ kind, id: m.id, email: m.email_address, label: func?.name || 'My mailbox' })
  return (
    <>
      <Btn small variant="ghost" onClick={write}>
        COMPOSE
      </Btn>
      <Btn small variant="ghost" onClick={() => act.syncNow(kind, m.id)}>
        SYNC NOW
      </Btn>
      <Btn small variant="ghost" onClick={() => act.edit({ kind, func, mailbox: m })}>
        RECONNECT
      </Btn>
      <DisconnectButton onOff={() => act.disconnect(kind, m.id)} />
    </>
  )
}

/** One mailbox: its address and state, or that there is none, and what can be done with it */
export function MailboxRow({ kind, m, title, sub, func, act }: RowProps) {
  const box = m?.is_active ? m : null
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
        opacity: func?.is_active === false ? 0.55 : 1,
      }}
    >
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <Title title={title} func={func} />
        <Address box={box} sub={sub} />
      </div>
      {box ? <State m={box} /> : <StatusChip m={m} />}
      <div className="byk-wrap" style={{ display: 'flex', gap: 6 }}>
        {box ? (
          <Connected kind={kind} m={box} func={func} act={act} />
        ) : (
          <Btn small onClick={() => act.edit({ kind, func, mailbox: m })}>
            CONNECT
          </Btn>
        )}
      </div>
    </div>
  )
}
