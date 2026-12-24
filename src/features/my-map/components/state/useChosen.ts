import { useMemo } from 'react'
import { shipsOf } from '../../lib/mapFilter'
import type { Carrier, MapData, Ship } from '../../lib/mapLib'
import type { Sel } from '../../lib/map-helpers'
import { trackUntil, type ReplayData } from '../Replay'

/** The carrier that was chosen, or the one a chosen shipment is on */
function carrierKey(sel: Sel, data: MapData) {
  if (sel?.type === 'carrier') return sel.key
  return sel?.type === 'ship' ? data.shipments.find(s => s.id === sel.id)?.carrier_key : null
}

/** What stands behind the choice on the map: its shipments, its carrier and its place */
export function useChosen<P extends { key: string }>(sel: Sel, data: MapData | null, ships: Ship[], places: P[]) {
  const selShips = useMemo(() => (sel && data ? shipsOf(sel, data, ships) : []), [sel, data, ships])
  const selCarrier = useMemo(() => {
    const key = data && carrierKey(sel, data)
    return (key && data.carriers.find(c => c.key === key)) || null
  }, [sel, data])
  const selPlace = sel?.type === 'place' ? places.find(p => p.key === sel.key) || null : null
  return { selShips, selCarrier, selPlace }
}

/** The mark that is lit up on the map */
export const keyOf = (sel: Sel, carrier: Carrier | null) =>
  sel?.type === 'carrier' || sel?.type === 'place' ? sel.key : carrier?.key || ''

/** When the route of the carrier is drawn again; while replaying only every 0.5% of progress */
export const tickOf = (carrier: Carrier | null, replayOn: boolean) =>
  replayOn ? Math.round((carrier?.progress || 0) * 200) : carrier?.progress

/** Replay: the track actually travelled by the chosen carrier, next to its planned route */
export function useTrack(
  { replayOn, rp, rt }: { replayOn: boolean; rp: ReplayData | null; rt: number },
  c: Carrier | null,
) {
  const step = rp ? Math.floor((rt - Date.parse(rp.from)) / (rp.step_min * 60000)) : -1
  const key = replayOn && c ? c.key : ''
  return useMemo(() => (key && rp ? trackUntil(rp, key, rt) : null), [key, rp, step]) // eslint-disable-line react-hooks/exhaustive-deps -- rt changes many times within one step of the replay
}
