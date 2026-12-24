'use client'
import type { MyMap } from './useMyMap'
import MapControls from './MapControls'
import MapOverlays from './MapOverlays'
import { ShipListPanel, ShowList } from './stage/ShipListPanel'
import { World } from './stage/World'

/** Map and panels */
export default function MapStage({ m }: { m: MyMap }) {
  const { listOpen, full, wrapH, wrapRef, inCloseUp } = m
  return (
    <div
      ref={wrapRef}
      className="byk-mapwrap"
      style={
        full === 'css'
          ? {
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              display: 'flex',
              overflow: 'hidden',
              background: 'var(--byk-bg)',
            }
          : {
              position: 'relative',
              isolation: 'isolate', // its buttons stay below the open side menu
              flexShrink: 0,
              height: full === 'api' ? '100%' : wrapH || 'calc(100vh - 250px)',
              borderRadius: full ? 0 : 10,
              overflow: 'hidden',
              border: full ? 'none' : '1px solid var(--byk-border)',
              display: 'flex',
              background: 'var(--byk-bg)',
            }
      }
    >
      {!inCloseUp && (listOpen ? <ShipListPanel m={m} /> : <ShowList m={m} />)}
      <World m={m} />
      <MapControls m={m} />
      <MapOverlays m={m} />
    </div>
  )
}
