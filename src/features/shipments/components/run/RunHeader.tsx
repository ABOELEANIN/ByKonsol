'use client'
import { Badge, Btn, C, mono } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'
import type { Act } from '../../hooks/useRun'
import { canCancel, canPause, canResume, dur, type Run } from '../../lib/run'

const STATUS: Record<string, string> = {
  RUNNING: C.blue,
  PAUSED: C.amber,
  CANCELLED: C.muted,
  COMPLETED: C.green,
  FAILED: C.red,
}

/** The state of the run, and pausing, resuming or cancelling it. */
export function RunButtons({ st, busy, act }: { st: string; busy: boolean; act: Act }) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <Badge color={STATUS[st] || C.sec}>{st}</Badge>
      {canPause(st) && (
        <Btn small variant="ghost" color={C.amber} disabled={busy} onClick={() => act('fn_run_pause', {}, 'Paused')}>
          ❚❚ PAUSE
        </Btn>
      )}
      {canResume(st) && (
        <Btn small variant="ghost" color={C.green} disabled={busy} onClick={() => act('fn_run_resume', {}, 'Resumed')}>
          ▶ RESUME
        </Btn>
      )}
      {canCancel(st) && (
        <Btn
          small
          variant="ghost"
          color={C.red}
          disabled={busy}
          onClick={() => {
            const r = window.prompt('Cancel this run? Open steps will be skipped. Reason (optional):', '')
            if (r !== null) act('fn_run_cancel', { p_reason: r }, 'Run cancelled')
          }}
        >
          ✕ CANCEL
        </Btn>
      )}
    </div>
  )
}

/** Who started the run, when, and how long it takes. */
export function RunFacts({ run }: { run: Run }) {
  return (
    <div
      style={{
        padding: '10px 16px',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 18,
        fontFamily: mono,
        fontSize: 12,
        color: C.faint,
        letterSpacing: '0.03em',
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <span>
        STARTED BY: <b style={{ color: C.sec }}>{(run.trigger_type || 'FORM').toLowerCase()}</b>
      </span>
      <span>
        STARTED: <b style={{ color: C.sec }}>{run.started_at ? momentText(run.started_at) : '—'}</b>
      </span>
      <span>
        TOTAL TIME: <b style={{ color: C.text }}>{dur(run.started_at, run.completed_at)}</b>
        {!run.completed_at && run.flow_status !== 'CANCELLED' ? ' (so far)' : ''}
      </span>
      {run.flow_error && <span style={{ color: C.red }}>ERROR: {run.flow_error}</span>}
    </div>
  )
}
