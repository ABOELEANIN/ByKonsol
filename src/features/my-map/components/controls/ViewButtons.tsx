import type { ReactNode } from 'react'
import { AppIcon } from '@/shared/ui/PageIcon'
import { pressFarther, pressNearer } from '../../lib/viewSettings'
import type { MyMap } from '../useMyMap'

const Group = ({ children }: { children: ReactNode }) => (
  <div
    data-over-map=""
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
  big,
  onClick,
  children,
}: {
  name: string
  first?: boolean
  big?: boolean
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
        width: big ? 44 : 32,
        height: big ? 44 : 30,
        minHeight: big ? 44 : undefined,
        cursor: 'pointer',
        color: '#334155',
        padding: 0,
      }}
    >
      {children}
    </button>
  )
}

/** Zoom, compass, tilt and turn of the globe; on a phone the last two are in the settings */
export function ViewButtons({ m }: { m: MyMap }) {
  const { w3Ref, narrow } = m
  const zoom = (
    <>
      <ViewButton first big={narrow} name="Zoom in" onClick={() => w3Ref.current?.zoomBy(pressNearer())}>
        <AppIcon name="map-zoom-in" size={22} on="light" />
      </ViewButton>
      <ViewButton big={narrow} name="Zoom out" onClick={() => w3Ref.current?.zoomBy(pressFarther())}>
        <AppIcon name="map-zoom-out" size={22} on="light" />
      </ViewButton>
    </>
  )
  if (narrow)
    return (
      <Group>
        {zoom}
        <Compass m={m} />
        <HomeButton m={m} />
      </Group>
    )
  return (
    <>
      <Group>{zoom}</Group>
      <Group>
        <Compass m={m} />
        <ViewButton name="Tilt the view" onClick={() => w3Ref.current?.tiltBy(-12)}>
          <AppIcon name="map-tilt" size={22} on="light" />
        </ViewButton>
        <ViewButton name="View from above" onClick={() => w3Ref.current?.tiltBy(12)}>
          <AppIcon name="map-from-above" size={22} on="light" />
        </ViewButton>
        <HomeButton m={m} />
        <ViewButton name="Turn left" onClick={() => w3Ref.current?.turnBy(-30)}>
          <AppIcon name="map-turn-left" size={22} on="light" />
        </ViewButton>
        <ViewButton name="Turn right" onClick={() => w3Ref.current?.turnBy(30)}>
          <AppIcon name="map-turn-right" size={22} on="light" />
        </ViewButton>
      </Group>
    </>
  )
}

function Compass({ m }: { m: MyMap }) {
  const { w3Ref, narrow } = m
  return (
    <ViewButton first={!narrow} big={narrow} name="North up, reset the view" onClick={() => w3Ref.current?.resetView()}>
      <span
        ref={el => {
          w3Ref.current?.setCompass(el)
        }}
        style={{ display: 'inline-flex', width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}
      >
        <AppIcon name="map-compass" size={22} on="light" />
      </span>
    </ViewButton>
  )
}

function HomeButton({ m }: { m: MyMap }) {
  const { w3Ref, home, pickCc, setPickCc, setSel, narrow } = m
  if (!home) return null
  return (
    <ViewButton
      big={narrow}
      name="Back to my country"
      onClick={() => {
        setSel(null)
        if (pickCc && pickCc !== home.home) setPickCc('')
        else w3Ref.current?.fitHome()
      }}
    >
      <AppIcon name="map-home" size={22} on="light" />
    </ViewButton>
  )
}
