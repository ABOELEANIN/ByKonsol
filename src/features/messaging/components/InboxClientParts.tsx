'use client'
import { useState } from 'react'
import { C } from '@/shared/ui/kit'
import type { SignName } from '@/shared/ui/Sign'
import { escapeHtml, todayIso } from '@/shared/lib/format'
import { dayText, hourText, isoDay } from '@/shared/lib/when'
import type { Agent, Msg } from '../lib/inbox'

/** How an AI-started email stands, in the words a person needs. */
export function agentState(a: Agent): { icon: SignName; label: string; color: string; you: boolean } {
  switch (a.status) {
    case 'awaiting_reply':
      return { icon: 'wait', label: 'WAITING FOR REPLY', color: C.blue, you: false }
    case 'reply_received':
      return { icon: 'ai-agent', label: 'REPLY BEING READ', color: C.purple, you: false }
    case 'action_taken':
      return { icon: 'ai-agent', label: 'DONE BY AI', color: C.green, you: false }
    case 'escalated':
      return { icon: 'warning', label: 'REPLY NOW', color: C.amber, you: true }
    case 'expired':
      return { icon: 'warning', label: 'NO REPLY · REPLY NOW', color: C.amber, you: true }
    case 'taken_over':
      return { icon: 'my-profile', label: 'TAKEN OVER', color: C.sec, you: false }
    default:
      return { icon: 'ai-agent', label: a.status.toUpperCase().replace(/_/g, ' '), color: C.sec, you: false }
  }
}
export const intentText = (i: string | null) => (i || 'request').replace(/_/g, ' ')

export function when(s: string | null) {
  if (!s) return ''
  return isoDay(s) === todayIso()
    ? hourText(s, undefined, { hour: '2-digit', minute: '2-digit' })
    : dayText(s, undefined, { day: 'numeric', month: 'short' })
}

/** Email bodies are shown in a sandboxed frame: no scripts, links open in a new tab. */
export function Body({ m }: { m: Msg }) {
  const [h, setH] = useState(120)
  const html =
    m.body_html || `<pre style="white-space:pre-wrap;font-family:inherit">${escapeHtml(m.body_text || '')}</pre>`
  const doc = `<!doctype html><html><head><base target="_blank"><meta charset="utf-8"><style>body{margin:0;font:14px/1.55 -apple-system,Segoe UI,Arial,sans-serif;color:#1f2937;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}blockquote{margin:0;margin-inline-start:8px;padding-inline-start:10px;border-inline-start:3px solid #d1d5db;color:#4b5563}</style></head><body dir="auto">${html}</body></html>`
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
