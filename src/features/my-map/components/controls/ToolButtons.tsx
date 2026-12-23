import type { ReactNode } from 'react'
import { AppIcon } from '@/shared/ui/PageIcon'
import type { IconName } from '@/shared/ui/iconMap'
import { font } from '../../lib/mapLib'
import type { MyMap } from '../useMyMap'
import { MapSign } from './MapSign'

/** Name of the full screen button, and the mark useFullOnFirstClick looks for */
const fullButton = (name: string) => ({ 'aria-label': name, title: name, 'data-full-toggle': '' })

/** A switch with a picture; on a phone the picture only */
function Tool(p: {
  title: string
  name?: string
  icon: IconName
  on: boolean
  colors: [string, string]
  dark?: boolean
  narrow: boolean
  onSwitch: () => void
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={p.onSwitch}
      aria-pressed={p.on}
      aria-label={p.name ? undefined : p.title}
      title={p.title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        border: 'none',
        borderRadius: 8,
        padding: p.name ? '6px 10px' : '6px 8px',
        cursor: 'pointer',
        fontFamily: font,
        fontSize: 12,
        fontWeight: 700,
        boxShadow: '0 2px 8px rgba(0,0,0,.2)',
        background: p.on ? p.colors[0] : 'rgba(255,255,255,.92)',
        color: p.on ? p.colors[1] : '#1E293B',
      }}
    >
      <AppIcon name={p.icon} size={20} on={p.dark && p.on ? 'dark' : 'light'} />
      {p.narrow ? null : p.name}
      {p.children}
    </button>
  )
}

const BLUE: [string, string] = ['#0369A1', '#fff']

export function ToolButtons({ m }: { m: MyMap }) {
  const { narrow, inCloseUp, multi, view, w3Ready, mapOpt, setMapOpt, flows, toggleFlows, full, toggleFull } = m
  const { sky, replayOn, toggleReplay, cxLayer, setCxLayer, cxMissing } = m
  return (
    <div
      style={{
        ...{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'flex-end' },
        ...{ gap: narrow ? 4 : 6, order: narrow ? -1 : undefined },
      }}
    >
      {!inCloseUp && (
        <>
          {narrow && (multi || (view === '3D' && w3Ready)) && (
            <Tool
              title="Settings"
              icon="settings"
              on={mapOpt}
              colors={BLUE}
              dark
              narrow={narrow}
              onSwitch={() => setMapOpt(o => !o)}
            />
          )}
          <Tool
            title={flows ? 'Hide routes' : 'Show routes'}
            name="Routes"
            icon="my-map"
            on={flows}
            colors={BLUE}
            dark
            narrow={narrow}
            onSwitch={toggleFlows}
          />
          {view === '3D' && (
            <Tool
              title="Day and night"
              icon="dark-mode"
              on={sky.night}
              colors={BLUE}
              dark
              narrow={narrow}
              onSwitch={sky.toggleNight}
            />
          )}
          <Tool
            title="Timeline replay"
            name="Replay"
            icon="step-performance"
            on={replayOn}
            colors={['#FACC15', '#422006']}
            narrow={narrow}
            onSwitch={toggleReplay}
          />
          <Tool
            title="Customs and documents"
            name="Customs"
            icon="customs"
            on={cxLayer}
            colors={['#F59E0B', '#422006']}
            narrow={narrow}
            onSwitch={() => setCxLayer(v => !v)}
          >
            {cxMissing > 0 && (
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
                {cxMissing}
              </span>
            )}
          </Tool>
        </>
      )}
      <button
        type="button"
        onClick={toggleFull}
        {...fullButton(full ? 'Exit full screen' : 'Full screen')}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: 'none',
          borderRadius: 8,
          width: 32,
          height: 30,
          cursor: 'pointer',
          background: 'rgba(255,255,255,.92)',
          color: '#334155',
          boxShadow: '0 2px 8px rgba(0,0,0,.2)',
        }}
      >
        <MapSign name="map-full-screen" weight={2.2}>
          <path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
        </MapSign>
      </button>
    </div>
  )
}
