'use client'
import { useEffect, useRef, useState } from 'react'
import { cssColor } from '@/shared/lib/cssSafe'

/** The website assistant: a small chat that answers questions about using ByKONSOL and its benefits only. */
type Msg = { role: 'user' | 'assistant'; content: string; tone?: 'muted' }
type Theme = { bg: string; a1: string; a2: string; a3: string }

function cssOf(raw: Theme) {
  // Admin-edited colours go into <style> text: keep only real colour values.
  const theme: Theme = {
    bg: cssColor(raw.bg, '#0B1220'),
    a1: cssColor(raw.a1, '#38BDF8'),
    a2: cssColor(raw.a2, '#818CF8'),
    a3: cssColor(raw.a3, '#34D399'),
  }
  return `
.byk-as-btn{position:fixed;inset-inline-end:22px;bottom:22px;z-index:60;display:inline-flex;align-items:center;gap:10px;padding-block:12px;padding-inline:14px 18px;border-radius:999px;border:1px solid ${theme.a1}55;background:${theme.bg};color:#F1F5F9;font:600 14px 'Exo 2',sans-serif;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.byk-as-btn:hover{border-color:${theme.a1}}
.byk-as-btn:focus-visible,.byk-as button:focus-visible,.byk-as textarea:focus-visible{outline:2px solid ${theme.a1};outline-offset:2px}
.byk-as-dot{width:10px;height:10px;border-radius:50%;background:linear-gradient(135deg,${theme.a1},${theme.a2},${theme.a3})}
.byk-as{position:fixed;inset-inline-end:22px;bottom:22px;z-index:61;width:min(380px,calc(100vw - 24px));height:min(560px,calc(100vh - 44px));display:flex;flex-direction:column;background:${theme.bg};color:#E2E8F0;border:1px solid #1E2A3A;border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.5);font-family:'Exo 2',sans-serif;overflow:hidden}
.byk-as-head{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid #1E2A3A}
.byk-as-head strong{font-size:15px;flex:1}
.byk-as-x{background:none;border:0;color:#94A3B8;font-size:20px;line-height:1;cursor:pointer;padding:2px 6px;border-radius:6px}
.byk-as-list{flex:1;overflow-y:auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.byk-as-m{max-width:85%;padding:9px 12px;border-radius:12px;font-size:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.byk-as-m.a{align-self:flex-start;background:#111827;border:1px solid #1E2A3A}
.byk-as-m.a.muted{color:#94A3B8}
.byk-as-m.u{align-self:flex-end;background:${theme.a1}22;border:1px solid ${theme.a1}55}
.byk-as-typing{align-self:flex-start;color:#64748B;font-size:13px}
.byk-as-foot{border-top:1px solid #1E2A3A;padding:10px;display:flex;gap:8px;align-items:flex-end}
.byk-as textarea{flex:1;resize:none;min-height:40px;max-height:110px;background:#0B1220;color:#E2E8F0;border:1px solid #1E2A3A;border-radius:10px;padding:9px 11px;font:14px 'Exo 2',sans-serif}
.byk-as-send{background:${theme.a1};color:${theme.bg};border:0;border-radius:10px;padding:10px 14px;font:700 13px 'Exo 2',sans-serif;cursor:pointer}
.byk-as-send:disabled{opacity:.5;cursor:default}
.byk-as-note{padding:0 14px 10px;font-size:11px;color:#64748B}
@media (prefers-reduced-motion:no-preference){.byk-as{animation:bykAsIn .18s ease-out}@keyframes bykAsIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}}
`
}

export default function AssistantWidget({ title, greeting, theme }: { title: string; greeting: string; theme: Theme }) {
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([{ role: 'assistant', content: greeting }])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const session = useRef('')
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    try {
      session.current = sessionStorage.getItem('byk-as') || ''
      if (!session.current) {
        session.current = crypto.randomUUID()
        sessionStorage.setItem('byk-as', session.current)
      }
    } catch {
      session.current = Math.random().toString(36).slice(2)
    }
  }, [])
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })
  }, [msgs, busy])
  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 50)
  }, [open])

  async function send() {
    const text = q.trim()
    if (!text || busy) return
    const history = msgs
      .slice(1)
      .filter(m => !m.tone)
      .map(({ role, content }) => ({ role, content }))
    setMsgs(m => [...m, { role: 'user', content: text }])
    setQ('')
    setBusy(true)
    try {
      const r = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: text, session: session.current, history, page: location.pathname + location.hash }),
      })
      const j = await r.json().catch(() => ({}))
      const reply = j.reply || j.error || 'Something went wrong. Please try again.'
      setMsgs(m => [
        ...m,
        // an error is not an answer: it is not sent along with the next question
        {
          role: 'assistant',
          content: reply,
          tone: (j.verdict || 'answer') !== 'answer' || !r.ok ? 'muted' : undefined,
        },
      ])
    } catch {
      setMsgs(m => [
        ...m,
        {
          role: 'assistant',
          content: 'The assistant could not be reached. Check the connection and try again.',
          tone: 'muted',
        },
      ])
    }
    setBusy(false)
  }

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: cssOf(theme) }} />
      {!open ? (
        <button type="button" className="byk-as-btn" onClick={() => setOpen(true)} aria-haspopup="dialog">
          <span className="byk-as-dot" aria-hidden="true" />
          {title}
        </button>
      ) : (
        <div className="byk-as" role="dialog" aria-label={title}>
          <div className="byk-as-head">
            <span className="byk-as-dot" aria-hidden="true" />
            <strong>{title}</strong>
            <button type="button" className="byk-as-x" onClick={() => setOpen(false)} aria-label="Close">
              ×
            </button>
          </div>
          <div className="byk-as-list" ref={list} aria-live="polite">
            {msgs.map((m, i) => (
              <div key={i} className={`byk-as-m ${m.role === 'user' ? 'u' : 'a'} ${m.tone || ''}`}>
                {m.content}
              </div>
            ))}
            {busy && <div className="byk-as-typing">Writing an answer…</div>}
          </div>
          <div className="byk-as-foot">
            <textarea
              ref={input}
              value={q}
              maxLength={600}
              rows={1}
              placeholder="Ask how MyLogistics works…"
              aria-label="Your question"
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
            />
            <button type="button" className="byk-as-send" onClick={send} disabled={busy || !q.trim()}>
              Send
            </button>
          </div>
          <div className="byk-as-note">Answers cover MyLogistics only. Questions are kept to improve the service.</div>
        </div>
      )}
    </>
  )
}
