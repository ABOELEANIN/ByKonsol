'use client'
import type { Db } from '@/infra/supabase/types'
import { hourText, momentText } from '@/shared/lib/when'
import { lexLive, runLegalAction } from '../../data/platform'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Btn, C, errMsg, exo, mono, orb } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { LegalRow } from './legal-shared'

type State = 'running' | 'queued' | 'idle'
type CardProps = { supabase: Db; flash: (m: string, ok?: boolean) => void; onRunEnded: () => void }

/** What the engine does now, asked again every few seconds while it works */
function useEngine({ supabase, flash, onRunEnded }: CardProps) {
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
  return { live, busy, why, poll, act }
}

const time = (t: string | null | undefined) =>
  t ? hourText(t, undefined, { hour: '2-digit', minute: '2-digit' }) : '—'
function ago(t: string) {
  const m = Math.round((Date.now() - new Date(t).getTime()) / 60000)
  if (m < 1) return 'just now'
  return m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`
}
const dayTime = (t: string | null) =>
  t ? momentText(t, undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

const STATES: Record<State, { color: string; title: string }> = {
  running: { color: C.green, title: 'The engine is working' },
  queued: { color: C.amber, title: 'Run queued' },
  idle: { color: C.faint, title: 'The engine is idle' },
}
type Live = { live: LegalRow }
const Working = ({ live: { run } }: Live) => {
  const r = run || {}
  return (
    <>
      Started {time(r.started_at)} · {r.mode} · {r.items_added} registered · {r.searches} searches · {r.sources_polled}{' '}
      sources · {r.depth2_added} full-text notes
    </>
  )
}
const Queued = ({ live }: Live) => (
  <>
    Queued {ago(live.requested_at)}. It starts at the next scheduled check: <b>{dayTime(live.next_check_at)}</b>.
  </>
)
const Idle = ({ live }: Live) => (
  <>
    {live.run?.finished_at ? (
      <>
        Last run finished {ago(live.run.finished_at)} ({live.run.outcome || 'ok'}).{' '}
      </>
    ) : (
      'No runs yet. '
    )}
    Next scheduled run: <b>{dayTime(live.next_check_at)}</b>.
  </>
)
const DETAIL: Record<State, (p: Live) => ReactNode> = { running: Working, queued: Queued, idle: Idle }

const STEP: Record<string, string> = { Registered: C.green, Deadline: C.green, Finished: C.purple }
/** One line of what the engine did; the newest stands out while it works */
const Activity = ({ a, newest }: { a: LegalRow; newest: boolean }) => (
  <div
    style={{
      display: 'flex',
      gap: 12,
      padding: '5px 16px',
      fontFamily: exo,
      fontSize: 13,
      color: newest ? C.text : C.sec,
      alignItems: 'baseline',
    }}
  >
    <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, width: 46, flexShrink: 0 }}>{time(a.at)}</span>
    <span
      style={{
        width: 120,
        flexShrink: 0,
        color: STEP[a.step] ?? C.text,
      }}
    >
      {a.step}
    </span>
    <span dir="auto" style={{ wordBreak: 'break-word' }}>
      {a.detail}
    </span>
  </div>
)

type RunButtonProps = { state: State; busy: boolean; act: (fn: string, ok: string) => void }
function RunButton({ state, busy, act }: RunButtonProps) {
  if (state === 'queued')
    return (
      <Btn variant="ghost" onClick={() => act('fn_lex_cancel_request', 'Run cancelled')} disabled={busy}>
        CANCEL
      </Btn>
    )
  return (
    <Btn onClick={() => act('fn_lex_request_run', 'Run queued')} disabled={busy || state === 'running'}>
      {state === 'running' ? 'RUNNING…' : 'RUN NOW'}
    </Btn>
  )
}

export function EngineCard(p: CardProps) {
  const { live, busy, why, poll, act } = useEngine(p)
  if (!live) return <NoAnswer why={why} again={poll} />
  const state = live.state as State
  const running = state === 'running'
  const { color, title } = STATES[state] ?? STATES.idle
  const Detail = DETAIL[state]
  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${running ? C.green : C.border}`,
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
            animation: running ? 'lexpulse 1.4s ease-in-out infinite' : undefined,
          }}
        />
        <div style={{ flex: '1 1 320px' }}>
          <div style={{ fontFamily: orb, fontSize: 15, color: C.text }}>{title}</div>
          <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 3 }}>
            {Detail && <Detail live={live} />}
          </div>
        </div>
        <RunButton state={state} busy={busy} act={act} />
      </div>
      {live.activity.length > 0 && (
        <div
          role="log"
          aria-live="polite"
          aria-label="What the engine is doing"
          style={{ borderTop: `1px solid ${C.border}`, maxHeight: 260, overflowY: 'auto', padding: '6px 0' }}
        >
          {live.activity.map((a: LegalRow, i: number) => (
            <Activity key={a.id} a={a} newest={i === 0 && running} />
          ))}
        </div>
      )}
    </div>
  )
}
