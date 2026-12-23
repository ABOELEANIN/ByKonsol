'use client'
import { Badge, Btn, C, exo, mono } from '@/shared/ui/kit'
import type { Act } from '../../hooks/useRun'
import { boxName, canRewind, canSkip, dur, isSlowest, slowestTime, type RunBox, type RunView } from '../../lib/run'

const FLOW: Record<string, string> = {
  ACTIVE: C.blue,
  WAITING: '#14B8A6',
  RETRY: C.amber,
  DONE: C.green,
  SKIPPED: C.faint,
  FAILED: C.red,
}

type Doing = { busy: boolean; act: Act }

function BoxButtons({ f, kind, name, st, busy, act }: Doing & { f: RunBox; kind?: string; name: string; st: string }) {
  return (
    <>
      {f.status === 'FAILED' && (
        <Btn
          small
          variant="ghost"
          color={C.green}
          disabled={busy}
          onClick={() => act('fn_run_retry', { p_node: f.node_id }, 'Trying again')}
        >
          RETRY
        </Btn>
      )}
      {canSkip(f) && (
        <Btn
          small
          variant="ghost"
          color={C.amber}
          disabled={busy}
          onClick={() => act('fn_run_skip', { p_node: f.node_id }, 'Skipped', 'Skip this box and carry on?')}
        >
          SKIP
        </Btn>
      )}
      {canRewind(f, kind, st) && (
        <Btn
          small
          variant="ghost"
          color={C.purple}
          disabled={busy}
          onClick={() =>
            act(
              'fn_run_rewind',
              { p_node: f.node_id },
              'Rewound',
              `Rewind to "${name}"? Everything that happened after it will run again.`,
            )
          }
        >
          ⟲ REWIND HERE
        </Btn>
      )}
    </>
  )
}

function BoxRow({ f, view, slowest, busy, act }: Doing & { f: RunBox; view: RunView; slowest: number }) {
  const n = view.nodes.find(x => x.id === f.node_id)
  const name = boxName(view, f.node_id)
  const isSlow = isSlowest(f, slowest)
  return (
    <tr style={{ borderBottom: `1px solid ${C.border}` }}>
      <td style={{ padding: '8px 12px' }}>
        <Badge color={C.sec}>{n?.kind || '?'}</Badge> <span style={{ color: C.text, fontFamily: exo }}>{name}</span>
        {f.outcome && (
          <span style={{ marginLeft: 6 }}>
            <Badge color={f.outcome === 'YES' ? C.green : C.red}>
              {n?.kind === 'APPROVAL' ? (f.outcome === 'YES' ? 'APPROVED' : 'REJECTED') : f.outcome}
            </Badge>
          </span>
        )}
        {f.last_error && (
          <div style={{ fontSize: 13, color: C.red, marginTop: 3 }}>
            {f.last_error}
            {f.attempts ? ` · attempt ${f.attempts}` : ''}
          </div>
        )}
        {f.status === 'WAITING' && f.wait_until && (
          <div style={{ fontSize: 13, color: '#14B8A6', marginTop: 3 }}>
            Continues {new Date(f.wait_until).toLocaleString()}
          </div>
        )}
      </td>
      <td style={{ padding: '8px 12px' }}>
        <Badge color={FLOW[f.status] || C.sec}>{f.status}</Badge>
      </td>
      <td style={{ padding: '8px 12px', color: C.muted, whiteSpace: 'nowrap' }}>
        {new Date(f.entered_at).toLocaleString()}
      </td>
      <td style={{ padding: '8px 12px', color: C.muted, whiteSpace: 'nowrap' }}>
        {f.done_at ? new Date(f.done_at).toLocaleString() : '—'}
      </td>
      <td
        style={{
          padding: '8px 12px',
          color: isSlow ? C.red : C.sec,
          fontFamily: mono,
          whiteSpace: 'nowrap',
        }}
      >
        {f.status === 'SKIPPED' ? '—' : dur(f.entered_at, f.done_at)}
        {isSlow ? ' · SLOWEST' : ''}
      </td>
      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', textAlign: 'right' }}>
        <BoxButtons f={f} kind={n?.kind} name={name} st={view.run.flow_status || ''} busy={busy} act={act} />
      </td>
    </tr>
  )
}

/** Every box the run has reached, with its state and times. */
export function BoxTable({ view, busy, act }: Doing & { view: RunView }) {
  const slowest = slowestTime(view.flow)
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
      <thead>
        <tr>
          {['BOX', 'STATUS', 'REACHED', 'FINISHED', 'TIME', ''].map(h => (
            <th
              key={h}
              style={{
                textAlign: 'left',
                padding: '8px 12px',
                fontFamily: mono,
                fontSize: 12,
                color: C.faint,
                letterSpacing: '0.03em',
                borderBottom: `1px solid ${C.border}`,
              }}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {view.flow.map(f => (
          <BoxRow key={f.node_id} f={f} view={view} slowest={slowest} busy={busy} act={act} />
        ))}
      </tbody>
    </table>
  )
}
