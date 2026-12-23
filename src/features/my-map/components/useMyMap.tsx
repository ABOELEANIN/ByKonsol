'use client'
// My MAP: live world map of the company's shipments (vessels, flights, trucks, ports and customs).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { mapRpc } from '@/infra/cache/mapcache'
import { MapSource, webglOk, seedOf } from '../lib/mapSource'
import { CloseUpStage, loadThree } from '../lib/closeup'
import type { EarthGlobe } from '../lib/globe'
import type { W3Port } from '../lib/w3-types'
import type { W3CloseUp } from '../lib/closeup'
import type { Ship, Carrier, MapData } from '../lib/mapLib'
import { STATUS, CAT, CAT_ORDER, COMPANY_COLORS, catOf, worstCat, font, fmtNum } from '../lib/mapLib'
import { trackUntil } from './Replay'
import type { ReplayData } from './Replay'
import {
  type Sel,
  POLL_MS,
  VIEW_KEY,
  zDist,
  STATUS_ORDER,
  FLOW_KEY,
  placeKind,
  CARGO_COLORS,
  cargoUnits,
  placeKey,
  matches,
  type LLayers,
  type LMap,
  type LTiles,
  type PortDetail,
} from '../lib/map-helpers'

import type { Ways } from '../lib/estimate'

import { useDayNight } from './useDayNight'

import { useEstimates } from './useEstimates'

import { useFlatMap } from './useFlatMap'

import { useGlobeMap } from './useGlobeMap'

import { useMapSetup } from './useMapSetup'

import { useReplay } from './useReplay'

type Args = { isAdmin: boolean; companyName: string; startFull?: boolean }

