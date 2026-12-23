'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Badge, C, Empty, Input, Panel, Td, Th, mono } from '@/shared/ui/kit'
import { EVENT_LABEL, fmtPhone, matching, type WaMessage } from '../../lib/waScreen'
import { meta } from './styles'

const STATUS_COLOR: Record<string, string> = {
  sent: C.blue,
  delivered: C.green,
  read: C.green,
  received: C.green,
  failed: C.red,
  queued: C.amber,
  sending: C.amber,
  waiting_setup: C.muted,
}

function MessageRow({ m, onFile }: { m: WaMessage; onFile: (path: string) => void }) {
  return (
    <tr>
      <Td style={{ whiteSpace: 'nowrap', fontFamily: mono, fontSize: 12 }}>
        {new Date(m.created_at).toLocaleString()}
      </Td>
      <Td>
        <Badge color={m.direction === 'in' ? C.green : C.blue}>{m.direction === 'in' ? '← IN' : 'OUT →'}</Badge>
      </Td>
      <Td>{m.users?.full_name || fmtPhone(m.phone)}</Td>
      <Td>
        {m.shipment_id ? (
          <Link href={`/shipments/${m.shipment_id}`} style={{ color: C.blue }}>
            {m.shipments?.reference || 'open'}
          </Link>
        ) : (
          <span style={{ color: C.faint }}>—</span>
        )}
      </Td>
      <Td style={{ maxWidth: 520 }}>
        {m.event && EVENT_LABEL[m.event] && <span style={{ ...meta, marginRight: 6 }}>{EVENT_LABEL[m.event]}</span>}
        <span style={{ whiteSpace: 'pre-wrap' }}>{m.body}</span>
        {m.media_path && (
          <button
            type="button"
            onClick={() => onFile(m.media_path!)}
            style={{
              marginLeft: 6,
              background: 'none',
              border: 'none',
              color: C.blue,
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            📎 {m.media_name}
          </button>
        )}
      </Td>
      <Td>
        <Badge color={STATUS_COLOR[m.status] || C.muted}>{m.status.replace('_', ' ').toUpperCase()}</Badge>
      </Td>
    </tr>
  )
}

/** The messages the person may see, newest first, with a search in them */
export function MessagesPanel({
  msgs,
  whose,
  onFile,
}: {
  msgs: WaMessage[]
  /** The first words of the title, such as "MY " */
  whose: string
  onFile: (path: string) => void
}) {
  const [q, setQ] = useState('')
  const shown = matching(msgs, q)
  return (
    <Panel
      title={`${whose}WHATSAPP MESSAGES · ${msgs.length}`}
      right={
        <Input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search…"
          style={{ width: 220, padding: '5px 8px', fontSize: 13 }}
        />
      }
    >
      {shown.length === 0 ? (
        <Empty>{msgs.length ? 'NOTHING MATCHES' : 'NO WHATSAPP MESSAGES YET'}</Empty>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <Th>WHEN</Th>
              <Th>WAY</Th>
              <Th>PERSON</Th>
              <Th>SHIPMENT</Th>
              <Th>MESSAGE</Th>
              <Th>STATUS</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map(m => (
              <MessageRow key={m.id} m={m} onFile={onFile} />
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}
