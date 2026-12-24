'use client'
import type { Db } from '@/infra/supabase/types'
import { lexLive, runLegalAction } from '../../data/platform'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Btn, C, errMsg, exo, mono, orb } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { LegalRow } from './legal-shared'

export function EngineCard({
  supabase,
  flash,
  onRunEnded,
}: {
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  onRunEnded: () => void
}) {
  const [live, setLive] = useState<LegalRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const prev = useRef<string | null>(null)
  const poll = useCallback(async () => {
    const { data, error } = await lexLive(supabase)
    setWhy(error ? errMsg(error) : '')
    if (error) return
    setLive(data)
    if (prev.current === 'running' && data.state !== 'running') onRunEnded()
    prev.current = data.state
  }, [onRunEnded, supabase])
  useEffect(() => {
    poll()
    const ms = live?.state === 'running' || live?.state === 'queued' ? 5000 : 30000
    const t = setInterval(poll, ms)
    return () => clearInterval(t)
  }, [poll, live?.state])
  const act = async (fn: string, ok: string) => {
    setBusy(true)
    const { data, error } = await runLegalAction(supabase, fn)
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    setLive(data)
    flash(ok)
  }
  if (!live) return <NoAnswer why={why} again={poll} />
  const r = live.run || {}
  const state = live.state as 'running' | 'queued' | 'idle'
  const color = state === 'running' ? C.green : state === 'queued' ? C.amber : C.faint
  const time = (t: string | null) =>
    t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'
  const ago = (t: string) => {
    const m = Math.round((Date.now() - new Date(t).getTime()) / 60000)
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`
  }
  const next = live.next_check_at ? new Date(live.next_check_at) : null
  const nextText = next ? next.toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${state === 'running' ? C.green : C.border}`,
        borderRadius: 10,
        overflow: 'hidden',
      }}
    >
      <style
        dangerouslySetInnerHTML={{
          __html:
            '@keyframes lexpulse{0%,100%{opacity:1}50%{opacity:.25}}@media (prefers-reduced-motion: reduce){.lex-dot{animation:none!important}}',
        }}
      />
      <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <span
          className="lex-dot"
          aria-hidden
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: color,
            animation: state === 'running' ? 'lexpulse 1.4s ease-in-out infinite' : undefined,
          }}
        />
        <div style={{ flex: '1 1 320px' }}>
          <div style={{ fontFamily: orb, fontSize: 15, color: C.text }}>
            {state === 'running' ? 'The engine is working' : state === 'queued' ? 'Run queued' : 'The engine is idle'}
          </div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 3 }}>
            {state === 'running' && (
              <>
                Started {time(r.started_at ?? null)} · {r.mode} · {r.items_added} registered · {r.searches} searches ·{' '}
                {r.sources_polled} sources · {r.depth2_added} full-text notes
              </>
            )}
            {state === 'queued' && (
              <>
                Queued {ago(live.requested_at)}. It starts at the next scheduled check: <b>{nextText}</b>.
              </>
            )}
            {state === 'idle' && (
              <>
                {r.finished_at ? (
                  <>
                    Last run finished {ago(r.finished_at)} ({r.outcome || 'ok'}).{' '}
                  </>
                ) : (
                  'No runs yet. '
                )}
                Next scheduled run: <b>{nextText}</b>.
              </>
            )}
          </div>
        </div>
        {state === 'queued' ? (
          <Btn variant="ghost" onClick={() => act('fn_lex_cancel_request', 'Run cancelled')} disabled={busy}>
            CANCEL
          </Btn>
        ) : (
          <Btn onClick={() => act('fn_lex_request_run', 'Run queued')} disabled={busy || state === 'running'}>
            {state === 'running' ? 'RUNNING…' : 'RUN NOW'}
          </Btn>
        )}
      </div>
      {live.activity.length > 0 && (
        <div
          role="log"
          aria-live="polite"
          aria-label="What the engine is doing"
          style={{ borderTop: `1px solid ${C.border}`, maxHeight: 260, overflowY: 'auto', padding: '6px 0' }}
        >
          {live.activity.map((a: LegalRow, i: number) => (
            <div
              key={a.id}
              style={{
                display: 'flex',
                gap: 12,
                padding: '5px 16px',
                fontFamily: exo,
                fontSize: 13,
                color: i === 0 && state === 'running' ? C.text : C.sec,
                alignItems: 'baseline',
              }}
            >
              <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, width: 46, flexShrink: 0 }}>
                {time(a.at)}
              </span>
              <span
                style={{
                  width: 120,
                  flexShrink: 0,
                  color:
                    a.step === 'Registered' || a.step === 'Deadline'
                      ? C.green
                      : a.step === 'Finished'
                        ? C.purple
                        : C.text,
                }}
              >
                {a.step}
              </span>
              <span dir="auto" style={{ wordBreak: 'break-word' }}>
                {a.detail}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
