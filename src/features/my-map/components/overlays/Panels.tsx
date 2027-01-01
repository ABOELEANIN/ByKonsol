import type { MyMap } from '../useMyMap'
import { ReplayBar } from '../Replay'
import { CloseUpPanel } from '../CloseUpPanel'
import { Details } from '../details/Details'

export function ReplayControls({ m }: { m: MyMap }) {
  const { rp, rt, rPlaying, setRPlaying, rHours, setRHours, rSpeed, setRSpeed, rLoading, rErr } = m
  const { narrow, listOpen, sel, replayT, replayPlay, toggleReplay } = m
  return (
    <ReplayBar
      rp={rp}
      t={rt}
      playing={rPlaying}
      hours={rHours}
      speed={rSpeed}
      loading={rLoading}
      err={rErr}
      narrow={narrow}
      pad={{ start: listOpen ? 300 : 0, end: sel ? 362 : 0 }}
      onT={x => {
        setRPlaying(false)
        replayT(x)
      }}
      onPlay={replayPlay}
      onHours={setRHours}
      onSpeed={setRSpeed}
      onClose={toggleReplay}
    />
  )
}

/** The panel beside the map: about the close-up, or about what was chosen */
export function SidePanel({ m }: { m: MyMap }) {
  const { sel, setSel, data, view, w3Ready, nowMs, admin, narrow, sheetMin, setSheetMin, inCloseUp } = m
  const { selShips, selCarrier, selPlace, flyTo, openCloseUp, exitCloseUp, focusShip } = m
  const { cuCarrier, cuPlace, cuShips, cuColor, cargoSel, truckSel, setCargoSel } = m
  if (inCloseUp)
    return (
      <CloseUpPanel
        carrier={cuCarrier}
        place={cuPlace}
        ships={cuShips}
        colors={cuColor}
        cargoSel={cargoSel}
        truckSel={truckSel}
        isAdmin={admin}
        now={nowMs}
        onSel={r => setCargoSel(r)}
        onBack={exitCloseUp}
        narrow={narrow}
        min={sheetMin}
        onMin={setSheetMin}
      />
    )
  if (!sel || !(selShips.length > 0 || selCarrier || selPlace)) return null
  return (
    <Details
      key={sel.type + (sel.type === 'ship' ? sel.id : sel.key)}
      sel={sel}
      ships={selShips}
      carrier={selCarrier}
      place={selPlace}
      isAdmin={admin}
      now={nowMs}
      findCarrier={k => data?.carriers.find(x => x.key === k) || null}
      narrow={narrow}
      min={sheetMin}
      onMin={setSheetMin}
      onCloseUp={view === '3D' && w3Ready ? () => openCloseUp(sel) : undefined}
      onClose={() => setSel(null)}
      onShip={focusShip}
      onCarrier={k => {
        const c = data?.carriers.find(x => x.key === k)
        setSel({ type: 'carrier', key: k })
        if (c) flyTo(c.lat, c.lon, c.state === 'UNDERWAY')
      }}
    />
  )
}