export function useMyMap({ isAdmin, companyName, startFull }: Args) {
  const supabase = useMemo(() => createClient(), [])
  const [liveData, setData] = useState<MapData | null>(null)
  const [liveRoutes, setRoutes] = useState<Record<string, Carrier['route']>>({})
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
  const [full, setFull] = useState<'' | 'api' | 'css'>(startFull ? 'css' : '')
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
  const { data, routes } = useEstimates(liveData, liveRoutes as Ways, replayOn ? rp : null, rt)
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
  const w3Ref = useRef<MapSource | null>(null)
  const stageRef = useRef<CloseUpStage | null>(null)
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
  const mapRef = useRef<LMap | null>(null)
  const layerRef = useRef<LLayers | null>(null)
  const routeLayerRef = useRef<LLayers | null>(null)
  const flowLayerRef = useRef<LLayers | null>(null)
  const tileRef = useRef<LTiles | null>(null)
  const fittedRef = useRef(false)
  // the signed-in LD / LM's own country (or the chosen company's): the map opens on it, with its sea ports and airports
  // satellite globe is the only world view; it turns false only when it cannot start on this device
  const [sat, setSat] = useState(true)
  const [satBusy, setSatBusy] = useState(true)
  const satEl = useRef<HTMLDivElement | null>(null)
  const satRef = useRef<EarthGlobe | null>(null)
  const [portInfo, setPortInfo] = useState<{
    p: W3Port
    d: PortDetail | null
    d2?: PortDetail | null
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

  useReplay({
    supabase,
    company,
    view,
    replayOn,
    rp,
    setRp,
    rHours,
    rSpeed,
    rPlaying,
    setRPlaying,
    setRt,
    setRLoading,
    setRErr,
    rtRef,
  })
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

  useMapSetup({
    supabase,
    setErr,
    sel,
    setMapReady,
    listOpen,
    view,
    setView,
    setW3Ready,
    setNote,
    full,
    wrapH,
    zoomInRef,
    w3El,
    w3Ref,
    stageRef,
    pickRef,
    mapEl,
    mapRef,
    layerRef,
    routeLayerRef,
    flowLayerRef,
    tileRef,
    setPortInfo,
    setZ2,
    setSpider,
  })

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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- passBase reads exactly these filters
    [data, dir, mode, fModule, fPartner, fLsp, fPort, cxLayer, q],
  )
  const ships = useMemo(
    () => baseShips.filter(s => (!status || s.status === status) && (!kpi || !kpiTest[kpi] || kpiTest[kpi](s))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- kpiTest depends only on nowMs
    [baseShips, status, kpi, nowMs],
  )
  const kpiCounts = useMemo(() => {
    const c: Record<string, number> = {}
    const list = baseShips.filter(s => !status || s.status === status)
    Object.keys(kpiTest).forEach(k => {
      c[k] = list.filter(kpiTest[k]).length
    })
    return c
  }, [baseShips, status, nowMs]) // eslint-disable-line react-hooks/exhaustive-deps -- kpiTest depends only on nowMs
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
  const cxMissing = useMemo(() => (data?.shipments || []).filter(hasMissing).length, [data])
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
  }, [baseShips, kpi, nowMs]) // eslint-disable-line react-hooks/exhaustive-deps -- kpiTest depends only on nowMs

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
  const track = useMemo(() => (trackKey && rp ? trackUntil(rp, trackKey, rt) : null), [trackKey, rp, rIdx]) // eslint-disable-line react-hooks/exhaustive-deps -- rIdx is the step of the replay; rt changes many times within one step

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
    const onChange = () => setFull(f => (document.fullscreenElement ? f : ''))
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
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
      return
    }
    const el = wrapRef.current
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

  const sky = useDayNight(w3Ref, w3Ready, nowMs)

  useFlatMap({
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
  })

  // 3D: models, labels and the selected route
  const selKey = sel?.type === 'carrier' || sel?.type === 'place' ? sel.key : selCarrier?.key || ''
  // while replaying, redraw the carrier route only every 0.5% of progress
  const carrierTick = replayOn ? Math.round((selCarrier?.progress || 0) * 200) : selCarrier?.progress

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
  // the close-up is drawn with three.js, loaded the first time one opens
  const [stageReady, setStageReady] = useState(false)
  useEffect(() => {
    if (!w3Ready || !cuSpec || stageRef.current) return
    let gone = false
    loadThree()
      .then(T => {
        if (gone || stageRef.current || !w3El.current) return
        const st = (stageRef.current = new CloseUpStage(w3El.current, T))
        st.onZoomOut = () => {
          setCloseUp(null)
          setCargoSel(null)
        }
        st.onCargo = ref => setCargoSel(ref)
        setStageReady(true)
      })
      .catch(() => {
        if (!gone) setCloseUp(null)
      })
    return () => {
      gone = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cuSig is the key of cuSpec
  }, [w3Ready, cuSig])
  useEffect(() => {
    const st = stageRef.current
    if (!stageReady || !st) return
    if (cuSpec) st.openCloseUp(cuSpec)
    else {
      st.closeCloseUp()
      if (closeUpRef.current) setCloseUp(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cuSig is the key of cuSpec
  }, [stageReady, cuSig])
  useEffect(() => {
    if (stageReady) stageRef.current?.focusCargo(cargoSel)
  }, [stageReady, cuSig, cargoSel])
  const inCloseUp = !!(closeUp && cuSpec && view === '3D')
  useGlobeMap({
    supabase,
    routes,
    company,
    mapReady,
    view,
    setView,
    w3Ready,
    setNote,
    wrapH,
    narrow,
    sheetMin,
    data,
    byCompany,
    compColor,
    ringOf,
    priOf,
    wrapRef,
    w3Ref,
    stageRef,
    mapRef,
    fittedRef,
    sat,
    setSat,
    setSatBusy,
    satEl,
    satRef,
    setPortInfo,
    home,
    setHome,
    pickCc,
    setCountries,
    homeOnRef,
    carriers,
    places,
    selCarrier,
    track,
    flowOf,
    selKey,
    carrierTick,
    stageReady,
    inCloseUp,
  })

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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flyTo/flyBounds are recreated each render; they follow view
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

  return {
    companyName,
    liveData,
    err,
    q,
    setQ,
    dir,
    setDir,
    mode,
    setMode,
    status,
    company,
    setCompany,
    sel,
    setSel,
    updated,
    listOpen,
    setListOpen,
    view,
    w3Ready,
    note,
    flows,
    full,
    wrapH,
    setCloseUp,
    cargoSel,
    setCargoSel,
    narrow,
    sheetMin,
    setSheetMin,
    legendOpen,
    setLegendOpen,
    mapOpt,
    setMapOpt,
    fModule,
    setFModule,
    fPartner,
    setFPartner,
    fLsp,
    setFLsp,
    fPort,
    setFPort,
    kpi,
    setKpi,
    filtersOpen,
    setFiltersOpen,
    cxLayer,
    setCxLayer,
    colorBy,
    setColorBy,
    replayOn,
    rp,
    rHours,
    setRHours,
    rSpeed,
    setRSpeed,
    rPlaying,
    setRPlaying,
    rt,
    rLoading,
    rErr,
    data,
    nowMs,
    admin,
    director,
    multi,
    byCompany,
    compColor,
    wrapRef,
    w3El,
    w3Ref,
    vbtn,
    mapEl,
    sat,
    satBusy,
    satEl,
    portInfo,
    setPortInfo,
    setPortCu,
    home,
    pickCc,
    setPickCc,
    portKinds,
    setPortKinds,
    countries,
    replayT,
    replayPlay,
    toggleReplay,
    ships,
    kpiCounts,
    opts,
    nFilters,
    clearFilters,
    cxMissing,
    perCompany,
    selShips,
    selCarrier,
    selPlace,
    toggleFull,
    toggleFlows,
    sky,
    flyTo,
    openCloseUp,
    exitCloseUp,
    cuShips,
    cuColor,
    cuCarrier,
    cuPlace,
    cuSpec,
    inCloseUp,
    focusShip,
    resetView,
    anySample,
    total,
    chip,
    seg,
    statusChips,
  }
}
export type MyMap = ReturnType<typeof useMyMap>
