import type React from 'react'
import { useEffect } from 'react'
import type { Ship, Carrier, MapData } from '../lib/mapLib'
import { type Sel, type LLayers, type LMap, FLOW_COLOR, leaflet } from '../lib/map-helpers'
import {
  carrierMark,
  drawRoute,
  groupMarker,
  groupsOf,
  listHere,
  openGroup,
  placeMark,
  placeOf,
  singleMarker,
  unbroken,
  type Mark,
} from '../lib/flatMarks'

type UseFlatMapIn = {
  routes: Record<string, [number, number, number][] | null>
  sel: Sel
  setSel: React.Dispatch<React.SetStateAction<Sel>>
  mapReady: boolean
  flows: boolean
  data: MapData | null
  byCompany: boolean
  compColor: Record<string, string>
  ringOf: (list: Ship[]) => string
  priOf: (list: Ship[]) => number
  mapRef: React.RefObject<LMap | null>
  layerRef: React.RefObject<LLayers | null>
  routeLayerRef: React.RefObject<LLayers | null>
  flowLayerRef: React.RefObject<LLayers | null>
  fittedRef: React.RefObject<boolean>
  homeOnRef: React.RefObject<boolean>
  z2: number
  spider: { keys: string[]; lat: number; lon: number } | null
  setSpider: React.Dispatch<React.SetStateAction<{ keys: string[]; lat: number; lon: number } | null>>
  carriers: { c: Carrier; ships: Ship[] }[]
  places: { key: string; name: string; kind: string; lat: number; lon: number; ships: Ship[] }[]
  selCarrier: Carrier | null
  track: { lat: number; lon: number; f: number | null }[] | null
  flowOf: Record<string, string>
}

export function useFlatMap(p: UseFlatMapIn) {
  const {
    routes,
    sel,
    setSel,
    mapReady,
    flows,
    data,
    byCompany,
    compColor,
    ringOf,
    priOf,
    mapRef,
    layerRef,
    routeLayerRef,
    flowLayerRef,
    fittedRef,
    homeOnRef,
    z2,
    spider,
    setSpider,
    carriers,
    places,
    selCarrier,
    track,
    flowOf,
  } = p
  // draw markers (2D): status halos, crowded spots merged into numbered badges that spread out or zoom in, hover lists
  useEffect(() => {
    const L = leaflet(),
      map = mapRef.current,
      layer = layerRef.current
    if (!mapReady || !L || !map || !layer || !data) return
    layer.clearLayers()
    const look = { sel, selCarrier, byCompany, ringOf, priOf }
    const items = [...places.map(p => placeMark(p, look)), ...carriers.map(c => carrierMark(c, look))]
    const pickIt = (it: Mark) => {
      setSel({ type: it.type, key: it.key })
      const near = it.type === 'place' || it.kind === 'TRUCK' ? 9 : 6
      map.flyTo([it.lat, it.lon], Math.max(map.getZoom(), near), { duration: 0.8 })
    }
    groupsOf(items, map, spider).forEach((g, gi) => {
      const ll = placeOf(g, { L, map, layer, spider })
      const m = g.mem.length === 1 ? singleMarker(L, g.lead, ll) : groupMarker(L, g, ll, 1800 - gi)
      if (g.mem.length === 1) m.on('click', () => pickIt(g.lead))
      else {
        m.on('click', () => openGroup(map, g, setSpider))
        m.on('mouseover', () =>
          listHere({ L, map, g, ll }, it => {
            setSpider(null)
            pickIt(it)
          }),
        )
      }
      m.addTo(layer)
    })
    const bounds = items.map(it => [it.lat, it.lon] as [number, number])
    if (!fittedRef.current && !homeOnRef.current && bounds.length) {
      fittedRef.current = true
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 6 })
    }
  }, [mapReady, data, places, carriers, sel, selCarrier, z2, spider, byCompany, compColor]) // eslint-disable-line react-hooks/exhaustive-deps -- refs and setters never change; ringOf and priOf are read again with every new answer

  // selected carrier route
  useEffect(() => {
    const L = leaflet(),
      rl = routeLayerRef.current
    if (!mapReady || !L || !rl) return
    rl.clearLayers()
    if (!selCarrier) return
    drawRoute(L, rl, selCarrier, routes[selCarrier.key])
    if (track && track.length > 1)
      L.polyline(unbroken(track.map(p => [p.lat, p.lon])), { color: '#FACC15', weight: 4, opacity: 0.95 }).addTo(rl)
  }, [mapReady, selCarrier?.key, selCarrier?.progress, routes, track]) // eslint-disable-line react-hooks/exhaustive-deps -- drawn again only when another carrier is chosen or it moves

  // 2D: every route as a moving dashed line in its flow colour
  useEffect(() => {
    const L = leaflet(),
      fl = flowLayerRef.current
    if (!mapReady || !L || !fl) return
    fl.clearLayers()
    if (!flows) return
    carriers.forEach(({ c }) => {
      const route = routes[c.key],
        f = flowOf[c.key]
      if (!route || route.length < 2 || !f) return
      const pts = unbroken((c.leg !== 'B' ? route : route.slice().reverse()).map(p => [p[0], p[1]]))
      const dim = selCarrier && selCarrier.key !== c.key
      L.polyline(pts, {
        color: FLOW_COLOR[f],
        weight: 2.5,
        opacity: dim ? 0.35 : 0.85,
        dashArray: '10 8',
        className: 'byk-flow',
        interactive: false,
      }).addTo(fl)
    })
  }, [mapReady, carriers, routes, flowOf, flows, selCarrier, flowLayerRef])
}
