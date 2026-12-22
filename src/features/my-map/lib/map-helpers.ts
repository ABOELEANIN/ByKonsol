// My MAP: constants and small helpers used by the map page (Leaflet loader, colours, labels, search).
import type * as Leaflet from 'leaflet'
import type { Ship } from './mapLib'
import { STATUS, DIR_LABEL, MODE_LABEL } from './mapLib'

export type Sel =
  { type: 'carrier'; key: string } | { type: 'place'; key: string } | { type: 'ship'; id: string } | null

const LEAFLET_JS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js'
const LEAFLET_JS_SRI = 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH'
const LEAFLET_CSS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'
const LEAFLET_CSS_SRI = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H'
export const POLL_MS = 30000
export const VIEW_KEY = 'byk-mymap-view'
/** Leaflet zoom level to 3D camera distance */
export const zDist = (z: number) => Math.max(20, 300 / Math.pow(1.6, z - 2))

export const STATUS_ORDER = [
  'IN_TRANSIT',
  'LOADING',
  'ARRIVED',
  'AT_CUSTOMS',
  'EXPORT_CUSTOMS',
  'CLEARED',
  'BOOKED',
  'DELIVERED',
]
export const PLACE_COLOR: Record<string, string> = {
  CUSTOMS: '#F59E0B',
  PORT: '#14B8A6',
  AIRPORT: '#14B8A6',
  SITE: '#818CF8',
}
/** Flow colours: inbound (import), outbound (export), local, and a carrier with both */
export const FLOW_COLOR: Record<string, string> = {
  IMPORT: '#2563EB',
  EXPORT: '#F97316',
  LOCAL: '#DB2777',
  MIXED: '#0D9488',
}
export const FLOW_KEY = 'byk-mymap-flows'
export const PLACE_LABEL: Record<string, string> = {
  CUSTOMS: 'Customs',
  PORT: 'Port',
  AIRPORT: 'Airport',
  SITE: 'Site',
  FACTORY: 'Factory',
  OFFICE: 'Office',
  WAREHOUSE: 'Warehouse',
}
/** Sites have no type of their own yet: read it from the name (plant / office / warehouse). */
const siteKind = (name: string) =>
  /plant|factory|industrial|zone|mill/i.test(name)
    ? 'FACTORY'
    : /office|customer|supplier|\bhq\b|head/i.test(name)
      ? 'OFFICE'
      : 'WAREHOUSE'
export const placeKind = (kind: string, name: string) => (kind === 'SITE' ? siteKind(name) : kind)
/** Colours that tell one shipment's cargo from another in the close-up */
export const CARGO_COLORS = [
  '#F97316',
  '#22C55E',
  '#3B82F6',
  '#EC4899',
  '#EAB308',
  '#06B6D4',
  '#8B5CF6',
  '#EF4444',
  '#84CC16',
  '#14B8A6',
  '#F43F5E',
  '#6366F1',
]
/** How many units to draw for a shipment: its containers by sea, ULDs by air, pallets by road */
export const cargoUnits = (s: Ship) =>
  s.mode === 'SEA'
    ? Math.max(1, Math.min(4, (s.containers || []).length || 1))
    : s.mode === 'AIR'
      ? Math.max(1, Math.min(4, Math.round((s.gross_kg || 0) / 1500) || 1))
      : Math.max(1, Math.min(6, Math.ceil((s.packages || 10) / 10)))
export const placeKey = (s: Ship) => s.place_code || `${s.lat},${s.lon}`

export const ICON: Record<string, string> = {
  VESSEL: 'M12 2v6M7 8h10l2 6H5zM3 18c1.5 1.2 3 1.2 4.5 0s3-1.2 4.5 0 3 1.2 4.5 0 3-1.2 4.5 0',
  FLIGHT:
    'M12 2c.8 0 1.4.7 1.4 1.6v5.2l7.6 4.4v2l-7.6-2.3v4.6l2.4 1.8V21L12 20l-3.8 1v-1.7l2.4-1.8v-4.6L3 15.2v-2l7.6-4.4V3.6C10.6 2.7 11.2 2 12 2z',
  TRUCK:
    'M2 6h11v9H2zM13 9h4l3 3v3h-7zM6 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  CUSTOMS: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zM9 12l2 2 4-4',
  PORT: 'M12 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 5v17M5 12H2a10 10 0 0 0 20 0h-3',
  AIRPORT: 'M12 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 5v17M5 12H2a10 10 0 0 0 20 0h-3',
  SITE: 'M3 21V9l9-6 9 6v12zM9 21v-6h6v6',
}

