import { effectiveOrder, stepped, toggled, type Meta } from '@/shared/lib/tableLayout'
import { ForEveryone } from './ForEveryone'
import { snapshot } from './headerEvents'
import { btn } from './look'
import type { Layouts } from './useLayouts'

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

  const move = (label: string, dir: -1 | 1) => {
    const table = document.querySelector<HTMLTableElement>(`table[data-tk="${meta.h}"]`)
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
        TICK TO SHOW. ↑ ↓ OR DRAG A HEADER TO MOVE. DRAG A HEADER&apos;S RIGHT EDGE TO RESIZE.
      </div>
      {order.map((l, i) => (
        <ColumnLine
          key={l}
          l={l}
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
