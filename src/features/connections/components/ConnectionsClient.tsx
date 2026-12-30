'use client'
import { useState } from 'react'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Badge, Btn, C, Empty, Input, PageHeader, Panel, exo, mono, useToast } from '@/shared/ui/kit'
import { dayText } from '@/shared/lib/when'
import { useConnections, type Connections } from '../hooks/useConnections'
import { relationText, statusText, type Connection } from '../lib/connection'

const COLOR = { pending: C.amber, approved: C.green, rejected: C.red }
const small = { fontFamily: exo, fontSize: 13, color: C.muted, lineHeight: 1.6 } as const
const day = (iso: string) => dayText(iso)

/** ACCEPT and DECLINE, with a message for the other organization */
function Answer({ c, m }: { c: Connection; m: Connections }) {
  const [note, setNote] = useState('')
  const off = m.busy === c.id
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', flexBasis: '100%' }}>
      <div style={{ flex: '1 1 220px', maxWidth: 420 }}>
        <Input
          aria-label="Message to them (optional)"
          placeholder="Message to them (optional)"
          value={note}
          onChange={e => setNote(e.target.value)}
        />
      </div>
      <Btn small color={C.green} disabled={off} onClick={() => m.decide(c, true, note)}>
        ACCEPT
      </Btn>
      {c.status === 'pending' && (
        <Btn small variant="ghost" color={C.red} disabled={off} onClick={() => m.decide(c, false, note)}>
          DECLINE
        </Btn>
      )}
    </div>
  )
}

function ConnectionLine({ c, m }: { c: Connection; m: Connections }) {
  return (
    <li
      style={{
        ...{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' },
        padding: '14px 20px',
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <div style={{ flex: '1 1 240px' }}>
        <div translate="no" style={{ fontFamily: exo, fontSize: 15, fontWeight: 600, color: C.text }}>
          {c.company}
        </div>
        <div translate="no" style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginTop: 2 }}>
          {[c.tax_id, c.country, day(c.decided_at || c.requested_at)].filter(Boolean).join(' · ')}
        </div>
        <div style={small}>{relationText(c)}</div>
        {c.note && (
          <div translate="no" style={{ ...small, color: C.text }}>
            “{c.note}”
          </div>
        )}
      </div>
      <Badge color={COLOR[c.status]}>{statusText(c)}</Badge>
      {c.can_decide && <Answer c={c} m={m} />}
    </li>
  )
}

/** CONNECTIONS: which Portal Customers the organization shares its orders with, and the requests that wait. */
export function ConnectionsClient() {
  const { flash, node } = useToast()
  const m = useConnections(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MY ORGANIZATION DATA"
        title="CONNECTIONS"
        sub="Two connected Portal Customers see the orders between them, and nothing else of each other."
      />
      <NoAnswer why={m.why} again={m.load} />
      <Panel>
        {!m.list && !m.why && <Empty>Loading…</Empty>}
        {m.list?.length === 0 && <Empty>No connections yet. A request of another Portal Customer appears here.</Empty>}
        {!!m.list?.length && (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {m.list.map(c => (
              <ConnectionLine key={c.id} c={c} m={m} />
            ))}
          </ul>
        )}
      </Panel>
      {node}
    </div>
  )
}
