import { useEffect, type RefObject } from 'react'
import { kmDist, zDist, type LMap, type Sel } from '../../lib/map-helpers'
import { pointsOf } from '../../lib/mapFilter'
import type { MapSource } from '../../lib/mapSource'
import type { Ship } from '../../lib/mapLib'
import { pickedView } from '../../lib/viewSettings'

type In = {
  view: '3D' | '2D'
  w3Ready: boolean
  mapReady: boolean
  w3Ref: RefObject<MapSource | null>
  mapRef: RefObject<LMap | null>
  q: string
  ships: Ship[]
  setSel: (sel: Sel) => void
}

/** Moves the map to a shipment, to all of them, or to what a search leaves */
export function useMapMoves({ view, w3Ready, mapReady, w3Ref, mapRef, q, ships, setSel }: In) {
  // one way to move either map
  const flyTo = (lat: number, lon: number, onTheWay: boolean) => {
    const { km, zoom } = pickedView(onTheWay)
    if (view === '3D') {
      w3Ref.current?.flyTo(lat, lon, kmDist(km))
      return
    }
    const map = mapRef.current
    if (map) map.flyTo([lat, lon], Math.max(map.getZoom(), zoom), { duration: 0.8 })
  }
  const flyBounds = (pts: [number, number][], maxZoom: number) => {
    if (!pts.length) return
    if (view === '3D') {
      w3Ref.current?.fitPoints(pts, 260, zDist(maxZoom))
      return
    }
    const map = mapRef.current
    if (map) map.flyToBounds(pts, { padding: [60, 60], maxZoom, duration: 0.8 })
  }
  // search: zoom to what is left (the typing has paused already: useSearch)
  useEffect(() => {
    if (!(view === '3D' ? w3Ready : mapReady) || !q.trim()) return
    const t = setTimeout(() => {
      const pts = pointsOf(ships)
      if (pts.length === 1)
        flyTo(
          pts[0][0],
          pts[0][1],
          ships.some(s => s.status === 'IN_TRANSIT'),
        )
      else if (pts.length > 1) flyBounds(pts, 7)
      if (ships.length === 1) setSel({ type: 'ship', id: ships[0].id })
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flyTo/flyBounds are recreated each render; they follow view
  }, [q, ships, mapReady, w3Ready, view])

  const focusShip = (s: Ship) => {
    setSel({ type: 'ship', id: s.id })
    if (s.lat != null && s.lon != null) flyTo(s.lat, s.lon, s.status === 'IN_TRANSIT')
  }
  const resetView = () => {
    setSel(null)
    flyBounds(pointsOf(ships), 6)
  }

  return { flyTo, focusShip, resetView }
}
