'use client'
import { useState } from 'react'
import { C } from '@/shared/ui/kit'
import { escapeHtml } from '@/shared/lib/format'

export type Box = {
  kind: 'shared' | 'personal'
  mailbox_id: string
  function_name: string | null
  email_address: string
  is_active: boolean
  last_synced_at: string | null
}
export type Thread = {
  id: string
  mailbox_id: string | null
  user_mailbox_id: string | null
  subject: string | null
  from_address: string | null
  snippet: string | null
  last_message_at: string | null
  message_count: number
  has_attachments: boolean
  is_read: boolean
  is_archived: boolean
  folder_id: string | null
  initiated_by_agent: boolean
}
export type UFolder = {
  id: string
  name: string
  mailbox_id: string | null
  user_mailbox_id: string | null
  display_order: number
}
export type Att = { name: string; size: number; mime?: string; storage_path?: string | null }
export type Msg = {
  id: string
  from_address: string
  from_name: string | null
  to_addresses: string[] | null
  cc_addresses: string[] | null
  subject: string | null
  body_html: string | null
  body_text: string | null
  sent_at: string | null
  is_sent: boolean
  sent_by_agent: boolean
  message_id_header: string | null
  attachments: Att[] | null
}
export type Folder = string // 'inbox' | 'sent' | a folder id
export type Agent = {
  id: string
  thread_id: string
  status: string
  intent: string | null
  shipment_id: string | null
  sent_at: string | null
  expires_at: string | null
  follow_up_count: number
  escalation_reason: string | null
  reply_parsed: { summary?: string; decision?: string } | null
  taken_over_at: string | null
}
export type Pending = {
  id: string
  agent_thread_id: string
  subject: string | null
  body_html: string | null
  created_at: string
}

/** How an AI-started email stands, in the words a person needs. */
export function agentState(a: Agent): { icon: string; label: string; color: string; you: boolean } {
  switch (a.status) {
    case 'awaiting_reply':
      return { icon: '⏳', label: 'WAITING FOR REPLY', color: C.blue, you: false }
    case 'reply_received':
      return { icon: '🤖', label: 'REPLY BEING READ', color: C.purple, you: false }
    case 'action_taken':
      return { icon: '🤖', label: 'DONE BY AI', color: C.green, you: false }
    case 'escalated':
      return { icon: '⚠️', label: 'REPLY NOW', color: C.amber, you: true }
    case 'expired':
      return { icon: '⚠️', label: 'NO REPLY · REPLY NOW', color: C.amber, you: true }
    case 'taken_over':
      return { icon: '👤', label: 'TAKEN OVER', color: C.sec, you: false }
    default:
      return { icon: '🤖', label: a.status.toUpperCase().replace(/_/g, ' '), color: C.sec, you: false }
  }
}
export const intentText = (i: string | null) => (i || 'request').replace(/_/g, ' ')

export function when(s: string | null) {
  if (!s) return ''
  const d = new Date(s),
    now = new Date()
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

/** Email bodies are shown in a sandboxed frame: no scripts, links open in a new tab. */
export function Body({ m }: { m: Msg }) {
  const [h, setH] = useState(120)
  const html =
    m.body_html || `<pre style="white-space:pre-wrap;font-family:inherit">${escapeHtml(m.body_text || '')}</pre>`
  const doc = `<!doctype html><html><head><base target="_blank"><meta charset="utf-8"><style>body{margin:0;font:14px/1.55 -apple-system,Segoe UI,Arial,sans-serif;color:#1f2937;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #d1d5db;color:#4b5563}</style></head><body>${html}</body></html>`
  return (
    <iframe
      title="message"
      sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
      srcDoc={doc}
      onLoad={e => {
        try {
          const b = (e.target as HTMLIFrameElement).contentDocument?.body
          if (b) setH(Math.min(2400, b.scrollHeight + 24))
        } catch {}
      }}
      style={{ width: '100%', height: h, border: 0, background: '#fff', borderRadius: 6 }}
    />
  )
}
