'use client'
import type { MyMap } from './useMyMap'
import { ColourBy, CountryPicker, PortTypes } from './controls/MapChoices'
import { ToolButtons } from './controls/ToolButtons'
import { ViewButtons } from './controls/ViewButtons'

/** Switches and buttons on the map */
export default function MapControls({ m }: { m: MyMap }) {
  const { sel, view, w3Ready, narrow, mapOpt, multi, countries, inCloseUp } = m
  const globe = view === '3D' && w3Ready && !inCloseUp
  const choices = !narrow || mapOpt
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 1000,
        top: 10,
        insetInlineEnd: narrow ? 10 : sel || inCloseUp ? 372 : 12,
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
