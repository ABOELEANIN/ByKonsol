import type { MyMap } from '../useMyMap'
import { ColourBy, CountryPicker, CustomerPicker, PortTypes } from './MapChoices'
import { FullButton, MapSwitches, SettingsButton, TiltSwitches } from './ToolButtons'
import { ViewButtons } from './ViewButtons'
import { ViewLevel } from './ViewLevel'

/** The buttons on a phone: settings and full screen beside the search, zoom and home under the thumb */
export function PhoneControls({ m, globe }: { m: MyMap; globe: boolean }) {
  const { mapOpt, inCloseUp, sel, portInfo, replayOn, legendOpen } = m
  // what opens at the bottom of a phone takes the place of the zoom buttons
  const bottomFree = !sel && !portInfo && !replayOn && !legendOpen
  return (
    <>
      <div
        data-over-map=""
        style={{ position: 'absolute', zIndex: 1000, top: 10, insetInlineEnd: 10, display: 'flex', gap: 6 }}
      >
        {!inCloseUp && <SettingsButton m={m} />}
        <FullButton m={m} />
      </div>
      <PhoneLevel globe={globe} closeUp={inCloseUp} />
      {mapOpt && !inCloseUp && <PhoneSettings m={m} globe={globe} />}
      {globe && bottomFree && (
        <div style={{ position: 'absolute', zIndex: 999, bottom: 34, insetInlineEnd: 10 }}>
          <ViewButtons m={m} />
        </div>
      )}
    </>
  )
}

/** Below the buttons at the top, so that it is also seen over the details of a shipment */
function PhoneLevel({ globe, closeUp }: { globe: boolean; closeUp: boolean }) {
  if (!globe && !closeUp) return null
  return (
    <div style={{ position: 'absolute', zIndex: 999, top: 60, insetInlineEnd: 10, pointerEvents: 'none' }}>
      <ViewLevel closeUp={closeUp} />
    </div>
  )
}

function PhoneSettings({ m, globe }: { m: MyMap; globe: boolean }) {
  const { multi, countries } = m
  return (
    <div
      className="byk-map-settings"
      style={{
        ...{ position: 'absolute', zIndex: 1002, top: 60, insetInlineEnd: 10, width: 'min(320px, calc(100% - 20px))' },
        ...{ boxSizing: 'border-box', background: '#fff', borderRadius: 12, padding: 10 },
        ...{ boxShadow: '0 8px 28px rgba(0,0,0,.35)', display: 'flex', flexDirection: 'column', gap: 8 },
      }}
    >
      <CustomerPicker m={m} />
      {multi && <ColourBy m={m} />}
      {globe && countries.length > 0 && <CountryPicker m={m} />}
      {globe && <PortTypes m={m} />}
      <div
        className="byk-keepgrid"
        style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 6 }}
      >
        <MapSwitches m={m} />
        {globe && <TiltSwitches m={m} />}
      </div>
    </div>
  )
}
