'use client'
import { useEffect, useRef, useState } from 'react'
import Link from '@/shared/lib/nav'
import { Btn, C, Panel, exo } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { momentText } from '@/shared/lib/when'
import { useChat, type Chat } from '../../hooks/useWecom'
import { hoursLeft, nameOf, textFits, type ChatMessage, type Conversation } from '../../lib/wecomScreen'
import { meta } from '../whatsapp/styles'
import { ContactBar } from './ContactBar'
import { Sign } from '@/shared/ui/Sign'

const MARK: Record<string, { text: string; color: string }> = {
  sending: { text: 'SENDING…', color: C.amber },
  failed: { text: 'NOT SENT', color: C.red },
  recalled: { text: 'TAKEN BACK BY THE PERSON', color: C.amber },
}

function FileOf({ m, onFile }: { m: ChatMessage; onFile: (path: string) => void }) {
  const path = m.media_path
  if (path)
    return (
      <button
        type="button"
        onClick={() => onFile(path)}
        style={{ background: 'none', border: 'none', padding: 0, color: C.blue, cursor: 'pointer', fontSize: 13 }}
      >
        <Sign name="attachment" /> <span className="notranslate">{m.media_name}</span>
      </button>
    )
  if (!m.media_id) return null
  return <span style={{ color: C.amber }}>A file came with this message, but it could not be fetched from WeCom.</span>
}

/** Who sent it, when, and whether it arrived */
function Under({ m }: { m: ChatMessage }) {
  const mark = MARK[m.status]
  return (
    <>
      <div style={{ ...meta, marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {m.users && <span className="notranslate">{m.users.full_name}</span>}
        {m.event === 'wecom_app' && <span>SENT IN THE WECOM APP</span>}
        <span>{momentText(m.created_at)}</span>
        {mark && <span style={{ color: mark.color }}>{mark.text}</span>}
      </div>
      {m.status === 'failed' && m.error && <div style={{ color: C.red, fontSize: 12 }}>{m.error}</div>}
    </>
  )
}

function Bubble({ m, onFile }: { m: ChatMessage; onFile: (path: string) => void }) {
  const out = m.direction === 'out'
  return (
    <div style={{ display: 'flex', justifyContent: out ? 'flex-end' : 'flex-start' }}>
      <div
        style={{
          ...{ maxWidth: '78%', padding: '8px 12px', borderRadius: 10, fontFamily: exo, fontSize: 14, color: C.text },
          ...{ border: `1px solid ${out ? `${C.blue}66` : C.border}`, overflowWrap: 'anywhere' },
        }}
      >
        {m.body && (
          <div className="notranslate" dir="auto" style={{ whiteSpace: 'pre-wrap' }}>
            {m.body}
          </div>
        )}
        <FileOf m={m} onFile={onFile} />
        <Under m={m} />
      </div>
    </div>
  )
}

/** What WeChat still takes, in words */
function Allowance({ c }: { c: Conversation }) {
  const hours = hoursLeft(c.last_inbound_at, Date.now())
  if (!hours) return <>WeChat takes no more answers now. The person has to write again first.</>
  if (!c.replies_left) return <>All 5 answers are used. The person has to write again first.</>
  return (
    <>
      <span>{`${c.replies_left} of 5 answers left`}</span> · <span>{`${hours} hours left`}</span>
    </>
  )
}

function Composer({ c, chat }: { c: Conversation; chat: Chat }) {
  const [text, setText] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const can = c.replies_left > 0 && !chat.busy
  const fits = textFits(text)
  const send = async () => {
    if (await chat.sendText(text)) setText('')
  }
  return (
    <div style={{ borderTop: `1px solid ${C.border}`, padding: 12 }}>
      <div role="status" style={{ ...meta, marginBottom: 6 }}>
        <Allowance c={c} />
      </div>
      <textarea
        value={text}
        onChange={e => setText(e.target.value)}
        aria-label="Your answer"
        placeholder="Your answer…"
        rows={3}
        dir="auto"
        disabled={!c.replies_left}
        style={{
          ...{ width: '100%', resize: 'vertical', padding: 10, borderRadius: 6, fontFamily: exo, fontSize: 14 },
          ...{ background: C.bg, color: C.text, border: `1px solid ${C.line}` },
        }}
      />
      {!fits && <div style={{ color: C.red, fontSize: 12 }}>This message is too long for WeChat</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <Btn onClick={send} disabled={!can || !text.trim() || !fits}>
          {chat.busy ? 'SENDING…' : 'SEND'}
        </Btn>
        <Btn variant="ghost" onClick={() => pick.current?.click()} disabled={!can}>
          SEND A FILE
        </Btn>
        <input
          ref={pick}
          type="file"
          aria-label="File to send"
          style={{ display: 'none' }}
          onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) chat.sendFile(file)
          }}
        />
      </div>
    </div>
  )
}

/** Who writes, and on which shipment */
function Head({ c, chat }: { c: Conversation; chat: Chat }) {
  return (
    <div style={{ padding: '12px 14px', borderBottom: `1px solid ${C.border}`, fontFamily: exo }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', color: C.text }}>
        <span className={c.name ? 'notranslate' : undefined} style={{ fontSize: 16, fontWeight: 600 }}>
          {nameOf(c)}
        </span>
        {c.nickname && c.nickname !== c.name && (
          <span className="notranslate" style={meta}>
            {c.nickname}
          </span>
        )}
        {c.shipment_id && (
          <Link href={`/shipments/${c.shipment_id}`} style={{ color: C.blue, fontSize: 13 }}>
            {c.shipment || 'open'}
          </Link>
        )}
      </div>
      {c.can_answer && <ContactBar key={`${c.name} ${c.shipment}`} c={c} chat={chat} />}
    </div>
  )
}

/** One conversation: the messages, who the person is, the shipment, and the answer */
export function ChatView({
  c,
  reloadList,
  flash,
}: {
  c: Conversation
  reloadList: () => Promise<void>
  flash: (text: string, ok?: boolean) => void
}) {
  const chat = useChat(c, reloadList, flash)
  const end = useRef<HTMLDivElement>(null)
  const last = chat.msgs?.[chat.msgs.length - 1]?.id
  useEffect(() => {
    if (last) end.current?.scrollTo({ top: end.current.scrollHeight })
  }, [last])
  return (
    <Panel>
      {/* one block: a panel with several starts folded */}
      <div>
        <Head c={c} chat={chat} />
        <div
          ref={end}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 14, height: 420, overflowY: 'auto' }}
        >
          {chat.msgs?.map(m => (
            <Bubble key={m.id} m={m} onFile={chat.openFile} />
          ))}
          {!chat.msgs && <Waiting why={chat.why} again={chat.again} />}
        </div>
        {chat.msgs && <NoAnswer why={chat.why} again={chat.again} />}
        {c.can_answer ? (
          <Composer c={c} chat={chat} />
        ) : (
          <div style={{ ...meta, padding: 12, borderTop: `1px solid ${C.border}` }}>
            Only the managers of the organization answer.
          </div>
        )}
      </div>
    </Panel>
  )
}
