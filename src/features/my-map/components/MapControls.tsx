'use client'
import type { MyMap } from './useMyMap'
import { ColourBy, CountryPicker, PortTypes } from './controls/MapChoices'
import { ToolButtons } from './controls/ToolButtons'
import { ViewButtons } from './controls/ViewButtons'

const LIST_WIDTH = 300 // stage/ShipListPanel.tsx

/** Where the buttons stand: beside the details, beside the window of a port, or at the edge */
function besidePanel({ sel, inCloseUp, portInfo }: MyMap) {
  if (sel || inCloseUp) return 372
  return portInfo ? 324 : 12
}

/** Switches and buttons on the map */
export default function MapControls({ m }: { m: MyMap }) {
  const { view, w3Ready, narrow, mapOpt, multi, countries, inCloseUp, listOpen } = m
  const inset = narrow ? 10 : besidePanel(m)
  const globe = view === '3D' && w3Ready && !inCloseUp
  const choices = !narrow || mapOpt
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 1000,
        top: 10,
        insetInlineEnd: inset,
        // in a small window the buttons go below each other, never over the list of shipments
        maxWidth:
          !narrow && listOpen && !inCloseUp ? `max(150px, calc(100% - ${inset + LIST_WIDTH + 10}px))` : undefined,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 6,
      }}
    >
      {multi && !inCloseUp && choices && <ColourBy m={m} />}
      {globe && countries.length > 0 && choices && <CountryPicker m={m} />}
      {globe && choices && <PortTypes m={m} />}
      <ToolButtons m={m} />
      {globe && <ViewButtons m={m} />}
    </div>
  )
}
