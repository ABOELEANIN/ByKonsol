'use client'
import { forward } from '@/shared/lib/direction'
import { ReactNode, useRef, useState } from 'react'
import { C, mono } from '@/shared/ui/kit'

/** Position of a field on a 12-column form grid (x, w in columns; y, h in rows) */
export interface Lay {
  x: number
  y: number
  w: number
  h: number
}
const COLS = 12
const ROW = 30 // px per grid row (rows grow if the content needs more)
const GAP = 10

function defaultH(type: string): number {
  switch (type) {
    case 'LONG_TEXT':
    case 'TABLE':
      return 4
    case 'ATTACHMENT':
      return 3
    case 'OLE_OBJECT':
      return 7
    default:
      return 2
  }
}

function validLay(l: unknown): l is Lay {
  if (!l || typeof l !== 'object') return false
  const o = l as Partial<Lay>
  return [o.x, o.y, o.w, o.h].every(n => Number.isFinite(n))
}
function clampLay(l: Lay): Lay {
  const w = Math.max(1, Math.min(COLS, Math.round(l.w)))
  return {
    w,
    h: Math.max(1, Math.min(24, Math.round(l.h))),
    x: Math.max(0, Math.min(COLS - w, Math.round(l.x))),
    y: Math.max(0, Math.round(l.y)),
  }
}
const overlap = (a: Lay, b: Lay) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

const handleStyle = (accent: string, active: boolean, moving: boolean): React.CSSProperties => ({
  position: 'absolute',
  top: -14,
  insetInlineStart: 0,
  insetInlineEnd: 0,
  height: 14,
  cursor: moving ? 'grabbing' : 'grab',
  touchAction: 'none',
  background: active ? accent : `${accent}22`,
  border: 'none',
  borderRadius: '4px 4px 0 0',
  color: active ? 'var(--byk-bg)' : accent,
  fontFamily: mono,
  fontSize: 11,
  letterSpacing: '0.03em',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '0 6px',
  zIndex: 2,
})

/** Give every item a layout: keep saved ones, stack new ones below, full width */
export function withLayouts<T extends { id: string; type: string; layout?: unknown }>(items: T[]): Record<string, Lay> {
  const out: Record<string, Lay> = {}
  let bottom = 0
  items.forEach(i => {
    if (validLay(i.layout)) {
      out[i.id] = clampLay(i.layout)
      bottom = Math.max(bottom, out[i.id].y + out[i.id].h)
    }
  })
  items.forEach(i => {
    if (!out[i.id]) {
      out[i.id] = { x: 0, y: bottom, w: COLS, h: defaultH(i.type) }
      bottom += out[i.id].h
    }
  })
  return resolve(out, null)
}

/** Push overlapping items down so nothing sits on top of anything else; the moved item keeps its place */
function resolve(lays: Record<string, Lay>, fixed: string | null): Record<string, Lay> {
  const ids = Object.keys(lays).sort((a, b) =>
    a === fixed ? -1 : b === fixed ? 1 : lays[a].y - lays[b].y || lays[a].x - lays[b].x,
  )
  const placed: Lay[] = []
  const out: Record<string, Lay> = {}
  ids.forEach(id => {
    const l = { ...lays[id] }
    let hit = placed.find(p => overlap(p, l))
    while (hit) {
      l.y = hit.y + hit.h
      hit = placed.find(p => overlap(p, l))
    }
    placed.push(l)
    out[id] = l
  })
  return out
}

type Drag = { id: string; mode: 'move' | 'size'; sx: number; sy: number; start: Lay; colW: number }

type Item = { id: string; title: string; node: ReactNode }
type CellProps = {
  it: Item
  l: Lay
  /** What is done with this field at the moment */
  mode: Drag['mode'] | null
  editable?: boolean
  accent: string
  begin: (e: React.PointerEvent, id: string, mode: Drag['mode']) => void
  onKey: (e: React.KeyboardEvent) => void
}
function Cell({ it, l, mode, editable, accent, begin, onKey }: CellProps) {
  const active = mode !== null
  return (
    <div
      className="byk-fi"
      style={{
        gridColumn: `${l.x + 1} / span ${l.w}`,
        gridRow: `${l.y + 1} / span ${l.h}`,
        position: 'relative',
        ...(editable
          ? {
              outline: `1px dashed ${active ? accent : C.line}`,
              outlineOffset: 4,
              borderRadius: 4,
              background: active ? `${accent}0a` : undefined,
            }
          : {}),
      }}
    >
      {editable && (
        <button
          type="button"
          aria-label={`Move ${it.title}. Arrow keys move, Shift+arrow keys resize`}
          onPointerDown={e => begin(e, it.id, 'move')}
          onKeyDown={onKey}
          style={handleStyle(accent, active, mode === 'move')}
        >
          <span>⠿ {it.title.toUpperCase()}</span>
          <span>
            {l.w}/{COLS} · {l.h}R
          </span>
        </button>
      )}
      <div className="byk-fi-body">{it.node}</div>
      {editable && (
        <span
          role="presentation"
          onPointerDown={e => begin(e, it.id, 'size')}
          style={{
            position: 'absolute',
            insetInlineEnd: -6,
            bottom: -6,
            width: 14,
            height: 14,
            cursor: 'nwse-resize',
            touchAction: 'none',
            zIndex: 2,
            borderInlineEnd: `2px solid ${accent}`,
            borderBottom: `2px solid ${accent}`,
            borderEndEndRadius: 3,
          }}
        />
      )}
    </div>
  )
}

