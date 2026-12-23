import type React from 'react'
import { useEffect } from 'react'
import type { Ship, Carrier, MapData } from '../lib/mapLib'
import { KIND_COLOR, CAT, font } from '../lib/mapLib'
import {
  type Sel,
  type LLayers,
  type LMap,
  PLACE_COLOR,
  FLOW_COLOR,
  ICON,
  esc,
  leaflet,
  splitRoute,
} from '../lib/map-helpers'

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
    const bounds: [number, number][] = []
    const badge = (n: number, color: string) =>
      n > 1
        ? `<span style="position:absolute;top:-7px;right:-9px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:${color};color:#06080D;font:700 10px/17px ${font};text-align:center;box-shadow:0 0 0 2px rgba(6,8,13,.85)">${n}</span>`
        : ''
    type It = {
      key: string
      type: 'carrier' | 'place'
      lat: number
      lon: number
      html: string
      size: number
      pri: number
      ring: string
      name: string
      count: number
      kind: string
      tip: string
      active: boolean
    }
    const items: It[] = []
    places.forEach(p => {
      const color = PLACE_COLOR[p.kind] || '#818CF8',
        ring = ringOf(p.ships),
        pri = priOf(p.ships)
      const active = sel?.type === 'place' && sel.key === p.key
      const late = ring === CAT.DELAYED.color && !byCompany
      items.push({
        key: p.key,
        type: 'place',
        lat: p.lat,
        lon: p.lon,
        size: 30,
        pri: (active ? 1e7 : 0) + pri * 1e3 + p.ships.length,
        ring,
        name: p.name,
        count: p.ships.length,
        kind: p.kind,
        active,
        tip: `<b>${esc(p.name)}</b><br>${p.ships.length} × ${esc(
          p.ships
            .map(s => s.reference)
            .slice(0, 3)
            .join(', '),
        )}${p.ships.length > 3 ? '…' : ''}`,
        html: `<div style="position:relative;width:30px;height:30px;border-radius:50%;background:${color}${active ? '' : 'CC'};display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 3px ${ring},0 0 0 ${active ? 7 : 5}px ${ring}44,0 2px 8px rgba(0,0,0,.45)">
        ${late ? `<span style="position:absolute;inset:-4px;border-radius:50%;border:2px solid ${ring};animation:bykPulse 1.6s ease-out infinite"></span>` : ''}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#06080D" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICON[p.kind] || ICON.SITE}"/></svg>${badge(p.ships.length, '#F8FAFC')}</div>`,
      })
    })
    carriers.forEach(({ c, ships: cs }) => {
      const color = KIND_COLOR[c.kind] || '#38BDF8',
        ring = ringOf(cs),
        pri = priOf(cs)
      const active = (sel?.type === 'carrier' && sel.key === c.key) || selCarrier?.key === c.key
      const rot = c.kind === 'TRUCK' || c.heading == null ? 0 : c.heading
      const moving = c.state === 'UNDERWAY' || c.nav === 'active' || /under way/i.test(c.nav || '')
      items.push({
        key: c.key,
        type: 'carrier',
        lat: c.lat,
        lon: c.lon,
        size: 34,
        pri: (active ? 1e7 : 0) + pri * 1e3 + cs.length + 0.5,
        ring,
        name: c.name,
        count: cs.length,
        kind: c.kind,
        active,
        tip: `<b>${esc(c.name)}</b> · ${esc(c.from_code || '')} → ${esc(c.to_code || '')}<br>${cs.length}`,
        html: `<div style="position:relative;width:34px;height:34px;border-radius:50%;background:rgba(6,8,13,.82);border:2px solid ${color};display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 3px ${ring},0 0 0 ${active ? 8 : 0}px ${ring}55,0 2px 10px rgba(0,0,0,.5)">
        ${moving ? `<span style="position:absolute;inset:-2px;border-radius:50%;border:2px solid ${color};animation:bykPulse 2s ease-out infinite"></span>` : ''}
        <svg width="20" height="20" viewBox="0 0 24 24" style="transform:rotate(${c.kind === 'FLIGHT' ? rot : 0}deg)" fill="${c.kind === 'FLIGHT' ? color : 'none'}" stroke="${color}" stroke-width="${c.kind === 'FLIGHT' ? 0.6 : 2}" stroke-linecap="round" stroke-linejoin="round"><path d="${ICON[c.kind]}"/></svg>
        ${c.kind === 'VESSEL' && c.heading != null ? `<span style="position:absolute;left:50%;top:50%;width:2px;height:24px;margin-left:-1px;transform-origin:50% 0;transform:rotate(${rot + 180}deg);background:linear-gradient(${color},transparent)"></span>` : ''}
        ${badge(cs.length, color)}</div>`,
      })
    })
    const pickIt = (it: { type: 'carrier' | 'place'; key: string; lat: number; lon: number; kind: string }) => {
      setSel({ type: it.type, key: it.key })
      map.flyTo([it.lat, it.lon], Math.max(map.getZoom(), it.type === 'place' ? 9 : it.kind === 'TRUCK' ? 9 : 6), {
        duration: 0.8,
      })
    }
    // group items whose markers would overlap at this zoom
    items.sort((a, b) => b.pri - a.pri)
    const groups: { lead: It; mem: It[]; pt: { x: number; y: number }; sp: boolean }[] = []
    items.forEach(it => {
      bounds.push([it.lat, it.lon])
      const pt = map.latLngToLayerPoint([it.lat, it.lon])
      if (spider && spider.keys.indexOf(it.key) >= 0) {
        groups.push({ lead: it, mem: [it], pt, sp: true })
        return
      }
      const g = groups.find(x => !x.sp && Math.abs(x.pt.x - pt.x) < 36 && Math.abs(x.pt.y - pt.y) < 36)
      if (g) g.mem.push(it)
      else groups.push({ lead: it, mem: [it], pt, sp: false })
    })
    const icoTxt: Record<string, string> = {
      VESSEL: '⛴',
      FLIGHT: '✈',
      TRUCK: '🚚',
      PORT: '⚓',
      AIRPORT: '🛫',
      CUSTOMS: '🛡',
    }
    groups.forEach((g, gi) => {
      const it = g.lead
      let ll: [number, number] = [it.lat, it.lon]
      if (g.sp && spider) {
        // spread out around the centre, with a thin line back to it
        const n = spider.keys.length,
          i = spider.keys.indexOf(it.key),
          a = -Math.PI / 2 + (i / n) * Math.PI * 2,
          r = 46 + n * 6
        const c0 = map.latLngToLayerPoint([spider.lat, spider.lon])
        const q2 = map.layerPointToLatLng(L.point(c0.x + Math.cos(a) * r, c0.y + Math.sin(a) * r))
        ll = [q2.lat, q2.lng]
        L.polyline([[spider.lat, spider.lon], ll], {
          color: '#0F172A',
          weight: 1.5,
          opacity: 0.6,
          interactive: false,
        }).addTo(layer)
      }
      if (g.mem.length === 1) {
        const m = L.marker(ll, {
          icon: L.divIcon({
            html: it.html,
            className: 'byk-mm',
            iconSize: [it.size, it.size],
            iconAnchor: [it.size / 2, it.size / 2],
          }),
          zIndexOffset: it.active ? 2000 : Math.round(Math.min(1500, it.pri / 10)),
          keyboard: true,
          title: it.name,
        })
        m.on('click', () => pickIt(it))
        m.bindTooltip(it.tip, { direction: 'top', offset: [0, -16] })
        m.addTo(layer)
        return
      }
      const n = g.mem.length,
        cols = g.mem.map(x => x.ring).sort()
      const segs = cols
        .map((c, i) => `${c} ${((i / n) * 360).toFixed(1)}deg ${(((i + 1) / n) * 360).toFixed(1)}deg`)
        .join(',')
      const html = `<div style="width:38px;height:38px;border-radius:50%;background:conic-gradient(${segs});display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,.45)"><span style="width:28px;height:28px;border-radius:50%;background:#0F172A;color:#fff;font:800 12px/28px ${font};text-align:center">${n}</span></div>`
      const m = L.marker(ll, {
        icon: L.divIcon({ html, className: 'byk-mm', iconSize: [38, 38], iconAnchor: [19, 19] }),
        zIndexOffset: 1800 - gi,
      })
      m.on('click', () => {
        map.closePopup()
        if (n <= 8) setSpider({ keys: g.mem.map(x => x.key), lat: it.lat, lon: it.lon })
        else
          map.flyToBounds(
            g.mem.map(x => [x.lat, x.lon]),
            { padding: [80, 80], maxZoom: 12, duration: 0.8 },
          )
      })
      // hover: a short list of everything there, ready to pick from
      m.on('mouseover', () => {
        const list =
          `<div style="font:12px/1.3 ${font};min-width:180px"><div style="font-size:10px;font-weight:700;letter-spacing:.08em;color:#0EA5E9;margin-bottom:4px"><span>${n}</span> <span>HERE</span></div>` +
          g.mem
            .map(
              (x, i) =>
                `<div data-i="${i}" class="byk-mm-hl" style="display:flex;align-items:center;gap:7px;padding:4px 5px;border-radius:5px;cursor:pointer"><span style="width:9px;height:9px;border-radius:50%;background:${x.ring}"></span><span>${icoTxt[x.kind] || '⌂'}</span><b translate="no" style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px">${esc(x.name)}</b>${x.count ? `<span translate="no">${x.count}</span>` : ''}</div>`,
            )
            .join('') +
          '</div>'
        const pop = L.popup({ closeButton: false, autoPan: false, offset: [0, -16], className: 'byk-mm-pop' })
          .setLatLng(ll)
          .setContent(list)
          .openOn(map)
        const el = pop.getElement()
        if (!el) return
        el.querySelectorAll<HTMLElement>('[data-i]').forEach(row =>
          row.addEventListener('click', () => {
            map.closePopup()
            setSpider(null)
            pickIt(g.mem[Number(row.dataset.i)])
          }),
        )
        el.addEventListener('mouseleave', () => map.closePopup())
      })
      m.addTo(layer)
    })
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
    const color = KIND_COLOR[selCarrier.kind] || '#38BDF8'
    const route = routes[selCarrier.key]
    if (selCarrier.trail && selCarrier.trail.length > 1)
      L.polyline(selCarrier.trail, { color, weight: 3, opacity: 0.9 }).addTo(rl)
    if (route && route.length > 1) {
      const { done, todo } = splitRoute(route, selCarrier.progress, selCarrier.leg, selCarrier.state)
      if (done.length > 1 && !(selCarrier.trail && selCarrier.trail.length > 1))
        L.polyline(done, { color, weight: 3, opacity: 0.9 }).addTo(rl)
      L.polyline(todo, { color, weight: 2, opacity: 0.7, dashArray: '6 8' }).addTo(rl)
    }
    if (track && track.length > 1) {
      const pts = track.map(p => [p.lat, p.lon] as [number, number])
      for (let i = 1; i < pts.length; i++) {
        while (pts[i][1] - pts[i - 1][1] > 180) pts[i][1] -= 360
        while (pts[i - 1][1] - pts[i][1] > 180) pts[i][1] += 360
      }
      L.polyline(pts, { color: '#FACC15', weight: 4, opacity: 0.95 }).addTo(rl)
    }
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
      const pts = (c.leg !== 'B' ? route : route.slice().reverse()).map(p => [p[0], p[1]] as [number, number])
      for (let i = 1; i < pts.length; i++) {
        while (pts[i][1] - pts[i - 1][1] > 180) pts[i][1] -= 360
        while (pts[i - 1][1] - pts[i][1] > 180) pts[i][1] += 360
      }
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
