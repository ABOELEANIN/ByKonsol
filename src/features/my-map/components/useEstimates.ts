import { useEffect, useMemo, useRef, useState } from 'react'
import { endsOf, measured, straight, wayKey, withEstimates, type Way, type Ways } from '../lib/estimate'
import type { MapData, Ship } from '../lib/mapLib'
import { snapshotAt, type ReplayData } from './Replay'
import { SeaMap } from '../lib/seaRoute'

let sea: Promise<SeaMap | null> | null = null
/** The sea of the whole world (4 KB), asked for once and only when a real shipment travels by sea. */
const seaMap = () => (sea = sea || readSea())
async function readSea() {
  const answer = await fetch('/map/sea.bin').catch(() => null)
  if (answer?.ok) return new SeaMap(new Uint8Array(await answer.arrayBuffer()))
  sea = null // not kept: the next shipment asks again
  return null
}

async function wayOf(s: Ship): Promise<Way | null> {
  const ends = endsOf(s)
  if (!ends) return null
  const pts = s.mode === 'SEA' ? (await seaMap())?.route(...ends) : null
  return pts ? measured(pts) : straight(...ends)
}

/** The map data with the real shipments at their estimated places, and the routes of all carriers. */
export function useEstimates(live: MapData | null, routes: Ways, replay: ReplayData | null, at: number) {
  const data = useMemo(() => (live && replay ? snapshotAt(live, replay, at) : live), [live, replay, at])
  const [ways, setWays] = useState<Ways>({})
  const asked = useRef(new Set<string>())
  useEffect(() => {
    const todo = (data?.shipments || []).filter(s => s.etd && endsOf(s) && !asked.current.has(wayKey(s)))
    todo.forEach(async s => {
      const key = wayKey(s)
      if (asked.current.has(key)) return
      asked.current.add(key)
      const w = await wayOf(s)
      if (w) setWays(old => ({ ...old, [key]: w }))
    })
  }, [data])
  const shown = useMemo(() => (data ? withEstimates(data, ways, Date.parse(data.now)) : null), [data, ways])
  const all = useMemo(() => {
    const own = (shown?.carriers || []).filter(c => c.estimated && c.route).map(c => [c.key, c.route as Way])
    return own.length ? { ...routes, ...(Object.fromEntries(own) as Ways) } : routes
  }, [shown, routes])
  return { data: shown, routes: all }
}
