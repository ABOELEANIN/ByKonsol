'use client'
import { formatSize } from '@/shared/lib/format'
import { C, exo, mono } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'
import type { Msg } from '../../lib/inbox'
import { Body } from '../InboxClientParts'
import { chip } from '../inboxStyles'
import type { InboxM } from '../useInbox'
import { Sign } from '@/shared/ui/Sign'

function Attached({ m, files }: { m: InboxM; files: NonNullable<Msg['attachments']> }) {
  if (!files.length) return null
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
      {files.map((a, i) => (
        <button
          key={i}
          onClick={() => m.download(a)}
          style={{ ...chip(false), fontFamily: exo, fontSize: 13, letterSpacing: 0 }}
        >
          <Sign name="attachment" /> {a.name} · {formatSize(a.size)}
        </button>
      ))}
    </div>
  )
}

const Sent = ({ byAgent }: { byAgent?: boolean | null }) => (
  <span style={{ marginInlineStart: 8, fontFamily: mono, fontSize: 12, color: C.green }}>
    {byAgent && <Sign name="ai-agent" />} {byAgent ? 'SENT BY AGENT' : 'SENT'}
  </span>
)

/** One e-mail of the open conversation with its files. */
export function MessageCard({ m, msg }: { m: InboxM; msg: Msg }) {
  return (
    <div style={{ borderTop: `1px solid ${C.border}`, padding: '12px 0' }}>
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
            {msg.from_name ? `${msg.from_name} ` : ''}
            <span style={{ color: C.sec, fontWeight: 400 }}>&lt;{msg.from_address}&gt;</span>
            {msg.is_sent && <Sent byAgent={msg.sent_by_agent} />}
          </div>
          <div style={{ color: C.faint, fontSize: 13 }}>
            To: {(msg.to_addresses || []).join(', ')}
            {msg.cc_addresses?.length ? ` · Cc: ${msg.cc_addresses.join(', ')}` : ''}
          </div>
        </div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, flex: 'none' }}>
          {msg.sent_at ? momentText(msg.sent_at) : ''}
        </div>
      </div>
      {msg.sent_by_agent && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.purple, margin: '0 0 6px' }}>
          <Sign name="ai-agent" /> Written and sent by the MyLogistics AI
        </div>
      )}
      <Body m={msg} />
      <Attached m={m} files={msg.attachments || []} />
    </div>
  )
}
