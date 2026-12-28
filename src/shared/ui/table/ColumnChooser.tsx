import { useLayoutEffect, useState } from 'react'
import { SIZES, effectiveOrder, stepped, toggled, type Meta } from '@/shared/lib/tableLayout'
import { ForEveryone } from './ForEveryone'
import { snapshot } from './headerEvents'
import { btn } from './look'
import type { Layouts } from './useLayouts'

const tableOf = (h: string) => document.querySelector<HTMLTableElement>(`table[data-tk="${h}"]`)

const headAndRow = (h: string) => {
  const t = tableOf(h)
  const heads = Array.from(t?.tHead?.rows[0]?.cells ?? [])
  return { heads, cells: Array.from(t?.tBodies[0]?.rows ?? []).find(r => r.cells.length === heads.length)?.cells }
}

/** A column without a name is called after what stands in it. */
function shownNames({ h, labels }: Meta): Record<string, string> {
  const { heads, cells } = headAndRow(h)
  const nameOf = (l: string, i: number) => {
    if (!heads[i] || heads[i].textContent?.trim()) return l
    const cell = cells?.[i]
    if (cell?.querySelector('input[type="checkbox"], input[type="radio"]')) return 'SELECTION'
    return cell?.querySelector('button, a') || i === labels.length - 1 ? 'ACTIONS' : l
  }
  return Object.fromEntries(labels.map((l, i) => [l, nameOf(l, i)]))
}

function sizeNow(h: string) {
  const cell = tableOf(h)?.tBodies[0]?.rows[0]?.cells[0]
  return Math.round(parseFloat(cell ? getComputedStyle(cell).fontSize : '')) || SIZES.plain
}

function FontSize({ size, set }: { size: number; set: (px: number) => void }) {
  return (
    <div role="group" aria-label="FONT SIZE" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
      <span style={{ flex: 1, fontSize: 13, color: 'var(--byk-text)' }}>FONT SIZE</span>
      <button
        type="button"
        style={{ ...btn, padding: '1px 9px' }}
        disabled={size <= SIZES.min}
        onClick={() => set(size - 1)}
        aria-label="Smaller letters"
      >
        −
      </button>
      <span translate="no" style={{ minWidth: 22, textAlign: 'center', fontSize: 13 }}>
        {size}
      </span>
      <button
        type="button"
        style={{ ...btn, padding: '1px 9px' }}
        disabled={size >= SIZES.max}
        onClick={() => set(size + 1)}
        aria-label="Larger letters"
      >
        +
      </button>
    </div>
  )
}

type LineProps = {
  l: string
  on: boolean
  /** The only column still shown: it stays */
  last: boolean
  canMove: (dir: -1 | 1) => boolean
  toggle: () => void
  move: (dir: -1 | 1) => void
}
function ColumnLine({ l, on, last, canMove, toggle, move }: LineProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '3px 0',
        borderBottom: '1px solid var(--byk-muted)',
      }}
    >
      <input type="checkbox" checked={on} onChange={toggle} disabled={last} aria-label={`Show ${l}`} />
      <span
        style={{
          flex: 1,
          fontSize: 13,
          color: on ? 'var(--byk-text)' : 'var(--byk-dim)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
        title={l}
      >
        {l}
      </span>
      <button
        type="button"
        style={{ ...btn, padding: '1px 6px' }}
        disabled={!canMove(-1)}
        onClick={() => move(-1)}
        aria-label={`Move ${l} left`}
      >
        ↑
      </button>
      <button
        type="button"
        style={{ ...btn, padding: '1px 6px' }}
        disabled={!canMove(1)}
        onClick={() => move(1)}
        aria-label={`Move ${l} right`}
      >
        ↓
      </button>
    </div>
  )
}

/** Shows, hides and moves the columns of one table. */
export function ColumnChooser({
  meta,
  layouts,
  isSuperAdmin,
  onDone,
}: {
  meta: Meta
  layouts: Layouts
  isSuperAdmin: boolean
  onDone: () => void
}) {
  const { prefs, defaults, update, resetOne, note } = layouts
  const pref = prefs[meta.h]
  const order = effectiveOrder(meta.labels, pref)
  const hidden = new Set(pref?.hidden || [])
  const names = shownNames(meta)
  // nobody chose a size: the one the table has, read again once a chosen one is taken back
  const [plain, setPlain] = useState(() => sizeNow(meta.h))
  useLayoutEffect(() => {
    if (pref?.size === undefined) setPlain(sizeNow(meta.h))
  }, [meta.h, pref?.size])

  const move = (label: string, dir: -1 | 1) => {
    const table = tableOf(meta.h)
    const widths = table ? snapshot(table, meta.labels, pref) : {}
    update(meta.h, p => {
      const next = stepped(meta.labels, p, label, dir)
      return next ? { ...p, order: next, widths: { ...widths, ...(p.widths || {}) } } : p
    })
  }
  const toggle = (label: string) => update(meta.h, p => ({ ...p, hidden: toggled(meta.labels, p, label) }))

  return (
    <div
      style={{
        position: 'absolute',
        top: 26,
        insetInlineEnd: 0,
        width: 270,
        maxHeight: '60vh',
        overflow: 'auto',
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 8,
        boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
        padding: 10,
        fontFamily: "'Poppins',sans-serif",
      }}
    >
      <div
        style={{
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
          marginBottom: 8,
          lineHeight: 1.5,
        }}
      >
        TICK TO SHOW. ↑ ↓ OR DRAG A HEADER TO MOVE. CLICK A HEADER TO SORT. DRAG THE LINE BETWEEN TWO HEADERS TO CHANGE
        THE WIDTH.
      </div>
      <FontSize size={pref?.size ?? plain} set={size => update(meta.h, p => ({ ...p, size }))} />
      {order.map((l, i) => (
        <ColumnLine
          key={l}
          l={names[l]}
          on={!hidden.has(l)}
          last={!hidden.has(l) && meta.labels.length - hidden.size <= 1}
          canMove={dir => (dir < 0 ? i > 0 : i < order.length - 1)}
          toggle={() => toggle(l)}
          move={dir => move(l, dir)}
        />
      ))}
      <div style={{ display: 'flex', gap: 6, marginTop: 10, justifyContent: 'space-between' }}>
        <button
          type="button"
          style={btn}
          onClick={() => resetOne(meta.h)}
          title={defaults[meta.h] ? 'Go back to the default layout' : 'Go back to the plain table'}
        >
          RESET TABLE
        </button>
        <button type="button" style={btn} onClick={() => onDone()}>
          DONE
        </button>
      </div>
      {isSuperAdmin && <ForEveryone h={meta.h} layouts={layouts} />}
      {note && (
        <div role="status" style={{ marginTop: 8, fontSize: 12, color: 'var(--byk-sub)' }}>
          {note}
        </div>
      )}
    </div>
  )
}
