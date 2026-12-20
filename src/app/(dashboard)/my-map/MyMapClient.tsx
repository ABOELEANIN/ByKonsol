'use client'
// My MAP: live world map of the company's shipments (vessels, flights, trucks, ports and customs).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { mapRpc } from '@/lib/mapcache'
import { World3D, loadWorldLibs, webglOk, seedOf } from './world3d'
import { EarthGlobe, loadCesium } from './globe'
import type { W3Carrier, W3Place, W3CloseUp, W3Port } from './world3d'
import type { Ship, Carrier, MapData } from './lib'
import {
  STATUS,
  DIR_LABEL,
  MODE_LABEL,
  KIND_LABEL,
  KIND_COLOR,
  CAT,
  CAT_ORDER,
  COMPANY_COLORS,
  catOf,
  worstCat,
  font,
  mono,
  lang,
  fmtDate,
  fmtNum,
} from './lib'
import ShipCard from './ShipCard'
import { ReplayBar, snapshotAt, trackUntil } from './Replay'
import type { ReplayData } from './Replay'

type Sel = { type: 'carrier'; key: string } | { type: 'place'; key: string } | { type: 'ship'; id: string } | null

const LEAFLET_JS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js'
const LEAFLET_JS_SRI = 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH'
const LEAFLET_CSS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'
const LEAFLET_CSS_SRI = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H'
const POLL_MS = 30000
const VIEW_KEY = 'byk-mymap-view'
/** Leaflet zoom level to 3D camera distance */
const zDist = (z: number) => Math.max(20, 300 / Math.pow(1.6, z - 2))

