'use client'
import { C, mono } from '@/components/ui/kit'
import { AI_PALETTE, KIND, Kind, PALETTE } from './flowShared'

// Left column of the workflow editor: boxes to drag onto the canvas, AI boxes, sticky note, shortcuts.
export function FlowPalette({
  ai,
  onAdd,
  onNote,
}: {
  ai: { connected: boolean; model: string; can_set: boolean } | null
  onAdd: (k: Kind) => void
  onNote: () => void
}) {
  return (
    <div style={{ width: 150, flex: '0 0 150px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
        DRAG ONTO THE CANVAS
      </div>
      {PALETTE.map(k => (
        <button
          key={k}
          type="button"
          draggable
          onDragStart={e => e.dataTransfer.setData('text/flow-kind', k)}
          onClick={() => onAdd(k)}
          title={KIND[k].hint}
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            cursor: 'grab',
            textAlign: 'left',
            padding: '7px 8px',
            borderRadius: 8,
            border: `1px solid ${KIND[k].color}44`,
            background: `${KIND[k].color}10`,
            color: C.text,
          }}
        >
          <span
            aria-hidden
            style={{
              width: 22,
              height: 22,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              background: `${KIND[k].color}26`,
              color: KIND[k].color,
              fontSize: 13,
            }}
          >
            {KIND[k].icon}
          </span>
          <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em' }}>{KIND[k].label}</span>
        </button>
      ))}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontFamily: mono,
          fontSize: 12,
          color: C.faint,
          letterSpacing: '0.03em',
          marginTop: 6,
        }}
      >
        AI AND BUILDING BLOCKS{' '}
        {ai && (
          <span
            title={ai.connected ? 'AI connected' : 'No AI key yet: AI boxes take their fallback arrow'}
            style={{ width: 7, height: 7, borderRadius: '50%', background: ai.connected ? C.green : C.amber }}
          />
        )}
      </div>
      {AI_PALETTE.map(k => (
        <button
          key={k}
          type="button"
          draggable
          onDragStart={e => e.dataTransfer.setData('text/flow-kind', k)}
          onClick={() => onAdd(k)}
          title={KIND[k].hint}
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            cursor: 'grab',
            textAlign: 'left',
            padding: '7px 8px',
            borderRadius: 8,
            border: `1px solid ${KIND[k].color}44`,
            background: `${KIND[k].color}10`,
            color: C.text,
          }}
        >
          <span
            aria-hidden
            style={{
              width: 22,
              height: 22,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              background: `${KIND[k].color}26`,
              color: KIND[k].color,
              fontSize: 13,
            }}
          >
            {KIND[k].icon}
          </span>
          <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em' }}>{KIND[k].label}</span>
        </button>
      ))}
      <button
        type="button"
        draggable
        onDragStart={e => e.dataTransfer.setData('text/flow-kind', 'NOTE')}
        onClick={onNote}
        title="A coloured note to explain a path to your team"
        style={{
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          cursor: 'grab',
          textAlign: 'left',
          padding: '7px 8px',
          borderRadius: 8,
          border: `1px dashed ${C.amber}88`,
          background: `${C.amber}0c`,
          color: C.text,
        }}
      >
        <span
          aria-hidden
          style={{
            width: 22,
            height: 22,
            borderRadius: 4,
            display: 'grid',
            placeItems: 'center',
            background: `${C.amber}30`,
            color: C.amber,
            fontSize: 13,
          }}
        >
          ✎
        </span>
        <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: '0.03em' }}>STICKY NOTE</span>
      </button>
      <div style={{ fontSize: 12, color: C.faint, lineHeight: 1.55, marginTop: 6 }}>
        Drag a box's bottom dot onto another box to draw an arrow. Shift + click or Shift + drag selects several boxes.
        <br />
        <br />
        Ctrl+Z undo · Ctrl+Y redo · Ctrl+C / Ctrl+V copy and paste · Ctrl+D duplicate · Ctrl+G folder · Delete removes ·
        Ctrl + scroll zooms · 0 fits.
      </div>
    </div>
  )
}
