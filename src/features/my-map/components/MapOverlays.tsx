'use client'
import type { MyMap } from './useMyMap'
import { CloseUpBar, FullSearch, MapNote, MoveHint } from './overlays/Hints'
import { Legend, LegendButton } from './overlays/Legend'
import { ReplayControls, SidePanel } from './overlays/Panels'
import { PortLegend } from './overlays/PortLegend'
import { PortPanel } from './overlays/PortPanel'

/** Everything that lies over the map: legends, hints, search and panels */
export default function MapOverlays({ m }: { m: MyMap }) {
  const { inCloseUp, replayOn, narrow, cuSpec, full, note } = m
  return (
    <>
      <PortWindow m={m} />
      {!narrow && <GlobeHints m={m} />}
      {inCloseUp && cuSpec && <CloseUpBar name={cuSpec.name} narrow={narrow} onBack={m.exitCloseUp} />}
      {full && <FullSearch m={m} />}
      {note && <MapNote m={m} />}
      {!inCloseUp && <Legends m={m} />}
      {replayOn && !inCloseUp && <ReplayControls m={m} />}
      <SidePanel m={m} />
    </>
  )
}

/** Nothing is chosen, or something that stands on the globe */
const hasPlace = ({ sel, inCloseUp, selCarrier, selPlace }: MyMap) => !sel || inCloseUp || !!selCarrier || !!selPlace

/** On a wide screen: the kinds of ports, and how the globe is moved */
function GlobeHints({ m }: { m: MyMap }) {
  const { view, w3Ready, inCloseUp, home, sel, replayOn, listOpen } = m
  if (view !== '3D' || !w3Ready) return null
  const free = !inCloseUp && !sel && !replayOn
  return (
    <>
      {home && free && <PortLegend ports={home.ports} listOpen={listOpen} />}
      {hasPlace(m) && <MoveHint m={m} />}
    </>
  )
}

/** What the colours mean; on a phone behind a button, and only while nothing is chosen */
function Legends({ m }: { m: MyMap }) {
  const { narrow, legendOpen, sel, replayOn } = m
  if (!narrow) return <Legend m={m} />
  if (sel) return null
  return (
    <>
      <LegendButton m={m} />
      {legendOpen && !replayOn && <Legend m={m} />}
    </>
  )
}

/** About the port that was clicked, unless the details of a shipment stand in the same place */
function PortWindow({ m }: { m: MyMap }) {
  const { view, w3Ready, portInfo, inCloseUp, sel } = m
  if (view !== '3D' || !w3Ready || !portInfo || inCloseUp || sel) return null
  return <PortPanel m={m} info={portInfo} />
}