const STATUS_ORDER = [
  'IN_TRANSIT',
  'LOADING',
  'ARRIVED',
  'AT_CUSTOMS',
  'EXPORT_CUSTOMS',
  'CLEARED',
  'BOOKED',
  'DELIVERED',
]
const PLACE_COLOR: Record<string, string> = { CUSTOMS: '#F59E0B', PORT: '#14B8A6', AIRPORT: '#14B8A6', SITE: '#818CF8' }
/** Flow colours: inbound (import), outbound (export), local, and a carrier with both */
const FLOW_COLOR: Record<string, string> = { IMPORT: '#2563EB', EXPORT: '#F97316', LOCAL: '#DB2777', MIXED: '#0D9488' }
const FLOW_KEY = 'byk-mymap-flows'
const PLACE_LABEL: Record<string, string> = {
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
const placeKind = (kind: string, name: string) => (kind === 'SITE' ? siteKind(name) : kind)
/** Colours that tell one shipment's cargo from another in the close-up */
const CARGO_COLORS = [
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
const cargoUnits = (s: Ship) =>
  s.mode === 'SEA'
    ? Math.max(1, Math.min(4, (s.containers || []).length || 1))
    : s.mode === 'AIR'
      ? Math.max(1, Math.min(4, Math.round((s.gross_kg || 0) / 1500) || 1))
      : Math.max(1, Math.min(6, Math.ceil((s.packages || 10) / 10)))
const placeKey = (s: Ship) => s.place_code || `${s.lat},${s.lon}`

const ICON: Record<string, string> = {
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

function loadLeaflet(): Promise<any> {
  const w = window as any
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
    s.onload = () => resolve(w.L)
    s.onerror = () => {
      w.__bykLeaflet = null
      reject(new Error('Map library could not be loaded'))
    }
    document.head.appendChild(s)
  })
  return w.__bykLeaflet
}

const esc = (s: any) =>
  String(s == null ? '' : s).replace(
    /[&<>"']/g,
    c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as any)[c],
  )

/** Part of a route already travelled, in the direction of travel. */
function splitRoute(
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

function matches(s: Ship, q: string) {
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

export default function MyMapClient({ isAdmin, companyName }: { isAdmin: boolean; companyName: string }) {
  const supabase = useMemo(() => createClient(), [])
  const [liveData, setData] = useState<MapData | null>(null)
  const [routes, setRoutes] = useState<Record<string, Carrier['route']>>({})
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [dir, setDir] = useState('')
  const [mode, setMode] = useState('')
  const [status, setStatus] = useState('')
  const [company, setCompany] = useState('')
  const [sel, setSel] = useState<Sel>(null)
  const [mapReady, setMapReady] = useState(false)
  const [updated, setUpdated] = useState<Date | null>(null)
  const [listOpen, setListOpen] = useState(true)
  const [view, setView] = useState<'3D' | '2D'>('3D')
  const [w3Ready, setW3Ready] = useState(false)
  const [note, setNote] = useState('')
  const [flows, setFlows] = useState(true)
  const [full, setFull] = useState<'' | 'api' | 'css'>('')
  const [wrapH, setWrapH] = useState(0)
  const [closeUp, setCloseUp] = useState<{ type: 'carrier' | 'place'; key: string } | null>(null)
  const [cargoSel, setCargoSel] = useState<string | null>(null)
  const [narrow, setNarrow] = useState(false)
  const [sheetMin, setSheetMin] = useState(false)
  const [legendOpen, setLegendOpen] = useState(false)
  const [mapOpt, setMapOpt] = useState(false)
  // filters and KPIs
  const [fModule, setFModule] = useState('')
  const [fPartner, setFPartner] = useState('')
  const [fLsp, setFLsp] = useState('')
  const [fPort, setFPort] = useState('')
  const [kpi, setKpi] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  // customs & documents layer, director colours
  const [cxLayer, setCxLayer] = useState(false)
  const [colorBy, setColorBy] = useState<'status' | 'company'>('status')
  // timeline replay
  const [replayOn, setReplayOn] = useState(false)
  const [rp, setRp] = useState<ReplayData | null>(null)
  const [rHours, setRHours] = useState(72)
  const [rSpeed, setRSpeed] = useState(4)
  const [rPlaying, setRPlaying] = useState(false)
  const [rt, setRt] = useState(0)
  const [rLoading, setRLoading] = useState(false)
  const [rErr, setRErr] = useState('')
  const rtRef = useRef(0)
  const data = useMemo(
    () => (liveData && replayOn && rp ? snapshotAt(liveData, rp, rt) : liveData),
    [liveData, replayOn, rp, rt],
  )
  const nowMs = data ? Date.parse(data.now) : Date.now()
  const admin = isAdmin || !!liveData?.is_admin
  const director = !!liveData?.is_director
  const multi = admin && !company && (liveData?.companies?.length || 0) > 1
  const byCompany = multi && colorBy === 'company'
  const compColor = useMemo(() => {
    const m: Record<string, string> = {}
    ;(liveData?.companies || []).forEach((c, i) => {
      m[c.id] = COMPANY_COLORS[i % COMPANY_COLORS.length]
    })
    return m
  }, [liveData])
  /** Halo colour of a group of shipments: their most urgent state, or their company in the director view. */
  const ringOf = (list: Ship[]) => {
    if (byCompany && list.length) {
      const n: Record<string, number> = {}
      list.forEach(s => {
        n[s.company_id] = (n[s.company_id] || 0) + 1
      })
      const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0]
      return Object.keys(n).length > 1 ? '#64748B' : compColor[top] || '#64748B'
    }
    return CAT[worstCat(list, nowMs)].color
  }
  const priOf = (list: Ship[]) => 3 - CAT_ORDER.indexOf(worstCat(list, nowMs))
  const closeUpRef = useRef(closeUp)
  closeUpRef.current = closeUp
  // phones and narrow windows: the list and the details become sheets over the map
  useEffect(() => {
    const f = () => setNarrow(window.innerWidth < 720)
    f()
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  useEffect(() => {
    if (narrow) setListOpen(false)
  }, [narrow])
  useEffect(() => {
    setSheetMin(false)
  }, [sel, closeUp])
  const zoomInRef = useRef<(p: { type: 'carrier' | 'place'; key: string }) => void>(() => undefined)
  const wrapRef = useRef<HTMLDivElement>(null)
  const w3El = useRef<HTMLDivElement>(null)
  const w3Ref = useRef<World3D | null>(null)
  // tilt, turn and compass buttons of the 3D world
  const vbtn: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 'none',
    borderTop: '1px solid #E2E8F0',
    background: 'transparent',
    width: 32,
    height: 30,
    cursor: 'pointer',
    color: '#334155',
    padding: 0,
  }
  const pickRef = useRef<(p: { type: 'carrier' | 'place'; key: string }) => void>(() => undefined)
  const mapEl = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)
  const layerRef = useRef<any>(null)
  const routeLayerRef = useRef<any>(null)
  const flowLayerRef = useRef<any>(null)
  const tileRef = useRef<any>(null)
  const fittedRef = useRef(false)
  // the signed-in LD / LM's own country (or the chosen company's): the map opens on it, with its sea ports and airports
  const [sat, setSat] = useState(false)
  const [satBusy, setSatBusy] = useState(false)
  const satEl = useRef<HTMLDivElement | null>(null)
  const satRef = useRef<EarthGlobe | null>(null)
  const [portInfo, setPortInfo] = useState<{
    p: W3Port
    d: Record<string, any> | null
    d2?: Record<string, any> | null
  } | null>(null)
  const [portCu, setPortCu] = useState<{ code: string; unl: string; kind: string; name: string; twin?: string } | null>(
    null,
  )
  const [home, setHome] = useState<{ cc: string; home: string | null; ports: W3Port[] } | null>(null)
  // country picker: '' = the user's own country (from the company)
  const [pickCc, setPickCc] = useState('')
  const [portKinds, setPortKinds] = useState<string[] | null>(null)
  const [countries, setCountries] = useState<{ code: string; name: string }[]>([])
  const homeOnRef = useRef(false)
  const [z2, setZ2] = useState(0)
  const [spider, setSpider] = useState<{ keys: string[]; lat: number; lon: number } | null>(null)

  const load = useCallback(
    async (withRoutes: boolean) => {
      const use = (d: unknown, kept: boolean) => {
        const md = d as MapData
        if (!md || !Array.isArray(md.carriers)) return
        if (withRoutes) {
          const r: Record<string, Carrier['route']> = {}
          md.carriers.forEach(c => {
            r[c.key] = c.route
          })
          setRoutes(r)
        }
        setErr('')
        setData(md)
        if (!kept) setUpdated(new Date())
      }
      const { data: d, error } = await mapRpc(
        supabase,
        'fn_my_map',
        { p_company: company || null, p_routes: withRoutes },
        withRoutes ? (k: unknown) => use(k, true) : undefined,
      )
      if (error) {
        setErr(error.message)
        return
      }
      use(d, false)
    },
    [supabase, company],
  )

  useEffect(() => {
    fittedRef.current = false
    load(true)
    const t = setInterval(() => {
      if (!document.hidden) load(false)
    }, POLL_MS)
    return () => clearInterval(t)
  }, [load])

  // replay: load the history of the chosen period, start at its beginning and play
  useEffect(() => {
    if (!replayOn) {
      setRp(null)
      setRPlaying(false)
      setRErr('')
      return
    }
    let gone = false
    setRLoading(true)
    setRErr('')
    setRPlaying(false)
    supabase
      .rpc('fn_my_map_replay', {
        p_company: company || null,
        p_hours: rHours,
        p_step_min: rHours <= 24 ? 10 : rHours <= 72 ? 30 : 60,
      })
      .then((res: { data: unknown; error: { message: string } | null }) => {
        const { data: d, error } = res
        if (gone) return
        setRLoading(false)
        if (error) {
          setRErr(error.message)
          return
        }
        const r = d as ReplayData
        setRp(r)
        rtRef.current = Date.parse(r.from)
        setRt(rtRef.current)
        setRPlaying(true)
      })
    return () => {
      gone = true
    }
  }, [replayOn, rHours, company, supabase])
  useEffect(() => {
    if (!rPlaying || !rp) return
    let raf = 0,
      last = performance.now(),
      shown = 0
    const end = Date.parse(rp.to)
    const tick = (now: number) => {
      rtRef.current = Math.min(end, rtRef.current + (now - last) * rSpeed * 3600)
      last = now
      if (now - shown > (view === '3D' ? 90 : 250) || rtRef.current >= end) {
        shown = now
        setRt(rtRef.current)
      }
      if (rtRef.current >= end) {
        setRPlaying(false)
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [rPlaying, rp, rSpeed, view])
  const replayT = (t: number) => {
    rtRef.current = t
    setRt(t)
  }
  const replayPlay = (p: boolean) => {
    if (p && rp && rtRef.current >= Date.parse(rp.to)) replayT(Date.parse(rp.from))
    setRPlaying(p)
  }
  const toggleReplay = () => {
    setReplayOn(r => !r)
    setCloseUp(null)
    setCargoSel(null)
  }

  // the map is always the 3D world; the 2D map is only a fallback for a device that cannot draw 3D
  useEffect(() => {
    try {
      localStorage.removeItem(VIEW_KEY)
    } catch {
      /* ignore */
    }
    if (!webglOk()) {
      setView('2D')
      setNote('The 3D map could not start on this device, so the 2D map is shown.')
    }
  }, [])

  // 3D world setup
  useEffect(() => {
    if (view !== '3D') return
    let cancelled = false
    loadWorldLibs()
      .then(libs => {
        if (cancelled || !w3El.current || w3Ref.current) return
        try {
          const w = (w3Ref.current = new World3D(w3El.current, libs, p => pickRef.current(p)))
          w.onZoomIn = p => zoomInRef.current(p)
          w.onZoomOut = () => {
            setCloseUp(null)
            setCargoSel(null)
          }
          w.onCargo = ref => setCargoSel(ref)
          w.onPortInfo = p => {
            setPortInfo({ p, d: null })
            const put = (d: unknown) =>
              setPortInfo(cur => (cur && cur.p === p ? { ...cur, d: (d as Record<string, any>) || {} } : cur))
            if (p.nb && p.nb.code) {
              const put2 = (d: unknown) =>
                setPortInfo(cur => (cur && cur.p === p ? { ...cur, d2: (d as Record<string, any>) || {} } : cur))
              mapRpc(supabase, 'fn_map_port_info', { p_kind: 'B', p_code: p.nb.code }, put2).then(
                (res: { data: unknown; error: { message: string } | null }) => {
                  put2(res.data)
                },
              )
            }
            mapRpc(supabase, 'fn_map_port_info', { p_kind: p.kind, p_code: p.code }, put).then(
              (res: { data: unknown; error: { message: string } | null }) => {
                put(res.data)
              },
            )
          }
          setW3Ready(true)
        } catch (e: any) {
          setView('2D')
          setNote('The 3D map could not start on this device, so the 2D map is shown.')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setView('2D')
          setNote('The 3D map could not start on this device, so the 2D map is shown.')
        }
      })
    return () => {
      cancelled = true
      setW3Ready(false)
      if (w3Ref.current) {
        w3Ref.current.dispose()
        w3Ref.current = null
      }
    }
  }, [view])

  // 2D map setup
  useEffect(() => {
    if (view !== '2D') return
    let cancelled = false
    loadLeaflet()
      .then(L => {
        if (cancelled || !mapEl.current || mapRef.current) return
        const map = L.map(mapEl.current, {
          worldCopyJump: true,
          minZoom: 2,
          zoomControl: true,
          attributionControl: true,
        }).setView([28, 30], 3)
        mapRef.current = map
        layerRef.current = L.layerGroup().addTo(map)
        flowLayerRef.current = L.layerGroup().addTo(map)
        routeLayerRef.current = L.layerGroup().addTo(map)
        const setTiles = () => {
          const light = document.documentElement.dataset.theme === 'light'
          if (tileRef.current) map.removeLayer(tileRef.current)
          tileRef.current = L.tileLayer(
            `https://{s}.basemaps.cartocdn.com/${light ? 'light_all' : 'dark_all'}/{z}/{x}/{y}{r}.png`,
            {
              subdomains: 'abcd',
              maxZoom: 19,
              attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
            },
          ).addTo(map)
          tileRef.current.bringToBack()
        }
        setTiles()
        const mo = new MutationObserver(setTiles)
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
        ;(map as any).__mo = mo
        map.on('zoomend', () => {
          setSpider(null)
          setZ2(v => v + 1)
        })
        map.on('click', () => setSpider(null))
        setMapReady(true)
        setTimeout(() => map.invalidateSize(), 50)
      })
      .catch(e => setErr(e.message))
    return () => {
      cancelled = true
      setMapReady(false)
      if (mapRef.current) {
        try {
          mapRef.current.__mo?.disconnect()
          mapRef.current.remove()
        } catch {
          /* ignore */
        }
        mapRef.current = null
      }
    }
  }, [view])

  useEffect(() => {
    const m = mapRef.current
    if (m) setTimeout(() => m.invalidateSize(), 220)
  }, [listOpen, sel, view, full, wrapH])

  // filters: direction, mode, module, partner, carrier / LSP, port, customs layer and search; then the KPI and status picked
  const hasMissing = (s: Ship) => !!s.cx?.hold || (s.cx?.docs || []).some(d => d.state === 'MISSING')
  const kpiTest: Record<string, (s: Ship) => boolean> = {
    IN_TRANSIT: s => s.status === 'IN_TRANSIT',
    CUSTOMS: s => s.status === 'AT_CUSTOMS' || s.status === 'EXPORT_CUSTOMS',
    DELAYED: s => catOf(s, nowMs) === 'DELAYED',
    HOLD: hasMissing,
    ARRIVING: s => {
      const e = s.eta ? Date.parse(s.eta) : NaN
      return (
        !isNaN(e) &&
        e >= nowMs &&
        e <= nowMs + 7 * 86400e3 &&
        ['ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED'].indexOf(s.status) < 0
      )
    },
    DELIVERED_WEEK: s => s.status === 'DELIVERED' && !!s.status_at && nowMs - Date.parse(s.status_at) <= 7 * 86400e3,
  }
  const passBase = (s: Ship) =>
    (!dir || s.direction === dir) &&
    (!mode || s.mode === mode) &&
    (!fModule || s.module === fModule) &&
    (!fPartner || s.shipper === fPartner || s.consignee === fPartner) &&
    (!fLsp || s.lsp === fLsp) &&
    (!fPort || [s.origin_code, s.dest_code, s.place_code, s.customs_code].indexOf(fPort) >= 0) &&
    (!cxLayer || ['ARRIVED', 'AT_CUSTOMS', 'EXPORT_CUSTOMS', 'CLEARED'].indexOf(s.status) >= 0 || hasMissing(s)) &&
    matches(s, q.trim())
  const baseShips = useMemo(
    () => (data?.shipments || []).filter(passBase),
    [data, dir, mode, fModule, fPartner, fLsp, fPort, cxLayer, q],
  ) // eslint-disable-line react-hooks/exhaustive-deps
  const ships = useMemo(
    () => baseShips.filter(s => (!status || s.status === status) && (!kpi || !kpiTest[kpi] || kpiTest[kpi](s))),
    [baseShips, status, kpi, nowMs],
  ) // eslint-disable-line react-hooks/exhaustive-deps
  const kpiCounts = useMemo(() => {
    const c: Record<string, number> = {}
    const list = baseShips.filter(s => !status || s.status === status)
    Object.keys(kpiTest).forEach(k => {
      c[k] = list.filter(kpiTest[k]).length
    })
    return c
  }, [baseShips, status, nowMs]) // eslint-disable-line react-hooks/exhaustive-deps
  // choices for the filter panel, from all shipments
  const opts = useMemo(() => {
    const mods = new Set<string>(),
      parts = new Set<string>(),
      lsps = new Set<string>(),
      ports: Record<string, string> = {}
    ;(liveData?.shipments || []).forEach(s => {
      if (s.module) mods.add(s.module)
      if (s.shipper) parts.add(s.shipper)
      if (s.consignee) parts.add(s.consignee)
      if (s.lsp) lsps.add(s.lsp)
      if (s.origin_code) ports[s.origin_code] = s.origin || s.origin_code
      if (s.dest_code) ports[s.dest_code] = s.dest || s.dest_code
      if (s.customs_code) ports[s.customs_code] = s.customs || s.customs_code
    })
    const srt = (x: Set<string>) => Array.from(x).sort((a, b) => a.localeCompare(b))
    return {
      mods: srt(mods),
      parts: srt(parts),
      lsps: srt(lsps),
      ports: Object.keys(ports)
        .sort((a, b) => ports[a].localeCompare(ports[b]))
        .map(k => [k, ports[k]] as [string, string]),
    }
  }, [liveData])
  const nFilters = [fModule, fPartner, fLsp, fPort].filter(Boolean).length
  const clearFilters = () => {
    setFModule('')
    setFPartner('')
    setFLsp('')
    setFPort('')
    setKpi('')
    setStatus('')
    setDir('')
    setMode('')
    setCxLayer(false)
  }
  // per company, for the director view
  const cxMissing = useMemo(() => (data?.shipments || []).filter(hasMissing).length, [data]) // eslint-disable-line react-hooks/exhaustive-deps
  const perCompany = useMemo(() => {
    if (!multi) return []
    const m: Record<
      string,
      { id: string; name: string; n: number; transit: number; customs: number; delayed: number }
    > = {}
    ;(liveData?.companies || []).forEach(c => {
      m[c.id] = { id: c.id, name: c.name, n: 0, transit: 0, customs: 0, delayed: 0 }
    })
    baseShips.forEach(s => {
      const r = m[s.company_id]
      if (!r) return
      r.n++
      if (s.status === 'IN_TRANSIT') r.transit++
      if (s.status === 'AT_CUSTOMS' || s.status === 'EXPORT_CUSTOMS') r.customs++
      if (catOf(s, nowMs) === 'DELAYED') r.delayed++
    })
    return Object.keys(m).map(k => m[k])
  }, [multi, liveData, baseShips, nowMs])

  const carriers = useMemo(() => {
    const keys: Record<string, Ship[]> = {}
    ships.forEach(s => {
      if (s.status === 'IN_TRANSIT' && s.carrier_key) (keys[s.carrier_key] = keys[s.carrier_key] || []).push(s)
    })
    const all = data?.carriers || []
    // a carrier is shown when it carries a filtered shipment, or when a filtered shipment is waiting for it
    const waiting: Record<string, boolean> = {}
    ships.forEach(s => {
      if (s.carrier_key) waiting[s.carrier_key] = true
    })
    return all.filter(c => keys[c.key] || (q.trim() && waiting[c.key])).map(c => ({ c, ships: keys[c.key] || [] }))
  }, [ships, data, q])

  const places = useMemo(() => {
    const g: Record<string, { key: string; name: string; kind: string; lat: number; lon: number; ships: Ship[] }> = {}
    ships.forEach(s => {
      if (s.status === 'IN_TRANSIT' || s.lat == null || s.lon == null) return
      const key = s.place_code || `${s.lat},${s.lon}`
      if (!g[key])
        g[key] = { key, name: s.place || key, kind: s.place_kind || 'SITE', lat: s.lat, lon: s.lon, ships: [] }
      g[key].ships.push(s)
    })
    return Object.keys(g).map(k => g[k])
  }, [ships])

  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    baseShips
      .filter(s => !kpi || !kpiTest[kpi] || kpiTest[kpi](s))
      .forEach(s => {
        c[s.status] = (c[s.status] || 0) + 1
      })
    return c
  }, [baseShips, kpi, nowMs]) // eslint-disable-line react-hooks/exhaustive-deps

  const selShips: Ship[] = useMemo(() => {
    if (!sel || !data) return []
    if (sel.type === 'ship') return data.shipments.filter(s => s.id === sel.id)
    if (sel.type === 'carrier') return ships.filter(s => s.carrier_key === sel.key && s.status === 'IN_TRANSIT')
    return ships.filter(s => s.status !== 'IN_TRANSIT' && (s.place_code || `${s.lat},${s.lon}`) === sel.key)
  }, [sel, data, ships])
  const selCarrier = useMemo(() => {
    if (!sel || !data) return null
    const key =
      sel.type === 'carrier'
        ? sel.key
        : sel.type === 'ship'
          ? data.shipments.find(s => s.id === sel.id)?.carrier_key
          : null
    return key ? data.carriers.find(c => c.key === key) || null : null
  }, [sel, data])
  const selPlace = sel?.type === 'place' ? places.find(p => p.key === sel.key) || null : null
  // replay: the track actually travelled by the selected carrier, next to its planned route
  const rIdx = rp ? Math.floor((rt - Date.parse(rp.from)) / (rp.step_min * 60000)) : -1
  const trackKey = replayOn && rp && selCarrier ? selCarrier.key : ''
  const track = useMemo(() => (trackKey && rp ? trackUntil(rp, trackKey, rt) : null), [trackKey, rp, rIdx]) // eslint-disable-line react-hooks/exhaustive-deps

  // draw markers (2D): status halos, crowded spots merged into numbered badges that spread out or zoom in, hover lists
  useEffect(() => {
    const L = (window as any).L,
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
    const groups: { lead: It; mem: It[]; pt: any; sp: boolean }[] = []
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
        el.querySelectorAll('[data-i]').forEach((row: any) =>
          row.addEventListener('click', () => {
            map.closePopup()
            setSpider(null)
            pickIt(g.mem[+row.dataset.i])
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
  }, [mapReady, data, places, carriers, sel, selCarrier, z2, spider, byCompany, compColor]) // eslint-disable-line react-hooks/exhaustive-deps

  // selected carrier route
  useEffect(() => {
    const L = (window as any).L,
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
  }, [mapReady, selCarrier?.key, selCarrier?.progress, routes, track]) // eslint-disable-line react-hooks/exhaustive-deps

  // flow of each carrier: import (inbound), export (outbound), local, or both
  const flowOf = useMemo(() => {
    const f: Record<string, string> = {}
    const by: Record<string, Record<string, number>> = {}
    ships.forEach(s => {
      if (s.carrier_key) {
        const b = (by[s.carrier_key] = by[s.carrier_key] || {})
        b[s.direction] = (b[s.direction] || 0) + 1
      }
    })
    Object.keys(by).forEach(k => {
      const d = Object.keys(by[k])
      f[k] =
        d.length === 1 ? d[0] : d.indexOf('LOCAL') >= 0 && d.length === 2 ? d.filter(x => x !== 'LOCAL')[0] : 'MIXED'
    })
    return f
  }, [ships])

  // the map fills the rest of the window height
  useLayoutEffect(() => {
    const fit = () => {
      const el = wrapRef.current
      if (!el) return
      const top = el.getBoundingClientRect().top + window.scrollY
      setWrapH(
        Math.max(
          window.innerWidth < 720 ? 360 : 420,
          Math.round(window.innerHeight - top - (window.innerWidth < 720 ? 8 : 16)),
        ),
      )
    }
    fit()
    window.addEventListener('resize', fit)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
    if (ro && wrapRef.current?.parentElement) ro.observe(wrapRef.current.parentElement)
    return () => {
      window.removeEventListener('resize', fit)
      if (ro) ro.disconnect()
    }
  }, [])

  // full screen: the browser's own full screen, or a full-window view where that is not available
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFull(f => (f === 'api' ? '' : f))
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (closeUpRef.current) {
        setCloseUp(null)
        setCargoSel(null)
        return
      }
      setFull(f => (f === 'css' ? '' : f))
    }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('keydown', onKey)
    }
  }, [])
  const toggleFull = () => {
    if (full === 'api') {
      document.exitFullscreen().catch(() => setFull(''))
      return
    }
    if (full === 'css') {
      setFull('')
      return
    }
    const el = wrapRef.current as any
    if (el && el.requestFullscreen && document.fullscreenEnabled)
      el.requestFullscreen()
        .then(() => setFull('api'))
        .catch(() => setFull('css'))
    else setFull('css')
  }

  useEffect(() => {
    try {
      if (localStorage.getItem(FLOW_KEY) === '0') setFlows(false)
    } catch {
      /* ignore */
    }
  }, [])
  const toggleFlows = () => {
    const v = !flows
    setFlows(v)
    try {
      localStorage.setItem(FLOW_KEY, v ? '1' : '0')
    } catch {
      /* ignore */
    }
  }
  useEffect(() => {
    if (w3Ready) w3Ref.current?.setFlowsVisible(flows)
  }, [w3Ready, flows])

  // 2D: every route as a moving dashed line in its flow colour
  useEffect(() => {
    const L = (window as any).L,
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
  }, [mapReady, carriers, routes, flowOf, flows, selCarrier])

  // 3D: models, labels and the selected route
  const selKey = sel?.type === 'carrier' || sel?.type === 'place' ? sel.key : selCarrier?.key || ''
  useEffect(() => {
    const w = w3Ref.current
    if (!w3Ready || !w || !data) return
    const wc: W3Carrier[] = carriers.map(({ c, ships: cs }) => ({
      key: c.key,
      kind: c.kind,
      name: c.name,
      lat: c.lat,
      lon: c.lon,
      heading: c.heading,
      state: c.state,
      leg: c.leg,
      progress: c.progress,
      route: routes[c.key] || null,
      count: cs.length,
      color: KIND_COLOR[c.kind] || '#38BDF8',
      active: c.key === selKey,
      flow: flowOf[c.key],
      flowColor: flowOf[c.key] ? FLOW_COLOR[flowOf[c.key]] : undefined,
      vtype: c.vessel_type,
      speed: c.speed_kmh,
      ring: ringOf(cs),
      eta: c.eta ? fmtDate(c.eta) : undefined,
      pri: priOf(cs),
    }))
    if (selCarrier && !wc.some(x => x.key === selCarrier.key)) {
      const c = selCarrier
      wc.push({
        key: c.key,
        kind: c.kind,
        name: c.name,
        lat: c.lat,
        lon: c.lon,
        heading: c.heading,
        state: c.state,
        leg: c.leg,
        progress: c.progress,
        route: routes[c.key] || null,
        count: 0,
        color: KIND_COLOR[c.kind] || '#38BDF8',
        active: true,
      })
    }
    const wp: W3Place[] = places.map(p => ({
      key: p.key,
      kind: placeKind(p.kind, p.name),
      name: p.name,
      lat: p.lat,
      lon: p.lon,
      count: p.ships.length,
      color: PLACE_COLOR[p.kind] || '#818CF8',
      active: p.key === selKey,
      ring: ringOf(p.ships),
      pri: priOf(p.ships),
    }))
    w.setData(wc, wp, selKey)
    if (!fittedRef.current && !homeOnRef.current) {
      const pts: [number, number][] = []
      wc.forEach(c => pts.push([c.lat, c.lon]))
      wp.forEach(p => pts.push([p.lat, p.lon]))
      if (pts.length) {
        fittedRef.current = true
        w.fitPoints(pts, 260, 40)
      }
    }
  }, [w3Ready, data, places, carriers, selKey, selCarrier, routes, flowOf, byCompany, compColor]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let off = false
    let shown = ''
    const geo = (res: { data: unknown; error: { message: string } | null }) => {
      if (off) return
      const sig = res.error ? 'e' : JSON.stringify(res.data)
      if (sig === shown) return
      shown = sig
      const d = res.data as {
        cc: string | null
        home: string | null
        ports: {
          k: W3Port['kind']
          c: string
          n: string
          la: number
          lo: number
          r: number
          x?: string
          xc?: string
          xn?: string
        }[]
      } | null
      setPortInfo(null)
      w3Ref.current?.markPort(null)
      if (res.error || !d || !d.cc) {
        setHome(null)
        return
      }
      setHome({
        cc: d.cc,
        home: d.home,
        ports: (d.ports || []).map(p => ({
          kind: p.k,
          code: p.c,
          name: p.n,
          lat: p.la,
          lon: p.lo,
          rank: p.r,
          nb: p.k === 'B' && p.xc ? { code: p.x, cc: p.xc, name: p.xn } : undefined,
        })),
      })
    }
    mapRpc(supabase, 'fn_map_country_geo', { p_company: company || null, p_cc: pickCc || null }, (k: unknown) =>
      geo({ data: k, error: null }),
    ).then(geo)
    return () => {
      off = true
    }
  }, [supabase, company, pickCc])
  // the picker's list: map countries, names in the page language (follows language changes)
  useEffect(() => {
    const w = w3Ref.current
    if (!w3Ready || !w) return
    const fill = () => setCountries(w.countryList(document.documentElement.lang || 'en'))
    fill()
    const mo = new MutationObserver(fill)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
    return () => mo.disconnect()
  }, [w3Ready])
  useEffect(() => {
    const w = w3Ref.current
    if (view === '3D') {
      if (!w3Ready || !w) return
      homeOnRef.current = !!home && w.focusCountry(home.cc, home.ports)
      return
    }
    // 2D (only when the device cannot draw 3D): fit the country's ports
    const map = mapRef.current
    if (!mapReady || !map || !home || !home.ports.length) return
    homeOnRef.current = true
    map.fitBounds(
      home.ports.map(p => [p.lat, p.lon]),
      { padding: [30, 30], maxZoom: 7 },
    )
  }, [w3Ready, mapReady, view, home]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (w3Ready) w3Ref.current?.setLive(!replayOn)
  }, [w3Ready, replayOn])
  useEffect(() => {
    if (w3Ready) w3Ref.current?.setTrack(track, selCarrier?.kind)
  }, [w3Ready, track]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const w = w3Ref.current
    if (!w3Ready || !w) return
    const c = selCarrier
    w.setRoute(
      c
        ? {
            key: c.key,
            kind: c.kind,
            name: c.name,
            lat: c.lat,
            lon: c.lon,
            heading: c.heading,
            state: c.state,
            leg: c.leg,
            progress: c.progress,
            route: routes[c.key] || null,
            count: 0,
            color: KIND_COLOR[c.kind] || '#38BDF8',
            active: true,
          }
        : null,
    )
  }, [
    w3Ready,
    selCarrier?.key,
    selCarrier?.leg,
    selCarrier?.state,
    replayOn ? Math.round((selCarrier?.progress || 0) * 200) : selCarrier?.progress,
    routes,
  ]) // eslint-disable-line react-hooks/exhaustive-deps

  // one way to move either map
  const flyTo = (lat: number, lon: number, zoom: number) => {
    if (view === '3D') {
      w3Ref.current?.flyTo(lat, lon, zDist(zoom))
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
  pickRef.current = p => {
    if (p.type === 'carrier') {
      const c = data?.carriers.find(x => x.key === p.key)
      setSel({ type: 'carrier', key: p.key })
      if (c) flyTo(c.lat, c.lon, 8)
    } else {
      const pl = places.find(x => x.key === p.key)
      setSel({ type: 'place', key: p.key })
      if (pl) flyTo(pl.lat, pl.lon, 8)
    }
  }

  // close-up: one carrier or place on its own, with every shipment of the company on it
  const openCloseUp = (target: Sel) => {
    if (!target || !data || view !== '3D') return
    if (target.type === 'ship') {
      const s = data.shipments.find(x => x.id === target.id)
      if (!s) return
      setSel(target)
      setCargoSel(s.reference)
      if (s.status === 'IN_TRANSIT' && s.carrier_key) setCloseUp({ type: 'carrier', key: s.carrier_key })
      else if (s.lat != null && s.lon != null) setCloseUp({ type: 'place', key: placeKey(s) })
      return
    }
    setSel(target)
    setCargoSel(null)
    setCloseUp(target)
  }
  zoomInRef.current = p => openCloseUp(p)
  const exitCloseUp = () => {
    setCloseUp(null)
    setCargoSel(null)
  }
  const cuShips: Ship[] = useMemo(() => {
    if (!closeUp || !data) return []
    const list =
      closeUp.type === 'carrier'
        ? data.shipments.filter(s => s.carrier_key === closeUp.key && s.status === 'IN_TRANSIT')
        : closeUp.key.startsWith('pin:')
          ? data.shipments.filter(
              s =>
                s.status !== 'IN_TRANSIT' &&
                !!s.place_code &&
                !!portCu &&
                (s.place_code === portCu.unl || s.place_code === portCu.code),
            )
          : data.shipments.filter(s => s.status !== 'IN_TRANSIT' && s.lat != null && placeKey(s) === closeUp.key)
    return list.slice().sort((a, b) => a.reference.localeCompare(b.reference))
  }, [closeUp, data, portCu])
  const cuColor = useMemo(() => {
    const m: Record<string, string> = {}
    cuShips.forEach((s, i) => {
      m[s.reference] = CARGO_COLORS[i % CARGO_COLORS.length]
    })
    return m
  }, [cuShips])
  const cuCarrier = closeUp?.type === 'carrier' ? data?.carriers.find(c => c.key === closeUp.key) || null : null
  const cuPlace = useMemo(() => {
    if (!closeUp || closeUp.type !== 'place' || !data) return null
    if (closeUp.key.startsWith('pin:'))
      return portCu ? { name: portCu.name, kind: portCu.kind, sub: portCu.twin } : null
    const s = data.shipments.find(x => x.lat != null && placeKey(x) === closeUp.key)
    return s
      ? {
          name: s.place || closeUp.key,
          kind: placeKind(s.place_kind || 'SITE', s.place || ''),
          sub: undefined as string | undefined,
        }
      : null
  }, [closeUp, data, portCu])
  const cuSpec: W3CloseUp | null = useMemo(() => {
    if (!closeUp) return null
    const cargo = cuShips.map(s => ({
      ref: s.reference,
      color: cuColor[s.reference],
      units: cargoUnits(s),
      mode: s.mode,
      label: s.gross_kg != null ? `${fmtNum(s.gross_kg)} kg` : s.packages != null ? `${fmtNum(s.packages)} pkg` : '',
    }))
    if (cuCarrier)
      return {
        type: 'carrier',
        key: cuCarrier.key,
        kind: cuCarrier.kind,
        name: cuCarrier.name,
        sub: cuCarrier.operator || undefined,
        state: cuCarrier.state,
        cargo,
        seed: seedOf(cuCarrier.key),
      }
    if (cuPlace)
      return { type: 'place', key: closeUp.key, kind: cuPlace.kind, name: cuPlace.name, sub: cuPlace.sub, cargo }
    return null
  }, [closeUp, cuShips, cuColor, cuCarrier, cuPlace])
  const cuSig = cuSpec ? JSON.stringify(cuSpec) : ''
  useEffect(() => {
    const w = w3Ref.current
    if (!w3Ready || !w) return
    if (cuSpec) w.openCloseUp(cuSpec)
    else {
      w.closeCloseUp()
      if (closeUpRef.current) setCloseUp(null)
    }
  }, [w3Ready, cuSig])
  useEffect(() => {
    if (w3Ready) w3Ref.current?.focusCargo(cargoSel)
  }, [w3Ready, cuSig, cargoSel])
  const inCloseUp = !!(closeUp && cuSpec && view === '3D')
  // satellite globe: remembered per browser, fed by the drawn map while it is shown
  useEffect(() => {
    if (!w3Ready) return
    try {
      if (localStorage.getItem('byk_mm_sat') === '1') setSat(true)
    } catch {
      /* private mode */
    }
  }, [w3Ready])
  useEffect(() => {
    const w = w3Ref.current
    if (!sat || !w3Ready || !w || !satEl.current) return
    let gone = false
    setSatBusy(true)
    loadCesium()
      .then(Cz => {
        if (gone || !satEl.current || w3Ref.current !== w) return
        try {
          const g = (satRef.current = new EarthGlobe(satEl.current, Cz, w))
          w.sat = g
        } catch {
          setSat(false)
          setNote('The satellite view could not start on this device.')
        }
        setSatBusy(false)
      })
      .catch(() => {
        if (!gone) {
          setSat(false)
          setSatBusy(false)
          setNote('The satellite view could not start on this device.')
        }
      })
    return () => {
      gone = true
      const g = satRef.current
      satRef.current = null
      if (g) {
        const v = g.view()
        w.satDone(v)
        g.dispose()
      } else w.satDone(null)
    }
  }, [sat, w3Ready]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggleSat = () =>
    setSat(v => {
      try {
        localStorage.setItem('byk_mm_sat', v ? '0' : '1')
      } catch {
        /* private mode */
      }
      return !v
    })
  useEffect(() => {
    if (!w3Ready) return
    if (narrow)
      w3Ref.current?.setStagePad(
        0,
        inCloseUp ? (sheetMin ? 90 : Math.round((wrapRef.current?.clientHeight || 600) * 0.58)) : 0,
      )
    else w3Ref.current?.setStagePad(inCloseUp ? (document.documentElement.dir === 'rtl' ? -370 : 370) : 0)
  }, [w3Ready, inCloseUp, narrow, sheetMin, wrapH])

  // search: zoom to what is left
  useEffect(() => {
    if (!(view === '3D' ? w3Ready : mapReady) || !q.trim()) return
    const t = setTimeout(() => {
      const pts: [number, number][] = []
      ships.forEach(s => {
        if (s.lat != null && s.lon != null) pts.push([s.lat, s.lon])
      })
      if (pts.length === 1) flyTo(pts[0][0], pts[0][1], 7)
      else if (pts.length > 1) flyBounds(pts, 7)
      if (ships.length === 1) setSel({ type: 'ship', id: ships[0].id })
    }, 500)
    return () => clearTimeout(t)
  }, [q, ships, mapReady, w3Ready, view])

  const focusShip = (s: Ship) => {
    setSel({ type: 'ship', id: s.id })
    if (s.lat != null && s.lon != null) flyTo(s.lat, s.lon, s.status === 'IN_TRANSIT' ? 6 : 9)
  }
  const resetView = () => {
    setSel(null)
    const pts: [number, number][] = []
    ships.forEach(s => {
      if (s.lat != null && s.lon != null) pts.push([s.lat, s.lon])
    })
    flyBounds(pts, 6)
  }

  const anySample = (data?.shipments || []).some(s => s.is_sample)
  const total = data?.shipments.length || 0

  const chip = (active: boolean, color: string) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '4px 10px',
    borderRadius: 999,
    cursor: 'pointer',
    fontFamily: font,
    fontSize: 12,
    letterSpacing: '0.02em',
    border: `1px solid ${active ? color : 'var(--byk-border)'}`,
    background: active ? color + '22' : 'var(--byk-surface)',
    color: active ? color : 'var(--byk-sub)',
    whiteSpace: 'nowrap' as const,
  })
  const seg = (val: string, cur: string, set: (v: string) => void, label: string) => (
    <button
      key={val || 'all'}
      type="button"
      onClick={() => set(val)}
      style={{
        padding: '5px 10px',
        fontFamily: font,
        fontSize: 12,
        cursor: 'pointer',
        border: 'none',
        borderRadius: 5,
        background: cur === val ? '#38BDF8' : 'transparent',
        color: cur === val ? '#06080D' : 'var(--byk-sub)',
        fontWeight: cur === val ? 700 : 400,
      }}
    >
      {label}
    </button>
  )

  const statusChips = STATUS_ORDER.map(k => (
    <button
      key={k}
      type="button"
      onClick={() => setStatus(status === k ? '' : k)}
      style={{ ...chip(status === k, STATUS[k].color), flexShrink: 0 }}
    >
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS[k].color }} />
      {STATUS[k].label}
      <b style={{ color: 'var(--byk-text)', fontWeight: 700 }} translate="no">
        {counts[k] || 0}
      </b>
    </button>
  ))

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        padding: narrow ? '10px 10px 8px' : '18px 22px 16px',
        gap: narrow ? 8 : 12,
        minHeight: 0,
        minWidth: 0,
        fontFamily: font,
      }}
    >
      <style>{`@keyframes bykPulse{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.9);opacity:0}}
        .byk-mm{background:transparent;border:none}
        .byk-mapwrap .leaflet-container{background:#0B1220;font-family:${font}}
        .byk-mapwrap .leaflet-tooltip{font-family:${font};font-size:12px}
        .byk-mm-row:hover{background:rgba(56,189,248,.08)}
        @keyframes bykDash{to{stroke-dashoffset:-36}}
        .byk-flow{animation:bykDash 1.4s linear infinite}
        .byk-mm-scroll{scrollbar-width:none}.byk-mm-scroll::-webkit-scrollbar{display:none}
        @keyframes bykMmIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
        .byk-mm-pop .leaflet-popup-content-wrapper{background:rgba(15,23,42,.94);color:#E2E8F0;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.4)}
        .byk-mm-pop .leaflet-popup-content{margin:7px 8px;font-family:${font};font-size:12px}
        .byk-mm-pop .leaflet-popup-tip{background:rgba(15,23,42,.94)}
        .byk-mm-hl:hover{background:rgba(56,189,248,.18)}`}</style>

      {/* header */}
      <div
        style={{ display: 'flex', alignItems: narrow ? 'center' : 'flex-end', gap: narrow ? 8 : 16, flexWrap: 'wrap' }}
      >
        <div style={{ flex: narrow ? '1 1 200px' : '1 1 320px', minWidth: 0 }}>
          <div style={{ fontSize: 11, letterSpacing: '0.12em', color: '#38BDF8', fontWeight: 600 }}>OPERATIONS</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1
              style={{
                margin: 0,
                fontSize: narrow ? 20 : 24,
                fontWeight: 800,
                color: 'var(--byk-text)',
                letterSpacing: '0.02em',
              }}
            >
              MY MAP
            </h1>
            {director && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  color: '#A855F7',
                  border: '1px solid #A855F7',
                  borderRadius: 4,
                  padding: '2px 7px',
                }}
              >
                DIRECTOR VIEW
              </span>
            )}
            {anySample && (
              <span
                title="Sample data from the simulator. It is replaced by real shipments when you switch to real data."
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  color: '#F59E0B',
                  border: '1px solid #F59E0B',
                  borderRadius: 4,
                  padding: '2px 7px',
                }}
              >
                SAMPLE DATA
              </span>
            )}
            <span
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--byk-sub)' }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: replayOn ? '#FACC15' : err ? '#EF4444' : '#22C55E',
                  boxShadow: err || replayOn ? 'none' : '0 0 0 3px rgba(34,197,94,.2)',
                }}
              />
              {replayOn ? <span style={{ color: '#CA8A04', fontWeight: 700 }}>Replay</span> : err ? 'Offline' : 'Live'}
              {updated && !err && !replayOn ? (
                <span>
                  {' '}
                  ·{' '}
                  <span translate="no">
                    {updated.toLocaleTimeString(lang(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </span>
              ) : null}
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--byk-sub)', marginTop: 2, display: narrow ? 'none' : undefined }}>
            {director ? (
              <>
                <span>All shipments of your companies on one map</span> ·{' '}
                <span translate="no">{liveData?.companies?.length || 0}</span> <span>companies</span>
              </>
            ) : (
              <>Live position of your import and export shipments: vessels, flights, trucks, ports and customs</>
            )}
            {!admin && <span translate="no"> · {companyName}</span>}
          </div>
        </div>
        {admin && liveData?.companies && (
          <select
            value={company}
            onChange={e => {
              setCompany(e.target.value)
              setSel(null)
            }}
            aria-label="Company"
            style={{
              background: 'var(--byk-surface)',
              color: 'var(--byk-text)',
              border: '1px solid var(--byk-border)',
              borderRadius: 6,
              padding: narrow ? '6px 8px' : '7px 10px',
              fontFamily: font,
              fontSize: narrow ? 12 : 13,
              maxWidth: '100%',
            }}
          >
            <option value="">All companies</option>
            {liveData.companies.map(c => (
              <option key={c.id} value={c.id} translate="no">
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* KPI tiles: click one to show only those shipments */}
      <div
        className="byk-mm-scroll"
        style={
          narrow
            ? { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, flexShrink: 0 }
            : { display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0 }
        }
      >
        {(
          [
            ['IN_TRANSIT', 'In transit', '#38BDF8'],
            ['CUSTOMS', 'At customs', '#F59E0B'],
            ['DELAYED', 'Delayed', '#EF4444'],
            ['HOLD', 'Missing documents', '#F43F5E'],
            ['ARRIVING', 'Arriving in 7 days', '#22C55E'],
            ['DELIVERED_WEEK', 'Delivered this week', '#818CF8'],
          ] as [string, string, string][]
        ).map(([k, label, c]) => {
          const on = kpi === k
          return (
            <button
              key={k}
              type="button"
              onClick={() => setKpi(on ? '' : k)}
              aria-pressed={on}
              style={{
                flex: narrow ? undefined : '1 1 0',
                minWidth: 0,
                textAlign: 'start',
                cursor: 'pointer',
                fontFamily: font,
                borderRadius: 9,
                padding: narrow ? '6px 10px' : '8px 12px',
                border: `1px solid ${on ? c : 'var(--byk-border)'}`,
                background: on ? c + '1F' : 'var(--byk-surface)',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <span style={{ position: 'absolute', insetInlineStart: 0, top: 0, bottom: 0, width: 3, background: c }} />
              <div
                translate="no"
                style={{
                  fontSize: narrow ? 18 : 22,
                  fontWeight: 800,
                  color: (kpiCounts[k] || 0) > 0 && (k === 'DELAYED' || k === 'HOLD') ? c : 'var(--byk-text)',
                  lineHeight: 1.1,
                }}
              >
                {kpiCounts[k] || 0}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: on ? c : 'var(--byk-sub)',
                  fontWeight: on ? 700 : 500,
                  whiteSpace: narrow ? 'normal' : 'nowrap',
                  lineHeight: 1.2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {label}
              </div>
            </button>
          )
        })}
      </div>

      {/* director: every company at a glance */}
      {multi && perCompany.length > 1 && !narrow && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: 'var(--byk-sub)',
              marginInlineEnd: 4,
            }}
          >
            COMPANIES
          </span>
          {perCompany.map(r => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setCompany(r.id)
                setSel(null)
              }}
              title="Show only this company"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '4px 10px',
                borderRadius: 999,
                border: '1px solid var(--byk-border)',
                background: 'var(--byk-surface)',
                cursor: 'pointer',
                fontFamily: font,
                fontSize: 12,
                color: 'var(--byk-text)',
              }}
            >
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: compColor[r.id] }} />
              <b translate="no">{r.name}</b>
              <span translate="no" style={{ color: 'var(--byk-sub)' }}>
                {r.n}
              </span>
              {r.transit > 0 && (
                <span style={{ color: '#38BDF8' }}>
                  ✈ <span translate="no">{r.transit}</span>
                </span>
              )}
              {r.customs > 0 && (
                <span style={{ color: '#F59E0B' }}>
                  🛡 <span translate="no">{r.customs}</span>
                </span>
              )}
              {r.delayed > 0 && (
                <span style={{ color: '#EF4444' }}>
                  ⚠ <span translate="no">{r.delayed}</span>
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* search + filters (on a phone: search, then one row that scrolls sideways) */}
      <div
        style={{
          display: 'flex',
          gap: narrow ? 6 : 10,
          flexWrap: narrow ? 'nowrap' : 'wrap',
          alignItems: 'center',
          ...(narrow ? { flexDirection: 'column', alignItems: 'stretch' } : {}),
        }}
      >
        <div
          style={{ position: 'relative', flex: narrow ? '0 0 auto' : '1 1 360px', maxWidth: narrow ? undefined : 560 }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--byk-sub)"
            strokeWidth={2}
            strokeLinecap="round"
            style={{ position: 'absolute', insetInlineStart: 11, top: '50%', transform: 'translateY(-50%)' }}
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            type="search"
            placeholder={
              narrow ? 'Search' : 'Search ACID, reference, vessel, flight, container, B/L, partner, port or goods'
            }
            style={{
              width: '100%',
              background: 'var(--byk-surface)',
              color: 'var(--byk-text)',
              border: '1px solid var(--byk-border)',
              borderRadius: 8,
              padding: '9px 12px',
              paddingInlineStart: 34,
              fontFamily: font,
              fontSize: 13,
              outline: 'none',
            }}
          />
        </div>
        <div
          className="byk-mm-scroll"
          style={narrow ? { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } : { display: 'contents' }}
        >
          <div
            style={{
              display: 'inline-flex',
              flexShrink: 0,
              background: 'var(--byk-surface)',
              border: '1px solid var(--byk-border)',
              borderRadius: 7,
              padding: 2,
            }}
          >
            {seg('', dir, setDir, 'All')}
            {seg('IMPORT', dir, setDir, 'Import')}
            {seg('EXPORT', dir, setDir, 'Export')}
            {seg('LOCAL', dir, setDir, 'Local')}
          </div>
          <div
            style={{
              display: 'inline-flex',
              flexShrink: 0,
              background: 'var(--byk-surface)',
              border: '1px solid var(--byk-border)',
              borderRadius: 7,
              padding: 2,
            }}
          >
            {seg('', mode, setMode, 'All')}
            {seg('SEA', mode, setMode, 'Sea')}
            {seg('AIR', mode, setMode, 'Air')}
            {seg('LAND', mode, setMode, 'Land')}
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen(o => !o)}
            aria-expanded={filtersOpen}
            style={{
              ...chip(filtersOpen || nFilters > 0 || (narrow && !!status), '#0EA5E9'),
              flexShrink: 0,
              padding: '6px 11px',
            }}
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.4}
              strokeLinecap="round"
            >
              <path d="M3 5h18M6 12h12M10 19h4" />
            </svg>
            <span>Filters</span>
            {nFilters > 0 && <b translate="no">{nFilters}</b>}
          </button>
          {(nFilters > 0 || kpi || status || dir || mode || cxLayer) && (
            <button type="button" onClick={clearFilters} style={{ ...chip(false, '#94A3B8'), flexShrink: 0 }}>
              Clear all
            </button>
          )}
        </div>
      </div>
      {filtersOpen && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: narrow ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
            gap: 8,
            padding: 10,
            borderRadius: 9,
            border: '1px solid var(--byk-border)',
            background: 'var(--byk-surface)',
          }}
        >
          {narrow && (
            <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: 6 }}>{statusChips}</div>
          )}
          {(
            [
              ['Module', fModule, setFModule, opts.mods.map(m => [m, m])],
              ['Partner', fPartner, setFPartner, opts.parts.map(m => [m, m])],
              ['Carrier / LSP', fLsp, setFLsp, opts.lsps.map(m => [m, m])],
              ['Port or customs', fPort, setFPort, opts.ports],
            ] as [string, string, (v: string) => void, [string, string][]][]
          ).map(([label, v, set, list]) => (
            <label key={label} style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
              <span style={{ fontSize: 11, color: 'var(--byk-sub)', fontWeight: 600 }}>{label}</span>
              <select
                value={v}
                onChange={e => set(e.target.value)}
                style={{
                  background: 'var(--byk-bg)',
                  color: 'var(--byk-text)',
                  border: `1px solid ${v ? '#0EA5E9' : 'var(--byk-border)'}`,
                  borderRadius: 6,
                  padding: '6px 8px',
                  fontFamily: font,
                  fontSize: 12,
                  minWidth: 0,
                }}
              >
                <option value="">All</option>
                {list.map(([k, l]) => (
                  <option key={k} value={k} translate="no">
                    {l}
                    {l !== k ? ` (${k})` : ''}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      {!narrow && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{statusChips}</div>}

      {err && <div style={{ color: '#EF4444', fontSize: 13 }}>{err}</div>}

      {/* map + panels */}
      <div
        ref={wrapRef}
        className="byk-mapwrap"
        style={
          full === 'css'
            ? {
                position: 'fixed',
                inset: 0,
                zIndex: 9999,
                display: 'flex',
                overflow: 'hidden',
                background: 'var(--byk-bg)',
              }
            : {
                position: 'relative',
                flexShrink: 0,
                height: full === 'api' ? '100%' : wrapH || 'calc(100vh - 250px)',
                borderRadius: full ? 0 : 10,
                overflow: 'hidden',
                border: full ? 'none' : '1px solid var(--byk-border)',
                display: 'flex',
                background: 'var(--byk-bg)',
              }
        }
      >
        {/* list */}
        {listOpen && !inCloseUp && (
          <div
            style={
              narrow
                ? {
                    position: 'absolute',
                    inset: 0,
                    zIndex: 1003,
                    background: 'var(--byk-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: 0,
                  }
                : {
                    width: 300,
                    flexShrink: 0,
                    background: 'var(--byk-surface)',
                    borderInlineEnd: '1px solid var(--byk-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: 0,
                  }
            }
          >
            <div
              style={{
                padding: '10px 12px',
                borderBottom: '1px solid var(--byk-border)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--byk-text)' }}>
                SHIPMENTS
              </span>
              <span style={{ fontSize: 12, color: 'var(--byk-sub)' }}>
                <span translate="no">{ships.length}</span> / <span translate="no">{total}</span>
              </span>
              <span style={{ flex: 1 }} />
              <button
                type="button"
                onClick={resetView}
                title="Show all"
                style={{
                  background: 'transparent',
                  border: '1px solid var(--byk-border)',
                  color: 'var(--byk-sub)',
                  borderRadius: 5,
                  fontSize: 11,
                  padding: '2px 7px',
                  cursor: 'pointer',
                  fontFamily: font,
                }}
              >
                Show all
              </button>
              {narrow ? (
                <button
                  type="button"
                  onClick={() => setListOpen(false)}
                  style={{
                    background: '#0EA5E9',
                    border: 'none',
                    color: '#fff',
                    borderRadius: 6,
                    cursor: 'pointer',
                    fontFamily: font,
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '5px 10px',
                  }}
                >
                  Map
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setListOpen(false)}
                  aria-label="Hide list"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--byk-sub)',
                    cursor: 'pointer',
                    fontSize: 16,
                  }}
                >
                  ‹
                </button>
              )}
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {!data && <div style={{ padding: 16, fontSize: 13, color: 'var(--byk-sub)' }}>Loading…</div>}
              {data && !ships.length && (
                <div style={{ padding: 16, fontSize: 13, color: 'var(--byk-sub)' }}>No shipments match.</div>
              )}
              {ships.map(s => {
                const st = STATUS[s.status] || { label: s.status, color: '#94A3B8' }
                const active = sel?.type === 'ship' ? sel.id === s.id : selShips.some(x => x.id === s.id)
                return (
                  <div
                    key={s.id}
                    className="byk-mm-row"
                    onClick={() => {
                      focusShip(s)
                      if (narrow) setListOpen(false)
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter') focusShip(s)
                    }}
                    style={{
                      padding: '9px 12px',
                      borderBottom: '1px solid var(--byk-border)',
                      cursor: 'pointer',
                      background: active ? 'rgba(56,189,248,.12)' : undefined,
                      borderInlineStart: `3px solid ${active ? st.color : 'transparent'}`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span translate="no" style={{ fontSize: 13, fontWeight: 700, color: 'var(--byk-text)' }}>
                        {s.reference}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          color: 'var(--byk-sub)',
                          border: '1px solid var(--byk-border)',
                          borderRadius: 3,
                          padding: '0 4px',
                        }}
                      >
                        {DIR_LABEL[s.direction]}
                      </span>
                      <span style={{ flex: 1 }} />
                      <span style={{ fontSize: 11, color: st.color, fontWeight: 600 }}>{st.label}</span>
                    </div>
                    {s.acid && (
                      <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)', marginTop: 2 }}>
                        <span>ACID</span> <span translate="no">{s.acid}</span>
                      </div>
                    )}
                    <div
                      translate="no"
                      style={{
                        fontSize: 12,
                        color: 'var(--byk-sub)',
                        marginTop: 2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {s.carrier_name || '—'} · {s.origin_code} → {s.dest_code}
                      {admin && s.company ? ` · ${s.company}` : ''}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        {!listOpen && !inCloseUp && (
          <button
            type="button"
            onClick={() => setListOpen(true)}
            style={{
              position: 'absolute',
              zIndex: 1000,
              top: narrow && full ? 54 : 10,
              insetInlineStart: narrow && view === '3D' ? 10 : 56,
              background: 'var(--byk-surface)',
              color: 'var(--byk-text)',
              border: '1px solid var(--byk-border)',
              borderRadius: 6,
              padding: '6px 10px',
              fontFamily: font,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            SHIPMENTS <span translate="no">{ships.length}</span>
          </button>
        )}

        {view === '2D' ? (
          <div ref={mapEl} dir="ltr" style={{ flex: 1, minWidth: 0, height: '100%' }} />
        ) : (
          <div
            ref={w3El}
            dir="ltr"
            style={{ position: 'relative', flex: 1, minWidth: 0, height: '100%', background: '#9BDCF5' }}
          >
            {!w3Ready && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#0F3B57',
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                Loading the 3D world…
              </div>
            )}
            {sat && (
              <div
                ref={satEl}
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 5,
                  background: '#020617',
                  display: inCloseUp ? 'none' : 'block',
                }}
              />
            )}
            {sat && satBusy && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#E2E8F0',
                  fontSize: 14,
                  fontWeight: 600,
                  pointerEvents: 'none',
                }}
              >
                Loading satellite pictures…
              </div>
            )}
          </div>
        )}

        {/* view switch and 3D controls */}
        <div
          style={{
            position: 'absolute',
            zIndex: 1000,
            top: 10,
            insetInlineEnd: narrow ? 10 : sel || inCloseUp ? 372 : 12,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: 6,
          }}
        >
          {multi && !inCloseUp && (!narrow || mapOpt) && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                background: 'rgba(255,255,255,.92)',
                borderRadius: 8,
                padding: 3,
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
              }}
            >
              <span
                style={{ fontSize: 10, fontWeight: 700, color: '#64748B', padding: '0 6px', letterSpacing: '0.06em' }}
              >
                COLOUR BY
              </span>
              {(['status', 'company'] as const).map(v => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setColorBy(v)}
                  style={{
                    border: 'none',
                    borderRadius: 6,
                    padding: '4px 9px',
                    cursor: 'pointer',
                    fontFamily: font,
                    fontSize: 11,
                    fontWeight: 700,
                    background: colorBy === v ? '#0EA5E9' : 'transparent',
                    color: colorBy === v ? '#fff' : '#334155',
                  }}
                >
                  {v === 'status' ? 'Status' : 'Company'}
                </button>
              ))}
            </div>
          )}
          {view === '3D' && w3Ready && !inCloseUp && countries.length > 0 && (!narrow || mapOpt) && (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'rgba(255,255,255,.92)',
                borderRadius: 8,
                padding: '3px 4px 3px 8px',
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                fontSize: 11,
                fontWeight: 700,
                color: '#64748B',
              }}
            >
              <span>Country</span>
              <select
                translate="no"
                value={home?.cc || pickCc}
                onChange={e => {
                  setSel(null)
                  setPickCc(e.target.value === home?.home ? '' : e.target.value)
                }}
                aria-label="Country"
                style={{
                  border: '1px solid #CBD5E1',
                  borderRadius: 6,
                  padding: '3px 6px',
                  fontFamily: font,
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#0F172A',
                  background: '#fff',
                  maxWidth: narrow ? 150 : 210,
                  cursor: 'pointer',
                }}
              >
                {!home && <option value="">—</option>}
                {countries.map(c => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                    {home?.home === c.code ? ' ⌂' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {view === '3D' &&
            w3Ready &&
            !inCloseUp &&
            home &&
            home.ports.length > 0 &&
            (!narrow || mapOpt) &&
            (() => {
              const PK = (
                [
                  ['S', '#1D4ED8', 'Sea port'],
                  ['A', '#16A34A', 'Airport'],
                  ['D', '#FFFFFF', 'Dry port'],
                  ['W', '#0891B2', 'Inland waterway'],
                  ['B', '#B91C1C', 'Border crossing'],
                  ['M', '#7C3AED', 'Multimodal terminal'],
                ] as const
              ).filter(([k]) => home.ports.some(p => p.kind === k))
              const all = PK.map(([k]) => k as string)
              const on = portKinds ? all.filter(k => portKinds.includes(k)) : all
              const put = (next: string[] | null) => {
                const v = next && next.length === all.length ? null : next
                setPortKinds(v)
                w3Ref.current?.setPortKinds(v)
              }
              const row = {
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                padding: '4px 6px',
                borderRadius: 5,
                cursor: 'pointer',
                whiteSpace: 'nowrap' as const,
                color: '#0F172A',
                fontWeight: 600,
                fontSize: 12,
              }
              return (
                <details
                  style={{
                    position: 'relative',
                    background: 'rgba(255,255,255,.92)',
                    borderRadius: 8,
                    boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#64748B',
                  }}
                >
                  <summary
                    style={{
                      listStyle: 'none',
                      cursor: 'pointer',
                      padding: '6px 10px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      userSelect: 'none',
                    }}
                  >
                    <span>Port types</span>
                    <span translate="no" style={{ color: portKinds ? '#0EA5E9' : '#0F172A' }}>
                      {on.length}/{all.length} ▾
                    </span>
                  </summary>
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      ...(narrow ? { insetInlineEnd: 0 } : { insetInlineStart: 0 }),
                      marginTop: 4,
                      zIndex: 1000,
                      background: '#fff',
                      borderRadius: 8,
                      boxShadow: '0 4px 14px rgba(0,0,0,.25)',
                      padding: 6,
                      minWidth: 190,
                    }}
                  >
                    <label style={row}>
                      <input type="checkbox" checked={!portKinds} onChange={() => put(portKinds ? null : [])} />
                      <span>All</span>
                    </label>
                    <div style={{ height: 1, background: '#E2E8F0', margin: '3px 0' }} />
                    {PK.map(([k, col, t]) => (
                      <label key={k} style={row}>
                        <input
                          type="checkbox"
                          checked={on.includes(k)}
                          onChange={() => put(on.includes(k) ? on.filter(x => x !== k) : on.concat(k))}
                        />
                        <span
                          style={{
                            width: 11,
                            height: 11,
                            borderRadius: '50%',
                            background: col,
                            border: '1.5px solid #fff',
                            boxShadow: '0 0 0 1px ' + (col === '#FFFFFF' ? '#64748B' : col),
                            flex: '0 0 auto',
                          }}
                        />
                        <span>{t}</span>
                      </label>
                    ))}
                  </div>
                </details>
              )
            })()}
          <div style={{ display: 'inline-flex', gap: narrow ? 4 : 6, order: narrow ? -1 : undefined }}>
            {narrow && !inCloseUp && (multi || (view === '3D' && w3Ready)) && (
              <button
                type="button"
                onClick={() => setMapOpt(o => !o)}
                aria-pressed={mapOpt}
                aria-label="Settings"
                title="Settings"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 8px',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                  background: mapOpt ? '#0EA5E9' : 'rgba(255,255,255,.92)',
                  color: mapOpt ? '#fff' : '#334155',
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
                  <circle cx="16" cy="6" r="2" />
                  <circle cx="10" cy="12" r="2" />
                  <circle cx="18" cy="18" r="2" />
                </svg>
              </button>
            )}
            {!inCloseUp && (
              <button
                type="button"
                onClick={toggleFlows}
                aria-pressed={flows}
                title={flows ? 'Hide routes' : 'Show routes'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 10px',
                  cursor: 'pointer',
                  fontFamily: font,
                  fontSize: 12,
                  fontWeight: 700,
                  background: flows ? '#0EA5E9' : 'rgba(255,255,255,.92)',
                  color: flows ? '#fff' : '#334155',
                  boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 18c4 0 4-12 8-12s4 12 8 12" />
                  <path d="M17 15l3 3-3 3" />
                </svg>
                {narrow ? null : 'Routes'}
              </button>
            )}
            {!inCloseUp && (
              <button
                type="button"
                onClick={toggleReplay}
                aria-pressed={replayOn}
                title="Timeline replay"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 10px',
                  cursor: 'pointer',
                  fontFamily: font,
                  fontSize: 12,
                  fontWeight: 700,
                  boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                  background: replayOn ? '#FACC15' : 'rgba(255,255,255,.92)',
                  color: replayOn ? '#422006' : '#334155',
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5M12 7v5l3 2" />
                </svg>
                {narrow ? null : 'Replay'}
              </button>
            )}
            {!inCloseUp && (
              <button
                type="button"
                onClick={() => setCxLayer(v => !v)}
                aria-pressed={cxLayer}
                title="Customs and documents"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 10px',
                  cursor: 'pointer',
                  fontFamily: font,
                  fontSize: 12,
                  fontWeight: 700,
                  boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                  background: cxLayer ? '#F59E0B' : 'rgba(255,255,255,.92)',
                  color: cxLayer ? '#422006' : '#334155',
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
                  <path d="M14 3v6h6M8 13h8M8 17h5" />
                </svg>
                {narrow ? null : 'Customs'}
                {cxMissing > 0 && (
                  <span
                    translate="no"
                    style={{
                      minWidth: 16,
                      height: 16,
                      borderRadius: 8,
                      background: '#EF4444',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 800,
                      lineHeight: '16px',
                      padding: '0 4px',
                    }}
                  >
                    {cxMissing}
                  </span>
                )}
              </button>
            )}
            {view === '3D' && w3Ready && !inCloseUp && (
              <button
                type="button"
                onClick={toggleSat}
                aria-pressed={sat}
                title={sat ? 'Back to the drawn map' : 'Satellite view'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 10px',
                  cursor: 'pointer',
                  fontFamily: font,
                  fontSize: 12,
                  fontWeight: 700,
                  background: sat ? '#0EA5E9' : 'rgba(255,255,255,.92)',
                  color: sat ? '#fff' : '#334155',
                  boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" />
                </svg>
                {narrow ? null : 'Satellite'}
              </button>
            )}
            <button
              type="button"
              onClick={toggleFull}
              aria-label={full ? 'Exit full screen' : 'Full screen'}
              title={full ? 'Exit full screen' : 'Full screen'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: 'none',
                borderRadius: 8,
                width: 32,
                height: 30,
                cursor: 'pointer',
                background: 'rgba(255,255,255,.92)',
                color: '#334155',
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
              </svg>
            </button>
          </div>
          {view === '3D' && w3Ready && !inCloseUp && (
            <div
              style={{
                display: 'inline-flex',
                flexDirection: 'column',
                background: 'rgba(255,255,255,.92)',
                borderRadius: 8,
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                aria-label="Zoom in"
                title="Zoom in"
                onClick={() => w3Ref.current?.zoomBy(0.6)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  width: 32,
                  height: 30,
                  fontSize: 18,
                  cursor: 'pointer',
                  color: '#334155',
                }}
              >
                +
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                title="Zoom out"
                onClick={() => w3Ref.current?.zoomBy(1.6)}
                style={{
                  border: 'none',
                  borderTop: '1px solid #E2E8F0',
                  background: 'transparent',
                  width: 32,
                  height: 30,
                  fontSize: 18,
                  cursor: 'pointer',
                  color: '#334155',
                }}
              >
                −
              </button>
            </div>
          )}
          {view === '3D' && w3Ready && !inCloseUp && (
            <div
              style={{
                display: 'inline-flex',
                flexDirection: 'column',
                background: 'rgba(255,255,255,.92)',
                borderRadius: 8,
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                overflow: 'hidden',
              }}
            >
              {/* compass: turns with the map, click for north up */}
              <button
                type="button"
                aria-label="North up, reset the view"
                title="North up, reset the view"
                onClick={() => w3Ref.current?.resetView()}
                style={{ ...vbtn, borderTop: 'none' }}
              >
                <span
                  ref={el => {
                    w3Ref.current?.setCompass(el)
                  }}
                  style={{
                    display: 'inline-flex',
                    width: 20,
                    height: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24">
                    <path d="M12 2l4 10h-8z" fill="#DC2626" />
                    <path d="M12 22l-4-10h8z" fill="#94A3B8" />
                    <circle cx="12" cy="12" r="1.6" fill="#fff" />
                  </svg>
                </span>
              </button>
              <button
                type="button"
                aria-label="Tilt the view"
                title="Tilt the view"
                onClick={() => w3Ref.current?.tiltBy(-12)}
                style={vbtn}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 18l6-9h6l6 9z" />
                  <path d="M12 3v4M10 5l2 2 2-2" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="View from above"
                title="View from above"
                onClick={() => w3Ref.current?.tiltBy(12)}
                style={vbtn}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="5" y="12" width="14" height="9" rx="1" />
                  <path d="M12 2v7M9 6l3 3 3-3" />
                </svg>
              </button>
              {home && (
                <button
                  type="button"
                  aria-label="Back to my country"
                  title="Back to my country"
                  onClick={() => {
                    setSel(null)
                    if (pickCc && pickCc !== home.home) setPickCc('')
                    else w3Ref.current?.fitHome()
                  }}
                  style={vbtn}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 10.5 12 3l9 7.5" />
                    <path d="M5 9.5V21h14V9.5" />
                    <path d="M10 21v-6h4v6" />
                  </svg>
                </button>
              )}
              {!narrow && (
                <button
                  type="button"
                  aria-label="Turn left"
                  title="Turn left"
                  onClick={() => w3Ref.current?.turnBy(-30)}
                  style={vbtn}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                </button>
              )}
              {!narrow && (
                <button
                  type="button"
                  aria-label="Turn right"
                  title="Turn right"
                  onClick={() => w3Ref.current?.turnBy(30)}
                  style={vbtn}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                    <path d="M21 3v5h-5" />
                  </svg>
                </button>
              )}
            </div>
          )}
        </div>
        {view === '3D' &&
          w3Ready &&
          portInfo &&
          !inCloseUp &&
          (() => {
            const { p, d } = portInfo
            const KN: Record<string, [string, string]> = {
              S: ['Sea port', '#1D4ED8'],
              A: ['Airport', '#16A34A'],
              D: ['Dry port', '#64748B'],
              W: ['Inland waterway', '#0891B2'],
              M: ['Multimodal terminal', '#7C3AED'],
              B: ['Border crossing', '#B91C1C'],
            }
            const TY: Record<string, string> = {
              Seaport: 'Sea port',
              'ICD / multimodal': 'Multimodal terminal',
              Airport: 'Airport',
              'River / lake port': 'Inland waterway',
              'Express hub': 'Express hub',
              'Road border': 'Road border',
              'Road border (local code)': 'Road border',
              'Seaplane base': 'Seaplane base',
              'Border crossing': 'Border crossing',
              Heliport: 'Heliport',
              'Road & rail border': 'Road & rail border',
              'Road & rail border (local code)': 'Road & rail border',
              'Dry port / ICD': 'Dry port',
              'Rail border': 'Rail border',
            }
            const SZ: Record<string, string> = {
              Large: 'Large',
              Medium: 'Medium',
              Small: 'Small',
              'Very Small': 'Very small',
              large_airport: 'Large',
              medium_airport: 'Medium',
              small_airport: 'Small',
            }
            const SV: Record<string, string> = {
              fcl: 'Full containers (FCL)',
              lcl: 'Groupage (LCL)',
              afr: 'Air freight',
              ftl: 'Full truck loads (FTL)',
              rfc: 'Reefer containers',
            }
            const [kn, kc] = KN[p.kind] || KN.M
            const la = d && d.lat != null ? d.lat : p.lat,
              lo = d && d.lon != null ? d.lon : p.lon
            const cc = (d && d.cc) || ''
            let cn = d && d.country ? String(d.country) : ''
            try {
              if (cc) cn = new Intl.DisplayNames([lang()], { type: 'region' }).of(cc) || cn
            } catch {
              /* keep the stored name */
            }
            const types =
              d && d.types
                ? Array.from(
                    new Set(
                      String(d.types)
                        .split('; ')
                        .map(t => TY[t])
                        .filter(Boolean),
                    ),
                  )
                : []
            const svc = d && Array.isArray(d.svc) ? (d.svc as string[]).map(k => SV[k]).filter(Boolean) : []
            const row = (k: string, v: string, noTr?: boolean) => (
              <div key={k} style={{ display: 'flex', gap: 10, padding: '4px 0', borderTop: '1px solid #F1F5F9' }}>
                <span style={{ flex: '0 0 92px', color: '#64748B', fontSize: 11.5 }}>{k}</span>
                <span
                  translate={noTr ? 'no' : undefined}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    color: '#0F172A',
                    fontSize: 12.5,
                    fontWeight: 600,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {v}
                </span>
              </div>
            )
            const close = () => {
              setPortInfo(null)
              w3Ref.current?.markPort(null)
            }
            return (
              <div
                style={{
                  position: 'absolute',
                  zIndex: 1001,
                  ...(narrow ? { left: 10, right: 10, bottom: 10 } : { top: 56, insetInlineEnd: 12, width: 300 }),
                  background: '#fff',
                  borderRadius: 10,
                  boxShadow: '0 6px 24px rgba(15,23,42,.25)',
                  fontFamily: font,
                  padding: '10px 12px 12px',
                  maxHeight: narrow ? '55%' : 'calc(100% - 80px)',
                  overflowY: 'auto',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span
                    style={{
                      marginTop: 3,
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      background: kc,
                      border: '2px solid #fff',
                      boxShadow: '0 0 0 1px ' + kc,
                      flex: '0 0 auto',
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        letterSpacing: '.06em',
                        textTransform: 'uppercase',
                        color: kc,
                      }}
                    >
                      {kn}
                    </div>
                    <div translate="no" style={{ fontSize: 15, fontWeight: 700, color: '#0F172A', lineHeight: 1.25 }}>
                      {(d && d.name) || p.name}
                    </div>
                    {p.nb && (
                      <div translate="no" style={{ fontSize: 12, fontWeight: 700, color: '#B91C1C', marginTop: 2 }}>
                        {p.code + ' ⇄ ' + (p.nb.code || p.nb.cc)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Close"
                    title="Close"
                    onClick={close}
                    style={{
                      border: 'none',
                      background: '#F1F5F9',
                      borderRadius: 6,
                      width: 26,
                      height: 26,
                      cursor: 'pointer',
                      color: '#475569',
                      fontSize: 16,
                      lineHeight: '26px',
                      padding: 0,
                    }}
                  >
                    ×
                  </button>
                </div>
                <div style={{ marginTop: 8 }}>
                  {d && d.unl && row('UN/LOCODE', d.unl, true)}
                  {!d && p.kind !== 'A' && row('UN/LOCODE', p.code, true)}
                  {(d ? d.iata : p.kind === 'A' ? p.code : null) && row('IATA code', d ? d.iata : p.code, true)}
                  {d && d.icao && row('ICAO code', d.icao, true)}
                  {cn && row('Country', cn + (cc ? ' (' + cc + ')' : ''), true)}
                  {d && d.city && row('City', d.city, true)}
                  {types.length > 0 && row('Functions', types.join(' · '))}
                  {d && d.size && SZ[d.size] && row('Size', SZ[d.size])}
                  {svc.length > 0 && row('Handles', svc.join(' · '))}
                  {la != null &&
                    lo != null &&
                    row(
                      'Coordinates',
                      `${Math.abs(la).toFixed(4)}° ${la >= 0 ? 'N' : 'S'}, ${Math.abs(lo).toFixed(4)}° ${lo >= 0 ? 'E' : 'W'}`,
                      true,
                    )}
                  {!d && <div style={{ padding: '6px 0', color: '#64748B', fontSize: 12 }}>Loading…</div>}
                  {p.nb &&
                    (() => {
                      const q = p.nb,
                        e = portInfo.d2 || null
                      const qcc = (e && e.cc) || q.cc
                      let qcn = e && e.country ? String(e.country) : ''
                      try {
                        if (qcc) qcn = new Intl.DisplayNames([lang()], { type: 'region' }).of(qcc) || qcn
                      } catch {
                        /* keep the stored name */
                      }
                      const qt =
                        e && e.types
                          ? Array.from(
                              new Set(
                                String(e.types)
                                  .split('; ')
                                  .map(t => TY[t])
                                  .filter(Boolean),
                              ),
                            )
                          : []
                      const qla = e && e.lat != null ? Number(e.lat) : null,
                        qlo = e && e.lon != null ? Number(e.lon) : null
                      return (
                        <div style={{ marginTop: 10, paddingTop: 8, borderTop: '2px solid #FCA5A5' }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 4 }}>
                            <span
                              style={{
                                marginTop: 3,
                                width: 12,
                                height: 12,
                                borderRadius: '50%',
                                background: '#7F1D1D',
                                border: '2px solid #fff',
                                boxShadow: '0 0 0 1px #7F1D1D',
                                flex: '0 0 auto',
                              }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  letterSpacing: '.06em',
                                  textTransform: 'uppercase',
                                  color: '#7F1D1D',
                                }}
                              >
                                {kn}
                              </div>
                              <div
                                translate="no"
                                style={{ fontSize: 14, fontWeight: 700, color: '#0F172A', lineHeight: 1.25 }}
                              >
                                {(e && e.name) || (q.code ? q.name : qcn) || q.name || q.cc}
                              </div>
                            </div>
                          </div>
                          {q.code && row('UN/LOCODE', (e && e.unl) || q.code, true)}
                          {qcn && row('Country', qcn + ' (' + qcc + ')', true)}
                          {e && e.city && row('City', e.city, true)}
                          {qt.length > 0 && row('Functions', qt.join(' · '))}
                          {qla != null &&
                            qlo != null &&
                            row(
                              'Coordinates',
                              Math.abs(qla).toFixed(4) +
                                '° ' +
                                (qla >= 0 ? 'N' : 'S') +
                                ', ' +
                                Math.abs(qlo).toFixed(4) +
                                '° ' +
                                (qlo >= 0 ? 'E' : 'W'),
                              true,
                            )}
                          {q.code && !e && (
                            <div style={{ padding: '6px 0', color: '#64748B', fontSize: 12 }}>Loading…</div>
                          )}
                        </div>
                      )
                    })()}
                </div>
                {la != null && lo != null && (
                  <button
                    type="button"
                    onClick={() => {
                      setPortCu({
                        code: p.code,
                        unl: (d && d.unl) || p.code,
                        kind:
                          p.kind === 'S' || p.kind === 'W'
                            ? 'PORT'
                            : p.kind === 'A'
                              ? 'AIRPORT'
                              : p.kind === 'B'
                                ? 'CUSTOMS'
                                : 'WAREHOUSE',
                        name: (d && d.name) || p.name,
                        twin: p.nb
                          ? [
                              'TWIN',
                              (d && d.cc) || '',
                              p.nb.cc,
                              (portInfo.d2 && portInfo.d2.name) || p.nb.name || p.nb.cc,
                              p.nb.code || '',
                            ].join('|')
                          : undefined,
                      })
                      setCargoSel(null)
                      setCloseUp({ type: 'place', key: 'pin:' + p.code })
                    }}
                    style={{
                      marginTop: 10,
                      width: '100%',
                      border: 'none',
                      borderRadius: 8,
                      padding: '8px 10px',
                      cursor: 'pointer',
                      fontFamily: font,
                      fontSize: 12,
                      fontWeight: 700,
                      background: '#0EA5E9',
                      color: '#fff',
                    }}
                  >
                    Zoom in here
                  </button>
                )}
              </div>
            )
          })()}

        {view === '3D' && w3Ready && home && !inCloseUp && !sel && !replayOn && !narrow && (
          <div
            style={{
              position: 'absolute',
              zIndex: 999,
              bottom: 24,
              insetInlineStart: narrow ? 10 : listOpen ? 312 : 56,
              display: 'flex',
              flexWrap: 'wrap',
              gap: '4px 10px',
              maxWidth: narrow ? 'calc(100% - 20px)' : 420,
              background: 'rgba(255,255,255,.9)',
              color: '#334155',
              borderRadius: 8,
              padding: '6px 10px',
              fontSize: 11,
              fontWeight: 600,
              boxShadow: '0 2px 8px rgba(0,0,0,.15)',
              pointerEvents: 'none',
            }}
          >
            {(
              [
                ['S', '#1D4ED8', 'Sea port'],
                ['A', '#16A34A', 'Airport'],
                ['D', '#FFFFFF', 'Dry port'],
                ['W', '#0891B2', 'Inland waterway'],
                ['B', '#B91C1C', 'Border crossing'],
                ['M', '#7C3AED', 'Multimodal terminal'],
              ] as const
            )
              .filter(([k]) => home.ports.some(p => p.kind === k))
              .map(([k, c, t]) => (
                <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: c,
                      border: '1.5px solid #fff',
                      boxShadow: '0 0 0 1px ' + (c === '#FFFFFF' ? '#64748B' : c),
                    }}
                  />
                  {t}
                </span>
              ))}
          </div>
        )}
        {view === '3D' && w3Ready && !narrow && (!sel || inCloseUp || selCarrier || selPlace) && (
          <div
            style={{
              position: 'absolute',
              zIndex: 999,
              ...(sel && !inCloseUp
                ? { top: 10, insetInlineStart: listOpen ? 312 : 56 }
                : { bottom: 24, insetInlineEnd: inCloseUp ? 382 : 12 }),
              background: 'rgba(255,255,255,.88)',
              color: '#334155',
              borderRadius: 6,
              padding: '4px 9px',
              fontSize: 11,
              pointerEvents: 'none',
              maxWidth: 380,
            }}
          >
            {inCloseUp
              ? 'Drag to turn, scroll to zoom, click a cargo unit to see its details'
              : sel
                ? 'Double-click it or keep zooming in for a close-up'
                : home
                  ? 'Drag to move, right-drag to tilt and turn, scroll to zoom, double-click a pin for its details'
                  : 'Drag to move, right-drag to tilt and turn, scroll to zoom'}
          </div>
        )}
        {inCloseUp && cuSpec && (
          <div
            style={{
              position: 'absolute',
              zIndex: 1000,
              top: 10,
              insetInlineStart: narrow ? 10 : 12,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              maxWidth: narrow ? 'calc(100% - 64px)' : 'calc(100% - 420px)',
            }}
          >
            <button
              type="button"
              onClick={exitCloseUp}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                border: 'none',
                borderRadius: 8,
                padding: '7px 12px',
                cursor: 'pointer',
                fontFamily: font,
                fontSize: 12,
                fontWeight: 700,
                background: '#0EA5E9',
                color: '#fff',
                boxShadow: '0 2px 8px rgba(0,0,0,.25)',
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ transform: 'scaleX(var(--byk-flip, 1))' }}
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
              Back to map
            </button>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: 'rgba(255,255,255,.92)',
                borderRadius: 8,
                padding: '6px 11px',
                boxShadow: '0 2px 8px rgba(0,0,0,.2)',
                color: '#0F172A',
                fontSize: 13,
              }}
            >
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: '#0EA5E9' }}>CLOSE-UP</span>
              <b
                translate="no"
                style={{
                  maxWidth: narrow ? 'calc(100vw - 190px)' : undefined,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {cuSpec.name}
              </b>
            </span>
          </div>
        )}
        {full && (
          <div
            style={
              narrow
                ? { position: 'absolute', zIndex: 1000, top: 10, insetInlineStart: 10, width: 'calc(100% - 170px)' }
                : {
                    position: 'absolute',
                    zIndex: 1000,
                    top: 10,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: 'min(420px, calc(100% - 360px))',
                    minWidth: 200,
                  }
            }
          >
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              type="search"
              aria-label="Search"
              placeholder="Search ACID, reference, vessel, flight, container, B/L, partner, port or goods"
              style={{
                width: '100%',
                background: 'rgba(255,255,255,.95)',
                color: '#0F172A',
                border: 'none',
                borderRadius: 8,
                padding: '8px 12px',
                fontFamily: font,
                fontSize: 13,
                outline: 'none',
                boxShadow: '0 2px 8px rgba(0,0,0,.25)',
              }}
            />
          </div>
        )}
        {note && (
          <div
            style={{
              position: 'absolute',
              zIndex: 1000,
              top: 46,
              insetInlineStart: narrow ? 10 : listOpen ? 312 : 12,
              background: '#FEF3C7',
              color: '#92400E',
              borderRadius: 6,
              padding: '5px 10px',
              fontSize: 12,
            }}
          >
            {note}
          </div>
        )}

        {/* legend */}
        {narrow && !inCloseUp && !sel && (
          <button
            type="button"
            onClick={() => setLegendOpen(o => !o)}
            aria-pressed={legendOpen}
            style={{
              position: 'absolute',
              zIndex: 1000,
              bottom: 10,
              insetInlineStart: 10,
              border: 'none',
              borderRadius: 8,
              padding: '6px 10px',
              cursor: 'pointer',
              fontFamily: font,
              fontSize: 12,
              fontWeight: 700,
              background: legendOpen ? '#0EA5E9' : 'rgba(255,255,255,.92)',
              color: legendOpen ? '#fff' : '#334155',
              boxShadow: '0 2px 8px rgba(0,0,0,.2)',
            }}
          >
            Legend
          </button>
        )}
        {!inCloseUp && (!narrow || (legendOpen && !sel)) && !(narrow && replayOn) && (
          <div
            style={{
              position: 'absolute',
              zIndex: 999,
              bottom: narrow ? 46 : replayOn ? 112 : 24,
              insetInlineStart: narrow ? 10 : listOpen ? 312 : 12,
              background: 'rgba(6,8,13,.78)',
              color: '#CBD5E1',
              borderRadius: 8,
              padding: '7px 10px',
              fontSize: 11,
              display: 'flex',
              gap: 10,
              rowGap: 5,
              flexWrap: 'wrap',
              maxWidth: narrow ? 'calc(100% - 20px)' : 460,
              maxHeight: narrow ? '55%' : undefined,
              overflowY: narrow ? 'auto' : undefined,
              pointerEvents: narrow ? 'auto' : 'none',
            }}
          >
            {flows &&
              [
                ['IMPORT', FLOW_COLOR.IMPORT, 'Import (inbound)'],
                ['EXPORT', FLOW_COLOR.EXPORT, 'Export (outbound)'],
                ['LOCAL', FLOW_COLOR.LOCAL, 'Local'],
                ['MIXED', FLOW_COLOR.MIXED, 'Import + export'],
              ].map(([k, c, l]) => (
                <span key={'f' + k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 16, height: 3, borderRadius: 2, background: c }} />
                  <span style={{ color: c, fontSize: 10, marginInlineStart: -2 }}>▶</span>
                  {l}
                </span>
              ))}
            {flows && <span style={{ flexBasis: '100%', height: 0 }} />}
            {!byCompany &&
              CAT_ORDER.map(k => (
                <span key={'c' + k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', border: `2px solid ${CAT[k].color}` }} />
                  {CAT[k].label}
                </span>
              ))}
            {byCompany &&
              (liveData?.companies || []).map(c => (
                <span key={'k' + c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span
                    style={{ width: 10, height: 10, borderRadius: '50%', border: `2px solid ${compColor[c.id]}` }}
                  />
                  <span translate="no">{c.name}</span>
                </span>
              ))}
            {replayOn && (
              <>
                <span style={{ flexBasis: '100%', height: 0 }} />
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 16, height: 3, borderRadius: 2, background: '#FACC15' }} />
                  Actual track
                </span>
              </>
            )}
            {narrow && view === '3D' && home && (
              <>
                <span style={{ flexBasis: '100%', height: 0 }} />
                {(
                  [
                    ['S', '#1D4ED8', 'Sea port'],
                    ['A', '#16A34A', 'Airport'],
                    ['D', '#FFFFFF', 'Dry port'],
                    ['W', '#0891B2', 'Inland waterway'],
                    ['B', '#B91C1C', 'Border crossing'],
                    ['M', '#7C3AED', 'Multimodal terminal'],
                  ] as const
                )
                  .filter(([k]) => home.ports.some(p => p.kind === k))
                  .map(([k, pc, t]) => (
                    <span key={'p' + k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: pc,
                          border: '1.5px solid #fff',
                        }}
                      />
                      {t}
                    </span>
                  ))}
              </>
            )}
            <span style={{ flexBasis: '100%', height: 0 }} />
            {[
              ['VESSEL', KIND_COLOR.VESSEL, 'Vessel'],
              ['FLIGHT', KIND_COLOR.FLIGHT, 'Flight'],
              ['TRUCK', KIND_COLOR.TRUCK, 'Truck'],
              ['PORT', PLACE_COLOR.PORT, 'Port / airport'],
              ['CUSTOMS', PLACE_COLOR.CUSTOMS, 'Customs'],
              ['SITE', PLACE_COLOR.SITE, 'Site'],
            ].map(([k, c, l]) => (
              <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: c }} />
                {l}
              </span>
            ))}
          </div>
        )}

        {replayOn && !inCloseUp && (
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
        )}
        {/* detail panel */}
        {inCloseUp && (
          <CloseUpPanel
            carrier={cuCarrier}
            place={cuPlace}
            ships={cuShips}
            colors={cuColor}
            cargoSel={cargoSel}
            isAdmin={admin}
            now={nowMs}
            onSel={r => setCargoSel(r)}
            onBack={exitCloseUp}
            narrow={narrow}
            min={sheetMin}
            onMin={setSheetMin}
          />
        )}
        {!inCloseUp && sel && (selShips.length > 0 || selCarrier || selPlace) && (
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
              if (c) flyTo(c.lat, c.lon, 6)
            }}
          />
        )}
      </div>
    </div>
  )
}

