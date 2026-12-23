import type { ReactNode } from 'react'
import { AppIcon } from '@/shared/ui/PageIcon'
import type { MyMap } from '../useMyMap'
import { MapSign } from './MapSign'

const Group = ({ children }: { children: ReactNode }) => (
  <div
    style={{
      display: 'inline-flex',
      flexDirection: 'column',
      background: 'rgba(255,255,255,.92)',
      borderRadius: 8,
      boxShadow: '0 2px 8px rgba(0,0,0,.2)',
      overflow: 'hidden',
    }}
  >
    {children}
  </div>
)

function ViewButton({
  name,
  first,
  onClick,
  children,
}: {
  name: string
  first?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: 'none',
        borderTop: first ? 'none' : '1px solid #E2E8F0',
        background: 'transparent',
        width: 32,
        height: 30,
        fontSize: 18,
        cursor: 'pointer',
        color: '#334155',
        padding: 0,
      }}
    >
      {children}
    </button>
  )
}

/** Zoom, compass, tilt and turn of the globe */
export function ViewButtons({ m }: { m: MyMap }) {
  const { w3Ref, home, pickCc, setPickCc, setSel, narrow } = m
  return (
    <>
      <Group>
        <ViewButton first name="Zoom in" onClick={() => w3Ref.current?.zoomBy(0.6)}>
          +
        </ViewButton>
        <ViewButton name="Zoom out" onClick={() => w3Ref.current?.zoomBy(1.6)}>
          −
        </ViewButton>
      </Group>
      <Group>
        <ViewButton first name="North up, reset the view" onClick={() => w3Ref.current?.resetView()}>
          <span
            ref={el => {
              w3Ref.current?.setCompass(el)
            }}
            style={{
              display: 'inline-flex',
              width: 20,
              height: 20,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24">
              <path d="M12 2l4 10h-8z" fill="#DC2626" />
              <path d="M12 22l-4-10h8z" fill="#94A3B8" />
              <circle cx="12" cy="12" r="1.6" fill="#fff" />
            </svg>
          </span>
        </ViewButton>
        <ViewButton name="Tilt the view" onClick={() => w3Ref.current?.tiltBy(-12)}>
          <MapSign name="map-tilt">
            <path d="M3 18l6-9h6l6 9z" />
            <path d="M12 3v4M10 5l2 2 2-2" />
          </MapSign>
        </ViewButton>
        <ViewButton name="View from above" onClick={() => w3Ref.current?.tiltBy(12)}>
          <MapSign name="map-from-above">
            <rect x="5" y="12" width="14" height="9" rx="1" />
            <path d="M12 2v7M9 6l3 3 3-3" />
          </MapSign>
        </ViewButton>
        {home && (
          <ViewButton
            name="Back to my country"
            onClick={() => {
              setSel(null)
              if (pickCc && pickCc !== home.home) setPickCc('')
              else w3Ref.current?.fitHome()
            }}
          >
            <AppIcon name="locations" size={22} on="light" />
          </ViewButton>
        )}
        {!narrow && (
          <>
            <ViewButton name="Turn left" onClick={() => w3Ref.current?.turnBy(-30)}>
              <MapSign name="map-turn-left">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </MapSign>
            </ViewButton>
            <ViewButton name="Turn right" onClick={() => w3Ref.current?.turnBy(30)}>
              <MapSign name="map-turn-right">
                <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                <path d="M21 3v5h-5" />
              </MapSign>
            </ViewButton>
          </>
        )}
      </Group>
    </>
  )
}