/** The Leaflet library (loaded from its CDN by loadLeaflet, then window.L). */
export type LeafletNS = typeof Leaflet
export type LMap = Leaflet.Map & { __mo?: MutationObserver }
export type LLayers = Leaflet.LayerGroup
export type LTiles = Leaflet.TileLayer
type LeafletWindow = Window & { L?: LeafletNS; __bykLeaflet?: Promise<LeafletNS> | null }
/** window.L once Leaflet has loaded */
export const leaflet = () => (window as LeafletWindow).L

export function loadLeaflet(): Promise<LeafletNS> {
  const w = window as LeafletWindow
  if (w.L) return Promise.resolve(w.L)
  if (w.__bykLeaflet) return w.__bykLeaflet
  w.__bykLeaflet = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-byk-leaflet]')) {
      const l = document.createElement('link')
      l.rel = 'stylesheet'
      l.href = LEAFLET_CSS
      l.integrity = LEAFLET_CSS_SRI
      l.crossOrigin = ''
      l.setAttribute('data-byk-leaflet', '1')
      document.head.appendChild(l)
    }
    const s = document.createElement('script')
    s.src = LEAFLET_JS
    s.integrity = LEAFLET_JS_SRI
    s.crossOrigin = ''
    s.async = true
    s.onload = () => (w.L ? resolve(w.L) : reject(new Error('Map library could not be loaded')))
    s.onerror = () => {
      w.__bykLeaflet = null
      reject(new Error('Map library could not be loaded'))
    }
    document.head.appendChild(s)
  })
  return w.__bykLeaflet
}

export const esc = (s: unknown) =>
  String(s == null ? '' : s).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c as '&'],
  )

/** Part of a route already travelled, in the direction of travel. */
export function splitRoute(
  route: [number, number, number][],
  progress: number | null,
  leg: string | null,
  state: string | null,
) {
  const pts = route.map(p => [p[0], p[1]] as [number, number])
  const fwd = leg !== 'B' ? pts : pts.slice().reverse()
  if (state !== 'UNDERWAY' || progress == null) return { done: [] as [number, number][], todo: fwd }
  const cum =
    leg !== 'B'
      ? route.map(p => p[2])
      : route
          .slice()
          .reverse()
          .map(p => route[route.length - 1][2] - p[2])
  const want = progress * cum[cum.length - 1]
  let i = 1
  while (i < cum.length - 1 && cum[i] < want) i++
  const seg = cum[i] - cum[i - 1] || 1
  const g = Math.max(0, Math.min(1, (want - cum[i - 1]) / seg))
  const here: [number, number] = [
    fwd[i - 1][0] + g * (fwd[i][0] - fwd[i - 1][0]),
    fwd[i - 1][1] + g * (fwd[i][1] - fwd[i - 1][1]),
  ]
  return { done: fwd.slice(0, i).concat([here]), todo: [here].concat(fwd.slice(i)) }
}

export function matches(s: Ship, q: string) {
  if (!q) return true
  const hay = [
    s.acid,
    s.reference,
    s.carrier_name,
    s.carrier_ident,
    s.voyage,
    s.bl_awb,
    (s.containers || []).join(' '),
    s.shipper,
    s.consignee,
    s.goods,
    s.hs_code,
    s.origin,
    s.origin_code,
    s.dest,
    s.dest_code,
    s.customs,
    s.place,
    s.company,
    s.module,
    s.lsp,
    STATUS[s.status]?.label,
    DIR_LABEL[s.direction],
    MODE_LABEL[s.mode],
    s.status,
  ]
    .join(' ')
    .toLowerCase()
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every(w => hay.includes(w))
}

/** What the database tells about a port or airport when its pin is opened (port info card). */
export type PortDetail = {
  lat?: number | null
  lon?: number | null
  cc?: string | null
  country?: string | null
  types?: string | null
  svc?: string[] | null
  name?: string | null
  unl?: string | null
  iata?: string | null
  icao?: string | null
  city?: string | null
  size?: string | null
}