function CloseUpPanel({
  carrier,
  place,
  ships,
  colors,
  cargoSel,
  isAdmin,
  now,
  onSel,
  onBack,
  narrow,
  min,
  onMin,
}: {
  carrier: Carrier | null
  place: { name: string; kind: string } | null
  ships: Ship[]
  colors: Record<string, string>
  cargoSel: string | null
  isAdmin: boolean
  now: number
  onSel: (ref: string | null) => void
  onBack: () => void
  narrow: boolean
  min: boolean
  onMin: (m: boolean) => void
}) {
  const c = carrier
  const kind = c ? c.kind : place ? place.kind : ''
  const color = c ? KIND_COLOR[c.kind] : PLACE_COLOR[kind] || PLACE_COLOR.SITE
  const moving = c && c.state === 'UNDERWAY'
  const sum = (f: (s: Ship) => number | null | undefined) => ships.reduce((a, s) => a + (Number(f(s)) || 0), 0)
  const boxes = sum(s => (s.containers || []).length)
  const values: Record<string, number> = {}
  ships.forEach(s => {
    if (s.value != null) values[s.currency || ''] = (values[s.currency || ''] || 0) + Number(s.value)
  })
  const selRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cargoSel && selRef.current) selRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [cargoSel])
  const stat = (label: string, v: React.ReactNode) => (
    <div
      style={{
        background: 'var(--byk-bg)',
        border: '1px solid var(--byk-border)',
        borderRadius: 7,
        padding: '6px 8px',
        minWidth: 0,
      }}
    >
      <div style={{ fontSize: 10, color: 'var(--byk-sub)' }}>{label}</div>
      <div
        translate="no"
        style={{
          fontSize: 14,
          fontWeight: 800,
          color: 'var(--byk-text)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {v}
      </div>
    </div>
  )
  return (
    <div style={panelBox(narrow, min)}>
      {narrow && <Grip min={min} onMin={onMin} color={color} />}
      <div
        style={{
          padding: narrow ? '4px 14px 10px' : '12px 14px',
          borderBottom: '1px solid var(--byk-border)',
          borderTop: narrow ? undefined : `3px solid ${color}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, letterSpacing: '0.1em', color, fontWeight: 700 }}>
            {(c ? KIND_LABEL[c.kind] : PLACE_LABEL[kind] || '').toUpperCase()}
          </span>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: '#0EA5E9',
              border: '1px solid #0EA5E9',
              borderRadius: 3,
              padding: '0 5px',
            }}
          >
            CLOSE-UP
          </span>
          <span style={{ flex: 1 }} />
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to map"
            title="Back to map"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--byk-sub)',
              fontSize: 18,
              cursor: 'pointer',
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>
        <div translate="no" style={{ fontSize: 18, fontWeight: 800, color: 'var(--byk-text)', marginTop: 2 }}>
          {c ? c.name : place?.name}
        </div>
        {c && (
          <div
            style={{ fontSize: 12, color: 'var(--byk-sub)', marginTop: 3, display: 'flex', gap: 8, flexWrap: 'wrap' }}
          >
            <span translate="no" style={{ color: 'var(--byk-text)' }}>
              {c.from || c.from_code} → {c.to || c.to_code}
            </span>
            <span style={{ color: moving ? '#22C55E' : 'var(--byk-sub)', fontWeight: 600 }}>
              {moving
                ? c.kind === 'FLIGHT'
                  ? 'Airborne'
                  : c.kind === 'TRUCK'
                    ? 'On the road'
                    : 'Under way'
                : c.kind === 'FLIGHT'
                  ? 'On the ground'
                  : c.kind === 'TRUCK'
                    ? 'Parked'
                    : 'In port'}
            </span>
            <span>
              ETA <span translate="no">{fmtDate(c.eta)}</span>
            </span>
            {c.operator && <span translate="no">{c.operator}</span>}
            {c.ident && (
              <span translate="no" style={{ fontFamily: mono }}>
                {c.ident}
              </span>
            )}
          </div>
        )}
      </div>
      <div
        style={{ overflowY: 'auto', padding: '10px 14px 14px', flex: 1, display: narrow && min ? 'none' : undefined }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 12 }}>
          {stat('Shipments', fmtNum(ships.length))}
          {stat('Packages', fmtNum(sum(s => s.packages)))}
          {stat('Gross weight', `${fmtNum(sum(s => s.gross_kg))} kg`)}
          {stat(
            'Volume',
            `${fmtNum(
              sum(s => s.cbm),
              1,
            )} m³`,
          )}
          {stat('Containers', fmtNum(boxes))}
          {stat(
            'Value',
            Object.keys(values)
              .map(k => `${fmtNum(values[k])} ${k}`)
              .join(' · ') || '—',
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '2px 0 6px' }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--byk-text)' }}>
            {c ? 'CARGO ON BOARD' : 'CARGO AT THIS PLACE'}
          </span>
          <span style={{ flex: 1 }} />
          {cargoSel && (
            <button
              type="button"
              onClick={() => onSel(null)}
              style={{
                background: 'transparent',
                border: '1px solid var(--byk-border)',
                color: 'var(--byk-sub)',
                borderRadius: 5,
                fontSize: 11,
                padding: '2px 7px',
                cursor: 'pointer',
                fontFamily: font,
              }}
            >
              Show all cargo
            </button>
          )}
        </div>
        {!ships.length && (
          <div style={{ fontSize: 13, color: 'var(--byk-sub)', padding: '8px 0' }}>
            No cargo of yours here right now.
          </div>
        )}
        {ships.length > 0 && !cargoSel && (
          <div style={{ fontSize: 11, color: 'var(--byk-sub)', marginBottom: 6 }}>
            Click a shipment to light up its cargo
          </div>
        )}
        {ships.map(s => {
          const st = STATUS[s.status]
          const on = cargoSel === s.reference
          const col = colors[s.reference]
          return (
            <div
              key={s.id}
              ref={on ? selRef : undefined}
              style={{
                border: `1px solid ${on ? col : 'var(--byk-border)'}`,
                borderRadius: 8,
                marginBottom: 7,
                overflow: 'hidden',
                background: on ? col + '12' : undefined,
              }}
            >
              <div
                onClick={() => onSel(on ? null : s.reference)}
                role="button"
                tabIndex={0}
                className="byk-mm-row"
                onKeyDown={e => {
                  if (e.key === 'Enter') onSel(on ? null : s.reference)
                }}
                style={{ padding: '8px 9px', cursor: 'pointer', borderInlineStart: `5px solid ${col}` }}
              >
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span translate="no" style={{ fontWeight: 700, fontSize: 13, color: 'var(--byk-text)' }}>
                    {s.reference}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--byk-sub)' }}>{DIR_LABEL[s.direction]}</span>
                  <span style={{ flex: 1 }} />
                  <span style={{ fontSize: 11, color: st?.color, fontWeight: 600 }}>{st?.label || s.status}</span>
                </div>
                {s.acid && (
                  <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)' }}>
                    ACID <span translate="no">{s.acid}</span>
                  </div>
                )}
                <div translate="no" style={{ fontSize: 12, color: 'var(--byk-text)', marginTop: 1 }}>
                  {s.goods}
                  {isAdmin && s.company ? ` · ${s.company}` : ''}
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 10,
                    flexWrap: 'wrap',
                    fontSize: 11,
                    color: 'var(--byk-sub)',
                    marginTop: 3,
                  }}
                >
                  {s.packages != null && (
                    <span>
                      <span translate="no">{fmtNum(s.packages)}</span> <span>Packages</span>
                    </span>
                  )}
                  {s.gross_kg != null && <span translate="no">{fmtNum(s.gross_kg)} kg</span>}
                  {s.cbm != null && <span translate="no">{fmtNum(s.cbm, 1)} m³</span>}
                  {(s.containers || []).length > 0 && (
                    <span>
                      <span translate="no">{(s.containers || []).length}</span> <span>Containers</span>
                    </span>
                  )}
                </div>
              </div>
              {on && (
                <div style={{ padding: '4px 10px 10px' }}>
                  <ShipCard s={s} carrier={carrier} isAdmin={isAdmin} now={now} onCarrier={() => undefined} />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// the details panel: a card on the right, or a sheet at the bottom on a phone (min: only its header shows)
function panelBox(narrow: boolean, min: boolean): React.CSSProperties {
  const base: React.CSSProperties = {
    position: 'absolute',
    zIndex: 1001,
    background: 'var(--byk-surface)',
    border: '1px solid var(--byk-border)',
    boxShadow: '0 10px 40px rgba(0,0,0,.45)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    animation: 'bykMmIn .22s ease-out',
  }
  if (narrow)
    return {
      ...base,
      left: 0,
      right: 0,
      bottom: 0,
      height: min ? undefined : '58%',
      borderRadius: '14px 14px 0 0',
      borderBottom: 'none',
    }
  return {
    ...base,
    top: 10,
    bottom: 10,
    insetInlineEnd: 10,
    width: 360,
    maxWidth: 'calc(100% - 20px)',
    borderRadius: 10,
  }
}
function Grip({ min, onMin, color }: { min: boolean; onMin: (m: boolean) => void; color: string }) {
  return (
    <button
      type="button"
      onClick={() => onMin(!min)}
      aria-label={min ? 'Show details' : 'Hide details'}
      title={min ? 'Show details' : 'Hide details'}
      style={{
        flexShrink: 0,
        width: '100%',
        padding: '7px 0 5px',
        background: 'transparent',
        border: 'none',
        borderTop: `3px solid ${color}`,
        cursor: 'pointer',
      }}
    >
      <span
        style={{
          display: 'block',
          width: 44,
          height: 5,
          borderRadius: 3,
          background: 'var(--byk-muted)',
          margin: '0 auto',
        }}
      />
    </button>
  )
}

function Details({
  sel,
  ships,
  carrier,
  place,
  isAdmin,
  now,
  findCarrier,
  onClose,
  onShip,
  onCarrier,
  onCloseUp,
  narrow,
  min,
  onMin,
}: {
  sel: Sel
  ships: Ship[]
  carrier: Carrier | null
  place: { name: string; kind: string } | null
  isAdmin: boolean
  now: number
  findCarrier: (k: string) => Carrier | null
  narrow: boolean
  min: boolean
  onMin: (m: boolean) => void
  onClose: () => void
  onShip: (s: Ship) => void
  onCarrier: (k: string) => void
  onCloseUp?: () => void
}) {
  const one = sel?.type === 'ship' ? ships[0] : ships.length === 1 ? ships[0] : null
  const c = carrier
  const color = c ? KIND_COLOR[c.kind] : place ? PLACE_COLOR[place.kind] : '#38BDF8'
  const moving = c && (c.state === 'UNDERWAY' || c.nav === 'active' || /under way/i.test(c.nav || ''))
  const title =
    sel?.type === 'place' && place ? place.name : c && sel?.type === 'carrier' ? c.name : one ? one.reference : ''
  const kindLabel =
    sel?.type === 'place' && place
      ? PLACE_LABEL[placeKind(place.kind, place.name)] || ''
      : c && sel?.type === 'carrier'
        ? KIND_LABEL[c.kind]
        : 'Shipment'
  return (
    <div style={panelBox(narrow, min)}>
      {narrow && <Grip min={min} onMin={onMin} color={color} />}
      <div
        style={{
          padding: narrow ? '4px 14px 10px' : '12px 14px',
          borderBottom: '1px solid var(--byk-border)',
          borderTop: narrow ? undefined : `3px solid ${color}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, letterSpacing: '0.1em', color, fontWeight: 700 }}>
            {kindLabel.toUpperCase()}
          </span>
          {(one?.is_sample || c?.is_sample) && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: '#F59E0B',
                border: '1px solid #F59E0B',
                borderRadius: 3,
                padding: '0 5px',
              }}
            >
              SAMPLE
            </span>
          )}
          <span style={{ flex: 1 }} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--byk-sub)',
              fontSize: 18,
              cursor: 'pointer',
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>
        <div translate="no" style={{ fontSize: 18, fontWeight: 800, color: 'var(--byk-text)', marginTop: 2 }}>
          {title}
        </div>
        {one?.acid && (
          <div style={{ marginTop: 4, fontSize: 12, color: 'var(--byk-sub)' }}>
            ACID{' '}
            <span
              translate="no"
              style={{ fontFamily: mono, color: 'var(--byk-text)', fontSize: 13, letterSpacing: '0.04em' }}
            >
              {one.acid}
            </span>
          </div>
        )}
        {onCloseUp && (sel?.type !== 'ship' || one?.lat != null) && (
          <button
            type="button"
            onClick={onCloseUp}
            style={{
              marginTop: 10,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              border: 'none',
              borderRadius: 7,
              padding: '7px 12px',
              cursor: 'pointer',
              fontFamily: font,
              fontSize: 12,
              fontWeight: 700,
              background: color,
              color: '#06080D',
            }}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.3-4.3M11 8v6M8 11h6" />
            </svg>
            Close-up view
          </button>
        )}
      </div>
      <div
        style={{ overflowY: 'auto', padding: '10px 14px 14px', flex: 1, display: narrow && min ? 'none' : undefined }}
      >
        {/* carrier block */}
        {c && (
          <div
            style={{
              marginBottom: 12,
              padding: 10,
              borderRadius: 8,
              background: color + '14',
              border: `1px solid ${color}44`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill={c.kind === 'FLIGHT' ? color : 'none'}
                stroke={color}
                strokeWidth={c.kind === 'FLIGHT' ? 0.6 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={ICON[c.kind]} />
              </svg>
              <button
                type="button"
                onClick={() => onCarrier(c.key)}
                translate="no"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'var(--byk-text)',
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: 'pointer',
                  fontFamily: font,
                }}
              >
                {c.name}
              </button>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 11, color: moving ? '#22C55E' : 'var(--byk-sub)', fontWeight: 600 }}>
                {moving
                  ? c.kind === 'FLIGHT'
                    ? 'Airborne'
                    : c.kind === 'TRUCK'
                      ? 'On the road'
                      : 'Under way'
                  : c.kind === 'FLIGHT'
                    ? 'On the ground'
                    : c.kind === 'TRUCK'
                      ? 'Parked'
                      : 'In port'}
              </span>
            </div>
            <div translate="no" style={{ fontSize: 13, color: 'var(--byk-text)', marginTop: 6 }}>
              {c.from || c.from_code} → {c.to || c.to_code}
            </div>
            {c.progress != null && moving && (
              <div
                style={{
                  marginTop: 6,
                  height: 6,
                  borderRadius: 3,
                  background: 'var(--byk-border)',
                  overflow: 'hidden',
                }}
              >
                <div style={{ width: `${Math.round(c.progress * 100)}%`, height: '100%', background: color }} />
              </div>
            )}
            <div
              style={{
                display: 'flex',
                gap: 12,
                flexWrap: 'wrap',
                marginTop: 6,
                fontSize: 12,
                color: 'var(--byk-sub)',
              }}
            >
              {c.progress != null && moving && (
                <span>
                  <span translate="no">{Math.round(c.progress * 100)}%</span> done
                </span>
              )}
              {c.speed_kmh != null && moving && (
                <span>
                  Speed{' '}
                  <span translate="no">
                    {c.kind === 'VESSEL' ? `${fmtNum(c.speed_kmh / 1.852, 1)} kn` : `${fmtNum(c.speed_kmh)} km/h`}
                  </span>
                </span>
              )}
              {c.altitude_m != null && c.altitude_m > 0 && (
                <span>
                  Altitude <span translate="no">{fmtNum(c.altitude_m)} m</span>
                </span>
              )}
              {c.heading != null && moving && (
                <span>
                  Heading <span translate="no">{fmtNum(c.heading)}°</span>
                </span>
              )}
              <span>
                ETA <span translate="no">{fmtDate(c.eta)}</span>
              </span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--byk-sub)', marginTop: 4 }}>
              Position{' '}
              <span translate="no">
                {c.lat.toFixed(3)}, {c.lon.toFixed(3)} · {fmtDate(c.position_at)}
              </span>
            </div>
          </div>
        )}

        {/* list of shipments in a group */}
        {!one && ships.length > 0 && (
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.06em',
                color: 'var(--byk-text)',
                margin: '2px 0 6px',
              }}
            >
              <span translate="no">{ships.length}</span> SHIPMENTS ON BOARD OR HERE
            </div>
            {ships.map(s => {
              const st = STATUS[s.status]
              return (
                <div
                  key={s.id}
                  onClick={() => onShip(s)}
                  role="button"
                  tabIndex={0}
                  className="byk-mm-row"
                  style={{
                    padding: '8px 8px',
                    border: '1px solid var(--byk-border)',
                    borderRadius: 7,
                    marginBottom: 6,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span translate="no" style={{ fontWeight: 700, fontSize: 13, color: 'var(--byk-text)' }}>
                      {s.reference}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--byk-sub)' }}>{DIR_LABEL[s.direction]}</span>
                    <span style={{ flex: 1 }} />
                    <span
                      title={CAT[catOf(s, now)].label}
                      style={{ width: 8, height: 8, borderRadius: '50%', background: CAT[catOf(s, now)].color }}
                    />
                    <span style={{ fontSize: 11, color: st?.color, fontWeight: 600 }}>{st?.label || s.status}</span>
                  </div>
                  {s.acid && (
                    <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)' }}>
                      ACID <span translate="no">{s.acid}</span>
                    </div>
                  )}
                  {(s.cx?.hold || (s.cx?.docs || []).some(d => d.state === 'MISSING')) && (
                    <div style={{ fontSize: 11, color: '#EF4444', fontWeight: 600 }}>
                      {s.cx?.hold ? 'Customs hold' : 'Documents missing'}
                    </div>
                  )}
                  <div translate="no" style={{ fontSize: 12, color: 'var(--byk-sub)' }}>
                    {s.goods}
                    {isAdmin && s.company ? ` · ${s.company}` : ''}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* one shipment */}
        {one && (
          <ShipCard
            key={one.id}
            s={one}
            carrier={c || (one.carrier_key ? findCarrier(one.carrier_key) : null)}
            isAdmin={isAdmin}
            now={now}
            onCarrier={onCarrier}
          />
        )}
      </div>
    </div>
  )
}
