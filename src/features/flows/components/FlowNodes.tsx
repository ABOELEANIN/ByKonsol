'use client'
import { AppIcon } from '@/shared/ui/PageIcon'
import { Sign } from '@/shared/ui/Sign'
import { WORKFLOW_ICONS } from '@/shared/ui/toolIcons'
import type { FlowB } from './useFlowBuilder'
import { Badge, C, exo, mono } from '@/shared/ui/kit'
import { RUN_COLOR, RUN_WORD, dur } from './FlowDebug'
import { boxText } from '../lib/boxText'
import { speedKey } from '../lib/flowGraph'
import { BRANCHING, H, KIND, W, branchLabel } from './flowShared'

type Box = FlowB['visible'][number]
type RunState = FlowB['rmap']['flow'][string]
type Mark = NonNullable<FlowB['diff']>['marks'][string]

/** The colour of the edge of a box: its state in the run that is replayed, else what needs attention first. */
function edgeOf(m: FlowB, n: Box, run: RunState | undefined, mark: Mark | undefined, worst: string | null) {
  if (m.replay) return (run && RUN_COLOR[run.status]) || C.border
  const reasons: [unknown, string][] = [
    [m.sel.has(n.id), m.accent],
    [mark === 'ADDED', C.green],
    [mark === 'CHANGED', C.amber],
    [worst, worst || ''],
    [m.hover === n.id, m.accent],
    [m.slowest === n.id, C.red],
  ]
  return reasons.find(([yes]) => yes)?.[1] ?? `${KIND[n.kind].color}66`
}
/** In a replay the boxes that were not reached, or passed over, step back. */
const shownIn = (run: RunState | undefined) => (!run ? 0.35 : run.status === 'SKIPPED' ? 0.5 : 1)
const isBusy = (run: RunState | undefined) => run?.status === 'ACTIVE' || run?.status === 'RETRY'

function RunBadge({ n, run }: { n: Box; run: RunState }) {
  const answered = run.outcome && run.status === 'DONE'
  return (
    <Badge color={RUN_COLOR[run.status]}>
      {RUN_WORD[run.status] || run.status}
      {answered ? ` · ${branchLabel(n, run.outcome as 'YES' | 'NO')}` : ''} {dur(run.entered_at, run.done_at)}
    </Badge>
  )
}

/** How long the box takes on average, and how many wait in it now. */
function SpeedBadges({ m, n }: { m: FlowB; n: Box }) {
  const sp = m.speed?.[speedKey(n)]
  if (!sp) return null
  const hours = Number(sp.avg)
  return (
    <>
      {sp.avg != null && (
        <Badge color={m.slowest === n.id ? C.red : C.sec}>
          AVG {hours < 1 ? `${Math.round(hours * 60)}M` : `${sp.avg}H`}
        </Badge>
      )}
      {!!sp.running && <Badge color={C.blue}>{sp.running} NOW</Badge>}
    </>
  )
}

