import type { MyMap } from '../useMyMap'

/** The map itself: the globe, or the flat map on a device that cannot draw it */
export function World({ m }: { m: MyMap }) {
  const { view, mapEl, w3El, w3Ready, sat, satEl, satBusy, inCloseUp } = m
  if (view === '2D') return <div ref={mapEl} dir="ltr" style={{ flex: 1, minWidth: 0, height: '100%' }} />
  return (
    <div
      ref={w3El}
      dir="ltr"
      style={{ position: 'relative', flex: 1, minWidth: 0, height: '100%', background: '#9BDCF5' }}
    >
      {!w3Ready && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#0F3B57',
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          Loading the 3D world…
        </div>
      )}
      {sat && (
        <div
          ref={satEl}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 5,
            background: '#020617',
            display: inCloseUp ? 'none' : 'block',
          }}
        />
      )}
      {sat && satBusy && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 6,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#E2E8F0',
            fontSize: 14,
            fontWeight: 600,
            pointerEvents: 'none',
          }}
        >
          Loading satellite pictures…
        </div>
      )}
    </div>
  )
}
