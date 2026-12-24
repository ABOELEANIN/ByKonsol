import type { ReactNode } from 'react'
import { AppIcon } from '@/shared/ui/PageIcon'
import type { MyMap } from '../useMyMap'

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
          <AppIcon name="map-zoom-in" size={22} on="light" />
        </ViewButton>
        <ViewButton name="Zoom out" onClick={() => w3Ref.current?.zoomBy(1.6)}>
          <AppIcon name="map-zoom-out" size={22} on="light" />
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
              width: 22,
              height: 22,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppIcon name="map-compass" size={22} on="light" />
          </span>
        </ViewButton>
        <ViewButton name="Tilt the view" onClick={() => w3Ref.current?.tiltBy(-12)}>
          <AppIcon name="map-tilt" size={22} on="light" />
        </ViewButton>
        <ViewButton name="View from above" onClick={() => w3Ref.current?.tiltBy(12)}>
          <AppIcon name="map-from-above" size={22} on="light" />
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
            <AppIcon name="map-home" size={22} on="light" />
          </ViewButton>
        )}
        {!narrow && (
          <>
            <ViewButton name="Turn left" onClick={() => w3Ref.current?.turnBy(-30)}>
              <AppIcon name="map-turn-left" size={22} on="light" />
            </ViewButton>
            <ViewButton name="Turn right" onClick={() => w3Ref.current?.turnBy(30)}>
              <AppIcon name="map-turn-right" size={22} on="light" />
            </ViewButton>
          </>
        )}
      </Group>
    </>
  )
}