const oneLine = { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const

function Problems({ errs, color }: { errs: ReturnType<FlowB['issueFor']>; color: string }) {
  return (
    <span
      role="img"
      aria-label={errs.map(i => i.message).join('. ')}
      title={errs.map(i => `• ${i.message}`).join('\n')}
      style={{
        position: 'absolute',
        // eslint-disable-next-line local/start-and-end -- part of the drawing, the same in every language
        right: -8,
        top: -8,
        minWidth: 18,
        height: 18,
        padding: '0 4px',
        boxSizing: 'border-box',
        borderRadius: 9,
        display: 'grid',
        placeItems: 'center',
        background: color,
        color: '#111',
        fontFamily: mono,
        fontSize: 12,
        fontWeight: 700,
        border: `2px solid ${C.bg}`,
      }}
    >
      {color === C.red ? '!' : '?'}
      {errs.length > 1 ? errs.length : ''}
    </span>
  )
}

/** Where the arrows leave a box: one point below it, or one for each answer. */
const WAYS = [
  { b: 'YES', left: W / 2 - 60, color: C.green, word: W / 2 - 60 - 22 },
  { b: 'NO', left: W / 2 + 60, color: C.red, word: W / 2 + 60 - 14 },
] as const
function WaysOut({ m, n }: { m: FlowB; n: Box }) {
  const branching = BRANCHING.includes(n.kind)
  const ways = branching ? WAYS : [{ b: null, left: W / 2, color: m.accent }]
  return (
    <>
      {n.kind !== 'END' &&
        !m.ro &&
        ways.map(({ b, left, color }) => (
          <span
            key={b || 'out'}
            title={b ? `Drag to draw the ${branchLabel(n, b)} arrow` : 'Drag to draw an arrow'}
            onPointerDown={e => m.onDown(e, 'link', n.id, b)}
            style={{
              position: 'absolute',
              left: left - 7,
              top: H - 7,
              width: 14,
              height: 14,
              borderRadius: '50%',
              cursor: 'crosshair',
              background: color,
              border: `2px solid ${C.surface}`,
            }}
          />
        ))}
      {branching &&
        WAYS.map(({ b, word, color }) => (
          <span key={b} style={{ position: 'absolute', left: word, top: H + 9, fontFamily: mono, fontSize: 11, color }}>
            {branchLabel(n, b)}
          </span>
        ))}
    </>
  )
}

/** The words of a box: what kind it is, its name and what it does. */
function BoxWords({ m, n, run, mark }: { m: FlowB; n: Box; run?: RunState; mark?: Mark }) {
  const k = KIND[n.kind]
  const sub = boxText(n, m.stepOf(n), m)
  const unfinished = /NOT ASSIGNED|nobody|No rule|No web|yet$/.test(sub)
  return (
    <span style={{ flex: 1, minWidth: 0 }}>
      <span style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
        <Badge color={k.color}>{k.label}</Badge>
        {mark && !m.replay && (
          <Badge color={mark === 'ADDED' ? C.green : C.amber}>{mark === 'ADDED' ? 'NEW' : 'CHANGED'}</Badge>
        )}
        {run && <RunBadge n={n} run={run} />}
        {n.config?.pin && (
          <span title="Pinned output: test runs reuse it" aria-label="Pinned">
            <Sign name="pin" />
          </span>
        )}
        <SpeedBadges m={m} n={n} />
      </span>
      <span style={{ ...oneLine, fontFamily: exo, fontWeight: 600, fontSize: 14, color: C.text, marginTop: 4 }}>
        {m.title(n)}
      </span>
      <span style={{ ...oneLine, fontSize: 12, color: unfinished ? C.amber : C.faint, marginTop: 3 }}>{sub}</span>
    </span>
  )
}

/** Where an arrow comes in */
const WayIn = ({ color }: { color: string }) => (
  <span
    aria-hidden
    style={{
      position: 'absolute',
      left: W / 2 - 5,
      top: -6,
      width: 10,
      height: 10,
      borderRadius: '50%',
      background: C.bg,
      border: `1.5px solid ${color}`,
    }}
  />
)
const worstOf = (errs: { severity: string }[]) =>
  !errs.length ? null : errs.some(i => i.severity === 'ERROR') ? C.red : C.amber
/** A ring in the colour of the state while a run is looked at, else in the colour of the box */
const glowOf = (status: string | undefined, color: string) =>
  status && RUN_COLOR[status] ? `0 0 0 3px ${RUN_COLOR[status]}22` : `0 0 0 1px ${color}10`

const runLook = (run: Parameters<typeof shownIn>[0]) => ({
  opacity: shownIn(run),
  animation: isBusy(run) ? 'bykPulse 1.4s ease-in-out infinite' : undefined,
})

const runOf = (m: FlowB, id: string) => (m.replay ? m.rmap.flow[id] : undefined)

function FlowBox({ m, n }: { m: FlowB; n: Box }) {
  const { accent, replay, onDown } = m
  const k = KIND[n.kind],
    errs = m.issueFor(n.id),
    picked = m.sel.has(n.id),
    mark = m.diff?.marks[n.id],
    run = runOf(m, n.id)
  const worst = worstOf(errs)
  return (
    <div
      data-node={n.id}
      onPointerDown={e => onDown(e, 'node', n.id)}
      style={{
        position: 'absolute',
        left: n.pos_x - W / 2,
        top: n.pos_y,
        width: W,
        height: H,
        boxSizing: 'border-box',
        cursor: 'pointer',
        userSelect: 'none',
        background: picked ? `color-mix(in srgb, ${accent} 10%, var(--byk-surface))` : C.surface,
        border: `${picked || mark ? 2 : 1.5}px solid ${edgeOf(m, n, run, mark, worst)}`,
        borderRadius: ['START', 'END'].includes(n.kind) ? 30 : 12,
        padding: '10px 12px',
        boxShadow: `${glowOf(run?.status, k.color)}, 0 8px 20px rgba(0,0,0,0.22)`,
        display: 'flex',
        gap: 10,
        ...(replay && runLook(run)),
      }}
    >
      <AppIcon name={WORKFLOW_ICONS[n.kind]} size={34} />
      <BoxWords m={m} n={n} run={run} mark={mark} />
      {worst && <Problems errs={errs} color={worst} />}
      {n.kind !== 'START' && <WayIn color={accent} />}
      <WaysOut m={m} n={n} />
    </div>
  )
}

export default function FlowNodes({ m }: { m: FlowB }) {
  return (
    <>
      {m.visible.map(n => (
        <FlowBox key={n.id} m={m} n={n} />
      ))}
    </>
  )
}