/** Lays out items on the grid; when `editable`, each item can be dragged by its bar and resized from its corner */
export function FormGrid({
  items,
  lays,
  editable,
  onChange,
  accent = C.blue,
}: {
  items: Item[]
  lays: Record<string, Lay>
  editable?: boolean
  onChange?: (next: Record<string, Lay>) => void
  accent?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const rows = Math.max(1, ...Object.values(lays).map(l => l.y + l.h))
  const RGAP = editable ? 22 : GAP

  function begin(e: React.PointerEvent, id: string, mode: Drag['mode']) {
    if (!editable || !box.current) return
    e.preventDefault()
    e.stopPropagation()
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    const colW = (box.current.getBoundingClientRect().width - GAP * (COLS - 1)) / COLS
    setDrag({ id, mode, sx: e.clientX, sy: e.clientY, start: lays[id], colW })
  }
  function moveTo(e: React.PointerEvent) {
    if (!drag || !onChange) return
    const dc = Math.round((forward() * (e.clientX - drag.sx)) / (drag.colW + GAP))
    const dr = Math.round((e.clientY - drag.sy) / (ROW + RGAP))
    const s = drag.start
    const next =
      drag.mode === 'move'
        ? clampLay({ ...s, x: s.x + dc, y: s.y + dr })
        : clampLay({ ...s, w: Math.min(COLS - s.x, s.w + dc), h: s.h + dr })
    const cur = lays[drag.id]
    if (cur.x === next.x && cur.y === next.y && cur.w === next.w && cur.h === next.h) return
    onChange(resolve({ ...lays, [drag.id]: next }, drag.id))
  }
  function key(e: React.KeyboardEvent, id: string) {
    if (!editable || !onChange) return
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-forward(), 0],
      ArrowRight: [forward(), 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    if (!d[e.key]) return
    e.preventDefault()
    const [dx, dy] = d[e.key],
      l = lays[id]
    const next = e.shiftKey
      ? clampLay({ ...l, w: Math.min(COLS - l.x, l.w + dx), h: l.h + dy })
      : clampLay({ ...l, x: l.x + dx, y: l.y + dy })
    onChange(resolve({ ...lays, [id]: next }, id))
  }

  return (
    <div
      ref={box}
      className="byk-fgrid"
      onPointerMove={moveTo}
      onPointerUp={() => setDrag(null)}
      onPointerCancel={() => setDrag(null)}
      style={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
        gridAutoRows: `minmax(${ROW}px, auto)`,
        rowGap: RGAP,
        columnGap: GAP,
        paddingTop: editable ? 14 : 0,
        minHeight: editable ? rows * (ROW + RGAP) + ROW * 2 : undefined,
        userSelect: drag ? 'none' : undefined,
        backgroundImage: editable
          ? `linear-gradient(calc(90deg * var(--byk-flip, 1)), ${accent}0d 1px, transparent 1px)`
          : undefined,
        backgroundSize: editable ? `calc((100% + ${GAP}px) / ${COLS}) 100%` : undefined,
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: FGRID_CSS }} />
      {items.map(it => {
        const l = lays[it.id]
        const mode = drag?.id === it.id ? drag.mode : null
        return l && <Cell key={it.id} {...{ it, l, mode, editable, accent, begin }} onKey={e => key(e, it.id)} />
      })}
    </div>
  )
}

const FGRID_CSS = `
        .byk-fgrid > .byk-fi { display: flex; flex-direction: column; min-width: 0 }
        .byk-fgrid > .byk-fi > .byk-fi-body { flex: 1; display: flex; flex-direction: column; min-height: 0 }
        .byk-fgrid > .byk-fi > .byk-fi-body > div { flex: 1; display: flex; flex-direction: column }
        .byk-fgrid textarea { flex: 1; min-height: 60px; resize: none }
        @media (max-width: 720px) { .byk-fgrid { display: flex !important; flex-direction: column } }
      `
