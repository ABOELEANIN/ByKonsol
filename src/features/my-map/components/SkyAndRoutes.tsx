import { AppIcon } from '@/shared/ui/PageIcon'
import { font } from '../lib/mapLib'
import type { MyMap } from './useMyMap'

const look = (on: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  border: 'none',
  borderRadius: 8,
  cursor: 'pointer',
  fontFamily: font,
  fontSize: 12,
  fontWeight: 700,
  background: on ? '#0369A1' : 'rgba(255,255,255,.92)',
  color: on ? '#fff' : '#1E293B',
  boxShadow: '0 2px 8px rgba(0,0,0,.2)',
})

/** Two switches of the map: the routes, and day and night (only on the globe). */
export function SkyAndRoutes({ m }: { m: MyMap }) {
  const { flows, toggleFlows, sky, narrow, view, inCloseUp } = m
  if (inCloseUp) return null
  return (
    <>
      <button
        type="button"
        onClick={toggleFlows}
        aria-pressed={flows}
        title={flows ? 'Hide routes' : 'Show routes'}
        style={{ ...look(flows), padding: '6px 10px' }}
      >
        <AppIcon name="my-map" size={20} on={flows ? 'dark' : 'light'} />
        {narrow ? null : 'Routes'}
      </button>
      {view === '3D' && (
        <button
          type="button"
          onClick={sky.toggleNight}
          aria-pressed={sky.night}
          aria-label="Day and night"
          title="Day and night"
          style={{ ...look(sky.night), padding: '6px 8px' }}
        >
          <AppIcon name="dark-mode" size={20} on={sky.night ? 'dark' : 'light'} />
        </button>
      )}
    </>
  )
}
