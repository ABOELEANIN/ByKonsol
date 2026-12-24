'use client'
import type { MyMap } from './useMyMap'
import { CloseUpBar, FullSearch, MapNote, MoveHint } from './overlays/Hints'
import { Legend, LegendButton } from './overlays/Legend'
import { ReplayControls, SidePanel } from './overlays/Panels'
import { PortLegend } from './overlays/PortLegend'
import { PortPanel } from './overlays/PortPanel'

/** Everything that lies over the map: legends, hints, search and panels */
export default function MapOverlays({ m }: { m: MyMap }) {
  const { view, w3Ready, inCloseUp, home, sel, replayOn, narrow, listOpen, cuSpec, exitCloseUp } = m
  const { full, note, legendOpen, selCarrier, selPlace } = m
  const globe = view === '3D' && w3Ready
  const legend = narrow ? legendOpen && !sel && !replayOn : true
  return (
    <>
      <PortWindow m={m} />
      {globe && home && !inCloseUp && !sel && !replayOn && !narrow && (
        <PortLegend ports={home.ports} listOpen={listOpen} />
      )}
      {globe && !narrow && (!sel || inCloseUp || selCarrier || selPlace) && <MoveHint m={m} />}
      {inCloseUp && cuSpec && <CloseUpBar name={cuSpec.name} narrow={narrow} onBack={exitCloseUp} />}
      {full && <FullSearch m={m} />}
      {note && <MapNote m={m} />}
      {narrow && !inCloseUp && !sel && !replayOn && <LegendButton m={m} />}
      {!inCloseUp && legend && <Legend m={m} />}
      {replayOn && !inCloseUp && <ReplayControls m={m} />}
      <SidePanel m={m} />
    </>
  )
}

/** About the port that was clicked, unless the details of a shipment stand in the same place */
function PortWindow({ m }: { m: MyMap }) {
  const { view, w3Ready, portInfo, inCloseUp, sel } = m
  if (view !== '3D' || !w3Ready || !portInfo || inCloseUp || sel) return null
  return <PortPanel m={m} info={portInfo} />
}
