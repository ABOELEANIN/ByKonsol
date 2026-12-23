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

/** In a small window the buttons go below each other, never over the list of shipments */
function widest(m: MyMap) {
  if (m.narrow || !m.listOpen || m.inCloseUp) return undefined
  return `max(150px, calc(100% - ${besidePanel(m) + LIST_WIDTH + 10}px))`
}

/** Switches and buttons on the map */
export default function MapControls({ m }: { m: MyMap }) {
  const { view, w3Ready, narrow, mapOpt, multi, countries, inCloseUp } = m
  const globe = view === '3D' && w3Ready && !inCloseUp
  const choices = !narrow || mapOpt
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 1000,
        top: 10,
        insetInlineEnd: narrow ? 10 : besidePanel(m),
        maxWidth: widest(m),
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
