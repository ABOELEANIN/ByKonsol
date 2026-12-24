import type { CSSProperties, ReactNode } from 'react'
import { AppIcon } from '@/shared/ui/PageIcon'
import type { IconName } from '@/shared/ui/iconMap'
import { font } from '../../lib/mapLib'
import type { MyMap } from '../useMyMap'

/** Name of the full screen button, and the mark useFullOnFirstClick looks for */
const fullButton = (name: string) => ({ 'aria-label': name, title: name, 'data-full-toggle': '' })

type Switch = {
  title: string
  name?: string
  icon: IconName
  on?: boolean
  colors: [string, string]
  dark?: boolean
  narrow: boolean
  onSwitch: () => void
  children?: ReactNode
}
const BOX: CSSProperties = {
  ...{ display: 'inline-flex', alignItems: 'center', border: 'none', borderRadius: 8, cursor: 'pointer' },
  ...{ fontFamily: font, fontSize: 12, fontWeight: 700 },
}
const colorsOf = ({ on, colors }: Switch, off: string) =>
  on ? { background: colors[0], color: colors[1] } : { background: off, color: '#1E293B' }
const Picture = ({ icon, dark, on }: Switch) => <AppIcon name={icon} size={20} on={dark && on ? 'dark' : 'light'} />

/** A switch with a picture; on a phone it is a line of the settings, always with its name */
function Tool(p: Switch) {
  if (p.narrow)
    return (
      <button
        type="button"
        onClick={p.onSwitch}
        aria-pressed={p.on}
        title={p.title}
        style={{
          ...{ ...BOX, ...colorsOf(p, '#F1F5F9') },
          ...{ gap: 8, minHeight: 44, minWidth: 0, padding: '6px 10px', textAlign: 'start' },
        }}
      >
        <Picture {...p} />
        {p.name || p.title}
        {p.children}
      </button>
    )
  return (
    <button
      type="button"
      onClick={p.onSwitch}
      aria-pressed={p.on}
      aria-label={p.name ? undefined : p.title}
      title={p.title}
      style={{
        ...{ ...BOX, ...colorsOf(p, 'rgba(255,255,255,.92)') },
        ...{ justifyContent: 'center', gap: 6, padding: p.name ? '6px 10px' : '6px 8px' },
        boxShadow: '0 2px 8px rgba(0,0,0,.2)',
      }}
    >
      <Picture {...p} />
      {p.name}
      {p.children}
    </button>
  )
}

/** How many documents are missing */
const Missing = ({ n }: { n: number }) => (
  <span
    translate="no"
    style={{
      minWidth: 16,
      height: 16,
      borderRadius: 8,
      background: '#EF4444',
      color: '#fff',
      fontSize: 10,
      fontWeight: 800,
      lineHeight: '16px',
      padding: '0 4px',
    }}
  >
    {n}
  </span>
)

const BLUE: [string, string] = ['#0369A1', '#fff']

/** What can be switched on and off on the map */
export function MapSwitches({ m }: { m: MyMap }) {
  const { narrow, view, flows, toggleFlows, sky, replayOn, toggleReplay } = m
  const { cxLayer, setCxLayer, cxMissing, setMapOpt } = m
  // on a phone the settings close, so that the map is seen again
  const then = (go: () => void) => () => {
    go()
    if (narrow) setMapOpt(false)
  }
  return (
    <>
      <Tool
        title={flows ? 'Hide routes' : 'Show routes'}
        name="Routes"
        icon="map-routes"
        on={flows}
        colors={BLUE}
        dark
        narrow={narrow}
        onSwitch={then(toggleFlows)}
      />
      {view === '3D' && (
        <Tool
          title="Day and night"
          icon="dark-mode"
          on={sky.night}
          colors={BLUE}
          dark
          narrow={narrow}
          onSwitch={then(sky.toggleNight)}
        />
      )}
      <Tool
        title="Timeline replay"
        name="Replay"
        icon="map-replay"
        on={replayOn}
        colors={['#FACC15', '#422006']}
        narrow={narrow}
        onSwitch={then(toggleReplay)}
      />
      <Tool
        title="Customs and documents"
        name="Customs"
        icon="customs"
        on={cxLayer}
        colors={['#F59E0B', '#422006']}
        narrow={narrow}
        onSwitch={then(() => setCxLayer(v => !v))}
      >
        {cxMissing > 0 && <Missing n={cxMissing} />}
      </Tool>
    </>
  )
}

/** On a phone the tilt of the globe is in the settings: two fingers do the same */
export function TiltSwitches({ m }: { m: MyMap }) {
  const { w3Ref } = m
  return (
    <>
      <Tool title="Tilt the view" icon="map-tilt" colors={BLUE} narrow onSwitch={() => w3Ref.current?.tiltBy(-12)} />
      <Tool
        title="View from above"
        icon="map-from-above"
        colors={BLUE}
        narrow
        onSwitch={() => w3Ref.current?.tiltBy(12)}
      />
    </>
  )
}

/** On a phone everything that is not needed all the time is behind this button */
export function SettingsButton({ m }: { m: MyMap }) {
  const { mapOpt, setMapOpt, cxMissing } = m
  return (
    <button
      type="button"
      onClick={() => setMapOpt(o => !o)}
      aria-expanded={mapOpt}
      aria-label="Settings"
      title="Settings"
      style={{ ...square(true), position: 'relative', background: mapOpt ? BLUE[0] : 'rgba(255,255,255,.95)' }}
    >
      <AppIcon name="settings" size={24} on={mapOpt ? 'dark' : 'light'} />
      {cxMissing > 0 && !mapOpt && (
        <span style={{ position: 'absolute', top: -5, insetInlineEnd: -5, display: 'inline-flex' }}>
          <Missing n={cxMissing} />
        </span>
      )}
    </button>
  )
}

const square = (narrow: boolean): CSSProperties => ({
  ...{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: 'none', borderRadius: 8 },
  ...(narrow ? { width: 44, height: 44, minHeight: 44, padding: 0 } : { width: 32, height: 30 }),
  ...{ cursor: 'pointer', background: 'rgba(255,255,255,.92)', color: '#334155' },
  boxShadow: '0 2px 8px rgba(0,0,0,.2)',
})

export function FullButton({ m }: { m: MyMap }) {
  const { full, toggleFull, narrow } = m
  return (
    <button
      type="button"
      onClick={toggleFull}
      {...fullButton(full ? 'Exit full screen' : 'Full screen')}
      style={square(narrow)}
    >
      <AppIcon name="map-full-screen" size={22} on="light" />
    </button>
  )
}

export function ToolButtons({ m }: { m: MyMap }) {
  return (
    <div style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 }}>
      {!m.inCloseUp && <MapSwitches m={m} />}
      <FullButton m={m} />
    </div>
  )
}
