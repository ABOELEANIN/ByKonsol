import { C, mono } from '@/shared/ui/kit'
import { arrowColor, arrowMiddle, arrowPath, arrowText, inPt, outPt } from '../../lib/canvas'
import { H } from '../flowShared'
import type { FlowB } from '../useFlowBuilder'

type Drawn = FlowB['drawn'][number]

function replayedLine(taken: boolean | undefined) {
  if (taken) return { color: C.green, width: 3, dashed: false, opacity: 1 }
  const refused = taken === false
  return { color: C.muted, width: 1.6, dashed: refused, opacity: refused ? 0.45 : 0.2 }
}

/** How an arrow is drawn: in a replayed run by whether the run took it, else by what it stands for */
function lineOf({ e, redirected }: Drawn, accent: string, taken: boolean | undefined, replayed: boolean) {
  if (replayed) return replayedLine(taken)
  const { is_else, fallback } = e.config || {}
  const dashed = !!(is_else || redirected || fallback)
  const color = redirected ? C.muted : arrowColor(e, is_else ? C.muted : accent)
  return { color, width: 1.6, dashed, opacity: 0.9 }
}

/** The lines of all arrows, and the one that is being drawn */
export function ArrowLines({ m }: { m: FlowB }) {
  const { accent, drawn, replay, rmap, linkTo, linking, nodeById } = m
  const from = linkTo && linking?.id ? nodeById(linking.id) : null
  return (
    <svg
      style={{
        position: 'absolute',
        // eslint-disable-next-line local/start-and-end -- part of the drawing, the same in every language
        left: -5000,
        top: -5000,
        width: 10000,
        height: 10000,
        overflow: 'visible',
        pointerEvents: 'none',
      }}
      viewBox="-5000 -5000 10000 10000"
    >
      <defs>
        <marker
          id="flowarr"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0,0 L10,5 L0,10 z" fill={accent} />
        </marker>
      </defs>
      {drawn.map(arrow => {
        const { e, a, b } = arrow
        const line = lineOf(arrow, accent, rmap.fired[e.id], !!replay)
        return (
          <path
            key={e.id}
            d={arrowPath(outPt(a, a.id === e.from_node ? e.branch : null), inPt(b))}
            fill="none"
            stroke={line.color}
            strokeWidth={line.width}
            strokeDasharray={line.dashed ? '5 4' : undefined}
            markerEnd="url(#flowarr)"
            opacity={line.opacity}
          />
        )
      })}
      {from && linkTo && (
        <path
          d={arrowPath(outPt(from, linking?.branch || null), linkTo)}
          fill="none"
          stroke={accent}
          strokeWidth={1.6}
          strokeDasharray="4 4"
        />
      )}
    </svg>
  )
}

/** The words on an arrow, and the + that puts a box in it */
export function ArrowLabel({ arrow, m }: { arrow: Drawn; m: FlowB }) {
  const { accent, allFields, ro, setEdgeEdit, setAdding } = m
  const { e, a, b } = arrow
  const { x: mx, y: my } = arrowMiddle(outPt(a, e.branch), inPt(b))
  const txt = arrowText(e, a, allFields)
  const col = arrowColor(e, C.muted)
  return (
    <div
      style={{
        position: 'absolute',
        left: mx,
        top: my,
        transform: 'translate(-50%,-50%)',
        display: 'flex',
        gap: 4,
        alignItems: 'center',
      }}
    >
      <button
        type="button"
        onPointerDown={ev => ev.stopPropagation()}
        onClick={() => setEdgeEdit(e)}
        title="Arrow settings and rules"
        style={{
          cursor: 'pointer',
          maxWidth: 180,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontFamily: mono,
          fontSize: 12,
          letterSpacing: '0.01em',
          color: col,
          border: `1px solid ${col}66`,
          background: C.surface,
          borderRadius: 999,
          padding: txt ? '2px 8px' : '2px 6px',
        }}
      >
        {txt || '⋯'}
      </button>
      {!ro && (
        <button
          type="button"
          onPointerDown={ev => ev.stopPropagation()}
          title="Insert a box here"
          onClick={() =>
            setAdding({
              kind: 'TASK',
              slot: {
                after: a.id,
                branch: e.branch,
                before: b.id,
                x: Math.round(mx),
                y: Math.round(my - H / 2),
              },
            })
          }
          style={{
            cursor: 'pointer',
            width: 18,
            height: 18,
            borderRadius: '50%',
            border: `1px dashed ${accent}`,
            background: C.bg,
            color: accent,
            fontSize: 13,
            lineHeight: '14px',
            padding: 0,
          }}
        >
          +
        </button>
      )}
    </div>
  )
}
