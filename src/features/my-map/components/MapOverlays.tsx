'use client'
import type { MyMap } from './useMyMap'
import { CloseUpBar, FullSearch, MapNote, MoveHint } from './overlays/Hints'
import { Legend, LegendButton } from './overlays/Legend'
import { ReplayControls, SidePanel } from './overlays/Panels'
import { PortPanel } from './overlays/PortPanel'

/** Everything that lies over the map: legends, hints, search and panels */
export default function MapOverlays({ m }: { m: MyMap }) {
  const { inCloseUp, replayOn, narrow, cuSpec, full, note } = m
  return (
    <>
      <PortWindow m={m} />
      {!narrow && <GlobeHint m={m} />}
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

/** On a wide screen: how the globe is moved */
const GlobeHint = ({ m }: { m: MyMap }) => (m.view === '3D' && m.w3Ready && hasPlace(m) ? <MoveHint m={m} /> : null)

/** What the colours mean, behind a button; on a phone only while nothing is chosen, and not beside the replay */
function Legends({ m }: { m: MyMap }) {
  const { narrow, legendOpen, sel, replayOn } = m
  if (narrow && sel) return null
  return (
    <>
      <LegendButton m={m} />
      {legendOpen && !(narrow && replayOn) && <Legend m={m} />}
    </>
  )
}

/** About the port that was clicked, unless the details of a shipment stand in the same place */
function PortWindow({ m }: { m: MyMap }) {
  const { view, w3Ready, portInfo, inCloseUp, sel } = m
  if (view !== '3D' || !w3Ready || !portInfo || inCloseUp || sel) return null
  return <PortPanel m={m} info={portInfo} />
}
