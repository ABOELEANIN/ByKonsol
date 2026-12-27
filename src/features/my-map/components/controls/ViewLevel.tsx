import { useEffect, useRef } from 'react'
import { placeLevel } from '../../lib/viewLevel'

/** From how far the map is looked at: km over the globe, the measure of the model in a close-up */
export function ViewLevel({ closeUp }: { closeUp: boolean }) {
  const number = useRef<HTMLElement>(null)
  const view = closeUp ? 'closeUp' : 'globe'
  useEffect(() => {
    placeLevel(view, number.current)
    return () => placeLevel(view, null)
  }, [view])
  return (
    <div
      data-over-map=""
      style={{
        ...{ display: 'inline-flex', alignItems: 'baseline', gap: 6, whiteSpace: 'nowrap', pointerEvents: 'none' },
        ...{ background: 'rgba(255,255,255,.92)', color: '#334155', borderRadius: 8, padding: '5px 9px' },
        ...{ fontSize: 11, boxShadow: '0 2px 8px rgba(0,0,0,.2)' },
      }}
    >
      <span>View level</span>
      <b ref={number} translate="no" dir="ltr" style={{ fontSize: 13, color: '#0F172A' }} />
    </div>
  )
}
