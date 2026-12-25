import { C, mono } from '@/shared/ui/kit'
import type { FlowB } from '../useFlowBuilder'
import { ToolButton } from './ToolButton'

/** The whole workflow in small; a click goes there */
export function MiniMap({ m, mm }: { m: FlowB; mm: NonNullable<FlowB['mm']> }) {
  const { accent, mmItems, mmJump, pan, zoom, box } = m
  return (
    <div
      onPointerDown={e => e.stopPropagation()}
      style={{
        position: 'absolute',
        insetInlineStart: 10,
        bottom: 10,
        padding: 4,
        borderRadius: 8,
        background: C.surface,
        border: `1px solid ${C.border}`,
        opacity: 0.95,
      }}
    >
      <svg
        width={mm.w}
        height={mm.h}
        style={{ display: 'block', cursor: 'pointer' }}
        aria-label="Map of the whole workflow; click to jump"
        onPointerDown={e => {
          mmJump(e)
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={e => {
          if (e.buttons === 1) mmJump(e)
        }}
      >
        {mmItems.map((i, k) => (
          <rect
            key={k}
            x={(i.x - mm.x0) * mm.s}
            y={(i.y - mm.y0) * mm.s}
            width={Math.max(2, i.w * mm.s)}
            height={Math.max(2, i.h * mm.s)}
            rx={1.5}
            fill={i.s ? accent : i.c}
            opacity={i.s ? 0.95 : 0.6}
          />
        ))}
        <rect
          x={(-pan.x / zoom - mm.x0) * mm.s}
          y={(-pan.y / zoom - mm.y0) * mm.s}
          width={(box.w / zoom) * mm.s}
          height={(box.h / zoom) * mm.s}
          fill={`${accent}14`}
          stroke={accent}
          strokeWidth={1}
          rx={2}
        />
      </svg>
    </div>
  )
}

/** Undo, redo and zoom */
export function ViewTools({ m }: { m: FlowB }) {
  const { ro, busy, undo, redo, undoCount, redoCount, zoom, zoomAt, fit } = m
  const steps = undoCount ? ` · ${undoCount} step${undoCount > 1 ? 's' : ''}` : ''
  return (
    <div
      style={{ position: 'absolute', insetInlineEnd: 10, bottom: 10, display: 'flex', gap: 4, alignItems: 'center' }}
      onPointerDown={e => e.stopPropagation()}
    >
      <ToolButton label="↶" onClick={undo} disabled={ro || busy || !undoCount} title={`Undo (Ctrl+Z)${steps}`} />
      <ToolButton label="↷" onClick={redo} disabled={ro || busy || !redoCount} title="Redo (Ctrl+Y)" />
      <span style={{ width: 6 }} />
      <ToolButton label="−" onClick={() => zoomAt(zoom * 0.85)} title="Zoom out" />
      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, minWidth: 34, textAlign: 'center' }}>
        {Math.round(zoom * 100)}%
      </span>
      <ToolButton label="+" onClick={() => zoomAt(zoom * 1.15)} title="Zoom in" />
      <ToolButton label="FIT" onClick={fit} title="Show the whole workflow (0)" />
    </div>
  )
}
