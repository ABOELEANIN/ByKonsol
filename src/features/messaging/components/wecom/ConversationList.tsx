'use client'
import { useState } from 'react'
import { Badge, C, Empty, Input, Panel, exo } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { momentText } from '@/shared/lib/when'
import { findConversations, nameOf, type Conversation } from '../../lib/wecomScreen'
import { meta } from '../whatsapp/styles'

function Row({
  c,
  open,
  showOrganization,
  onOpen,
}: {
  c: Conversation
  open: boolean
  showOrganization: boolean
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={open}
      style={{
        ...{ display: 'block', width: '100%', textAlign: 'start', padding: '10px 14px', cursor: 'pointer' },
        ...{ border: 'none', borderBottom: `1px solid ${C.border}`, fontFamily: exo },
        ...{ background: open ? 'var(--byk-border)' : 'transparent', color: C.text },
      }}
    >
      <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span className={c.name ? 'notranslate' : undefined} style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
          {nameOf(c)}
        </span>
        {c.last_direction === 'in' && c.replies_left > 0 && <Badge color={C.green}>TO ANSWER</Badge>}
        {c.shipment && <Badge color={C.blue}>{c.shipment}</Badge>}
      </span>
      {showOrganization && c.organization && (
        <span className="notranslate" style={{ ...meta, display: 'block', marginTop: 2 }}>
          {c.organization}
        </span>
      )}
      <span
        className="notranslate"
        style={{
          ...{ display: 'block', fontSize: 13, color: C.sec, marginTop: 2 },
          ...{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
        }}
      >
        {c.last_body}
      </span>
      {c.last_at && <span style={{ ...meta, display: 'block', marginTop: 2 }}>{momentText(c.last_at)}</span>}
    </button>
  )
}

/** The conversations, newest first, with a search in them */
export function ConversationList({
  list,
  why,
  again,
  openId,
  showOrganization,
  onOpen,
}: {
  list: Conversation[] | null
  /** Why the newest question got no answer; the list stays as it was */
  why: string
  again: () => void
  openId: string | null
  /** A portal administrator sees the conversations of every organization */
  showOrganization: boolean
  onOpen: (id: string) => void
}) {
  const [q, setQ] = useState('')
  const shown = findConversations(list || [], q)
  return (
    <Panel>
      {/* one block: a panel with several starts folded */}
      <div>
        <div style={{ padding: 10, borderBottom: `1px solid ${C.border}` }}>
          <Input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search…"
            aria-label="Search conversations"
          />
        </div>
        <div style={{ maxHeight: 620, overflowY: 'auto' }}>
          {list ? <NoAnswer why={why} again={again} /> : <Waiting why={why} again={again} />}
          {shown.map(c => (
            <Row
              key={c.id}
              c={c}
              open={c.id === openId}
              showOrganization={showOrganization}
              onOpen={() => onOpen(c.id)}
            />
          ))}
          {list && !shown.length && <Empty>{list.length ? 'NOTHING MATCHES' : 'NO WECOM MESSAGES YET'}</Empty>}
        </div>
      </div>
    </Panel>
  )
}
