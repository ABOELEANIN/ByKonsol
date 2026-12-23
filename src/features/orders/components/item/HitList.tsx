'use client'
import { C, exo, mono } from '@/shared/ui/kit'
import type { Hit } from '../../lib/itemRules'

/** The goods and services that match the typed code, under the field */
export function HitList({
  hits,
  box,
  onPick,
}: {
  hits: Hit[]
  box: { left: number; top: number; width: number }
  onPick: (h: Hit) => void
}) {
  return (
    <div
      role="listbox"
      style={{
        position: 'fixed',
        left: box.left,
        top: box.top,
        width: box.width,
        maxHeight: 280,
        overflowY: 'auto',
        zIndex: 1200,
        background: 'var(--byk-bg)',
        border: '1px solid var(--byk-border)',
        borderRadius: 8,
        boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
      }}
    >
      {hits.map(h => (
        <div
          key={h.item_code}
          role="option"
          aria-selected={h.exact}
          onMouseDown={e => {
            e.preventDefault()
            onPick(h)
          }}
          style={{
            padding: '7px 10px',
            cursor: 'pointer',
            borderBottom: '1px solid var(--byk-border)',
            fontFamily: exo,
            fontSize: 13,
            color: C.text,
          }}
        >
          <span style={{ fontFamily: mono, fontSize: 12, color: C.blue }}>{h.item_code}</span>
          <span style={{ color: C.faint, fontFamily: mono, fontSize: 11 }}>
            {' '}
            · {h.base_uom}
            {h.status !== 'ACTIVE' ? ` · ${h.status}` : ''}
          </span>
          <div
            dir="auto"
            style={{
              color: C.sec,
              fontSize: 12,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {h.description}
          </div>
        </div>
      ))}
    </div>
  )
}
