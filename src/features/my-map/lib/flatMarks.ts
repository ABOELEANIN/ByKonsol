// My MAP on a device without 3D: the marks of the flat map, how they are grouped, and the lines between them.
import type { Ship, Carrier } from './mapLib'
import { KIND_COLOR, CAT, font } from './mapLib'
import { type LLayers, type LMap, type Sel, PLACE_COLOR, ICON, esc, leaflet, splitRoute } from './map-helpers'
import { isMoving } from './shipCard'

type L = NonNullable<ReturnType<typeof leaflet>>
type Line = [number, number][]
type Spot = { x: number; y: number }
export type Spider = { keys: string[]; lat: number; lon: number } | null

/** One thing on the map, ready to draw */
export type Mark = {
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
type Look = {
  sel: Sel
  selCarrier: Carrier | null
  byCompany: boolean
  ringOf: (list: Ship[]) => string
  priOf: (list: Ship[]) => number
}
type Place = { key: string; name: string; kind: string; lat: number; lon: number; ships: Ship[] }

const badge = (n: number, color: string) =>
      n > 1
        ? `<span style="position:absolute;top:-7px;right:-9px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:${color};color:#06080D;font:700 10px/17px ${font};text-align:center;box-shadow:0 0 0 2px rgba(6,8,13,.85)">${n}</span>`
        : ''

const priority = (active: boolean, pri: number, count: number) => (active ? 1e7 : 0) + pri * 1e3 + count

export function placeMark(p: Place, { sel, byCompany, ringOf, priOf }: Look): Mark {
  const color = PLACE_COLOR[p.kind] || '#818CF8',
    ring = ringOf(p.ships)
  const active = sel?.type === 'place' && sel.key === p.key
  const late = ring === CAT.DELAYED.color && !byCompany
  return {
    key: p.key,
    type: 'place',
    lat: p.lat,
    lon: p.lon,
    size: 30,
    pri: priority(active, priOf(p.ships), p.ships.length),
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
  }
}

/** The picture of a carrier: a plane is filled and turned, a ship shows its course as a line behind it */
function carrierPicture(c: Carrier, color: string) {
  const plane = c.kind === 'FLIGHT'
  const look = plane
    ? `style="transform:rotate(${c.heading ?? 0}deg)" fill="${color}" stroke="${color}" stroke-width="0.6"`
    : `style="transform:rotate(0deg)" fill="none" stroke="${color}" stroke-width="2"`
  const course =
    c.kind === 'VESSEL' && c.heading != null
      ? `<span style="position:absolute;left:50%;top:50%;width:2px;height:24px;margin-left:-1px;transform-origin:50% 0;transform:rotate(${c.heading + 180}deg);background:linear-gradient(${color},transparent)"></span>`
      : ''
  return `<svg width="20" height="20" viewBox="0 0 24 24" ${look} stroke-linecap="round" stroke-linejoin="round"><path d="${ICON[c.kind]}"/></svg>
        ${course}`
}

export function carrierMark({ c, ships }: { c: Carrier; ships: Ship[] }, { sel, selCarrier, ringOf, priOf }: Look): Mark {
  const color = KIND_COLOR[c.kind] || '#38BDF8',
    ring = ringOf(ships)
  const active = (sel?.type === 'carrier' && sel.key === c.key) || selCarrier?.key === c.key
  const pulse = isMoving(c)
    ? `<span style="position:absolute;inset:-2px;border-radius:50%;border:2px solid ${color};animation:bykPulse 2s ease-out infinite"></span>`
    : ''
  return {
    key: c.key,
    type: 'carrier',
    lat: c.lat,
    lon: c.lon,
    size: 34,
    pri: priority(active, priOf(ships), ships.length) + 0.5,
    ring,
    name: c.name,
    count: ships.length,
    kind: c.kind,
    active,
    tip: `<b>${esc(c.name)}</b> · ${esc(c.from_code || '')} → ${esc(c.to_code || '')}<br>${ships.length}`,
    html: `<div style="position:relative;width:34px;height:34px;border-radius:50%;background:rgba(6,8,13,.82);border:2px solid ${color};display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 3px ${ring},0 0 0 ${active ? 8 : 0}px ${ring}55,0 2px 10px rgba(0,0,0,.5)">
        ${pulse}
        ${carrierPicture(c, color)}
        ${badge(ships.length, color)}</div>`,
  }
}

type Group = { lead: Mark; mem: Mark[]; pt: Spot; spread: boolean }
/** Marks that would overlap at this zoom become one group; the marks of an opened group stand alone. */
export function groupsOf(items: Mark[], map: LMap, spider: Spider): Group[] {
  const groups: Group[] = []
  const crowded = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < 36 && Math.abs(a.y - b.y) < 36
  items
    .slice()
    .sort((a, b) => b.pri - a.pri)
    .forEach(it => {
      const pt = map.latLngToLayerPoint([it.lat, it.lon])
      const spread = !!spider?.keys.includes(it.key)
      const g = spread ? undefined : groups.find(x => !x.spread && crowded(x.pt, pt))
      if (g) g.mem.push(it)
      else groups.push({ lead: it, mem: [it], pt, spread })
    })
  return groups
}

type On = { L: L; map: LMap; layer: LLayers; spider: Spider }
/** Where a group stands. The marks of an opened group spread out around its centre, with a thin line back to it. */
export function placeOf(g: Group, { L, map, layer, spider }: On): [number, number] {
  const it = g.lead
  if (!g.spread || !spider) return [it.lat, it.lon]
  const n = spider.keys.length,
    a = -Math.PI / 2 + (spider.keys.indexOf(it.key) / n) * Math.PI * 2,
    r = 46 + n * 6
  const c = map.latLngToLayerPoint([spider.lat, spider.lon])
  const to = map.layerPointToLatLng(L.point(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r))
  const line: Line = [
    [spider.lat, spider.lon],
    [to.lat, to.lng],
  ]
  L.polyline(line, { color: '#0F172A', weight: 1.5, opacity: 0.6, interactive: false }).addTo(layer)
  return line[1]
}

export function singleMarker(L: L, it: Mark, ll: [number, number]) {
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
  return m.bindTooltip(it.tip, { direction: 'top', offset: [0, -16] })
}

/** A numbered badge; its ring shows the states of everything in it */
export function groupMarker(L: L, g: Group, ll: [number, number], zIndexOffset: number) {
  const n = g.mem.length
  const segs = g.mem
    .map(x => x.ring)
    .sort()
    .map((c, i) => `${c} ${((i / n) * 360).toFixed(1)}deg ${(((i + 1) / n) * 360).toFixed(1)}deg`)
    .join(',')
  const html = `<div style="width:38px;height:38px;border-radius:50%;background:conic-gradient(${segs});display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,.45)"><span style="width:28px;height:28px;border-radius:50%;background:#0F172A;color:#fff;font:800 12px/28px ${font};text-align:center">${n}</span></div>`
  return L.marker(ll, {
    icon: L.divIcon({ html, className: 'byk-mm', iconSize: [38, 38], iconAnchor: [19, 19] }),
    zIndexOffset,
  })
}

/** A click on a badge: a small group spreads out, the map zooms in on a large one */
export function openGroup(map: LMap, g: Group, spread: (s: Spider) => void) {
  map.closePopup()
  if (g.mem.length <= 8) return spread({ keys: g.mem.map(x => x.key), lat: g.lead.lat, lon: g.lead.lon })
  map.flyToBounds(
    g.mem.map(x => [x.lat, x.lon]),
    { padding: [80, 80], maxZoom: 12, duration: 0.8 },
  )
}

const SIGN: Record<string, string> = { VESSEL: '⛴', FLIGHT: '✈', TRUCK: '🚚', PORT: '⚓', AIRPORT: '🛫', CUSTOMS: '🛡' }
type Here = { L: L; map: LMap; g: Group; ll: [number, number] }
/** A short list of everything in a group, ready to pick from */
export function listHere({ L, map, g, ll }: Here, pick: (it: Mark) => void) {
  const n = g.mem.length
  const list =
          `<div style="font:12px/1.3 ${font};min-width:180px"><div style="font-size:10px;font-weight:700;letter-spacing:.08em;color:#0EA5E9;margin-bottom:4px"><span>${n}</span> <span>HERE</span></div>` +
          g.mem
            .map(
              (x, i) =>
                `<div data-i="${i}" class="byk-mm-hl" style="display:flex;align-items:center;gap:7px;padding:4px 5px;border-radius:5px;cursor:pointer"><span style="width:9px;height:9px;border-radius:50%;background:${x.ring}"></span><span>${SIGN[x.kind] || '⌂'}</span><b translate="no" style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px">${esc(x.name)}</b>${x.count ? `<span translate="no">${x.count}</span>` : ''}</div>`,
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
      pick(g.mem[Number(row.dataset.i)])
    }),
  )
  el.addEventListener('mouseleave', () => map.closePopup())
}

/** A line over the date line goes on beyond 180 degrees instead of round the whole map */
export function unbroken(line: number[][]): Line {
  const pts = line.map(p => [p[0], p[1]] as [number, number])
  for (let i = 1; i < pts.length; i++) {
    while (pts[i][1] - pts[i - 1][1] > 180) pts[i][1] -= 360
    while (pts[i - 1][1] - pts[i][1] > 180) pts[i][1] += 360
  }
  return pts
}

/** What a carrier has behind it (its own trail when it is known), and dashed what is still to come */
export function drawRoute(L: L, to: LLayers, c: Carrier, route: [number, number, number][] | null | undefined) {
  const color = KIND_COLOR[c.kind] || '#38BDF8'
  const behind = { color, weight: 3, opacity: 0.9 }
  const trail = c.trail && c.trail.length > 1 ? c.trail : null
  if (trail) L.polyline(trail, behind).addTo(to)
  if (!route || route.length < 2) return
  const { done, todo } = splitRoute(route, c.progress, c.leg, c.state)
  if (done.length > 1 && !trail) L.polyline(done, behind).addTo(to)
  L.polyline(todo, { color, weight: 2, opacity: 0.7, dashArray: '6 8' }).addTo(to)
}
