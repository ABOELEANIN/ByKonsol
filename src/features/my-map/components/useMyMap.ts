// My MAP: live world map of the shipments of an organization (vessels, flights, trucks, ports and customs).
import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { CloseUpStage } from '../lib/closeup'
import type { CloseUpTarget } from '../lib/closeUpOf'
import type { Ways } from '../lib/estimate'
import type { EarthGlobe } from '../lib/globe'
import { shipsOf } from '../lib/mapFilter'
import { MapSource, webglOk } from '../lib/mapSource'
import type { W3Port } from '../lib/w3-types'
import type { Ship } from '../lib/mapLib'
import { CAT, CAT_ORDER, COMPANY_COLORS, worstCat } from '../lib/mapLib'
import { VIEW_KEY, type LLayers, type LMap, type LTiles, type PortDetail, type Sel } from '../lib/map-helpers'
import { trackUntil } from './Replay'
import type { ReplayData } from './Replay'
import { useCloseUp, useCloseUpTarget } from './state/useCloseUp'
import { useMapData } from './state/useMapData'
import { useMapFilters } from './state/useMapFilters'
import { useMapMoves } from './state/useMapMoves'
import { useMapWindow } from './state/useMapWindow'
import { useRoutesSwitch } from './state/useRoutesSwitch'
import { useDayNight } from './useDayNight'
import { useEstimates } from './useEstimates'
import { useFlatMap } from './useFlatMap'
import { useGlobeMap } from './useGlobeMap'
import { useMapSetup } from './useMapSetup'
import { useReplay } from './useReplay'

type Args = { isAdmin: boolean; companyName: string; startFull?: boolean }
type Pick = (p: CloseUpTarget) => void

/** What the two maps draw on */
function useMapParts() {
  return {
    w3El: useRef<HTMLDivElement>(null),
    w3Ref: useRef<MapSource | null>(null),
    stageRef: useRef<CloseUpStage | null>(null),
    pickRef: useRef<Pick>(() => undefined),
    zoomInRef: useRef<Pick>(() => undefined),
    mapEl: useRef<HTMLDivElement>(null),
    mapRef: useRef<LMap | null>(null),
    layerRef: useRef<LLayers | null>(null),
    routeLayerRef: useRef<LLayers | null>(null),
    flowLayerRef: useRef<LLayers | null>(null),
    tileRef: useRef<LTiles | null>(null),
    satEl: useRef<HTMLDivElement | null>(null),
    satRef: useRef<EarthGlobe | null>(null),
    fittedRef: useRef(false),
    homeOnRef: useRef(false),
  }
}

/** The state of the replay; useReplay fills it */
function useReplayState() {
  const [replayOn, setReplayOn] = useState(false)
  const [rp, setRp] = useState<ReplayData | null>(null)
  const [rHours, setRHours] = useState(72)
  const [rSpeed, setRSpeed] = useState(4)
  const [rPlaying, setRPlaying] = useState(false)
  const [rt, setRt] = useState(0)
  const [rLoading, setRLoading] = useState(false)
  const [rErr, setRErr] = useState('')
  return {
    ...{ replayOn, setReplayOn, rp, setRp, rHours, setRHours, rSpeed, setRSpeed, rPlaying, setRPlaying },
    ...{ rt, setRt, rLoading, setRLoading, rErr, setRErr, rtRef: useRef(0) },
  }
}

export function useMyMap({ isAdmin, companyName, startFull }: Args) {
  const supabase = useMemo(() => createClient(), [])
  const [company, setCompanyId] = useState('')
  const [sel, setSel] = useState<Sel>(null)
  const [mapReady, setMapReady] = useState(false)
  const [view, setView] = useState<'3D' | '2D'>('3D')
  const [w3Ready, setW3Ready] = useState(false)
  const [note, setNote] = useState('')
  const [colorBy, setColorBy] = useState<'status' | 'company'>('status')
  // satellite globe is the only world view; it turns false only when it cannot start on this device
  const [sat, setSat] = useState(true)
  const [satBusy, setSatBusy] = useState(true)
  const [portInfo, setPortInfo] = useState<{
    p: W3Port
    d: PortDetail | null
    d2?: PortDetail | null
  } | null>(null)
  const [home, setHome] = useState<{ cc: string; home: string | null; ports: W3Port[] } | null>(null)
  // country picker: '' = the user's own country (from the company)
  const [pickCc, setPickCc] = useState('')
  const [portKinds, setPortKinds] = useState<string[] | null>(null)
  const [countries, setCountries] = useState<{ code: string; name: string }[]>([])
  const [z2, setZ2] = useState(0)
  const [spider, setSpider] = useState<{ keys: string[]; lat: number; lon: number } | null>(null)

  const parts = useMapParts()
  const { w3Ref, stageRef, w3El, mapRef, pickRef, zoomInRef, fittedRef } = parts
  const replay = useReplayState()
  const { replayOn, rp, rt, rtRef } = replay
  const { liveData, routes: liveRoutes, err, setErr, updated } = useMapData(supabase, company)
  const target = useCloseUpTarget()
  const { closeUp, exitCloseUp } = target
  const win = useMapWindow(!!startFull, { open: !!closeUp, leave: exitCloseUp })
  const { narrow, sheetMin, setSheetMin, wrapH, wrapRef, listOpen, full } = win
  useEffect(() => setSheetMin(false), [sel, closeUp, setSheetMin])
  useEffect(() => {
    fittedRef.current = false
  }, [company, fittedRef])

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
        n[s.organization_id] = (n[s.organization_id] || 0) + 1
      })
      const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0]
      return Object.keys(n).length > 1 ? '#64748B' : compColor[top] || '#64748B'
    }
    return CAT[worstCat(list, nowMs)].color
  }
  const priOf = (list: Ship[]) => 3 - CAT_ORDER.indexOf(worstCat(list, nowMs))
  const filters = useMapFilters(data, liveData, nowMs, multi)
  const { ships, carriers, places, flowOf } = filters
  const setCompany = (id: string) => {
    setCompanyId(id)
    if (id !== company) filters.clearPanel()
  }

  useReplay({ supabase, company, view, ...replay })
  const replayT = (t: number) => {
    rtRef.current = t
    replay.setRt(t)
  }
  const replayPlay = (p: boolean) => {
    if (p && rp && rtRef.current >= Date.parse(rp.to)) replayT(Date.parse(rp.from))
    replay.setRPlaying(p)
  }
  const toggleReplay = () => {
    replay.setReplayOn(r => !r)
    exitCloseUp()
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
    ...{ supabase, setErr, sel, setSel, setMapReady, listOpen, view, setView, setW3Ready, setNote, full, wrapH },
    ...{ setPortInfo, setZ2, setSpider, ...parts },
  })

  const selShips = useMemo(() => (sel && data ? shipsOf(sel, data, ships) : []), [sel, data, ships])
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

  const { flows, toggleFlows } = useRoutesSwitch(w3Ready, w3Ref)
  const sky = useDayNight(w3Ref, w3Ready, nowMs)
  useFlatMap({
    ...{ routes, sel, setSel, mapReady, flows, data, byCompany, compColor, ringOf, priOf, z2, spider, setSpider },
    ...{ carriers, places, selCarrier, track, flowOf, ...parts },
  })

  // 3D: models, labels and the selected route
  const selKey = sel?.type === 'carrier' || sel?.type === 'place' ? sel.key : selCarrier?.key || ''
  // while replaying, redraw the carrier route only every 0.5% of progress
  const carrierTick = replayOn ? Math.round((selCarrier?.progress || 0) * 200) : selCarrier?.progress

  const { flyTo, focusShip, resetView } = useMapMoves({
    ...{ view, w3Ready, mapReady, w3Ref, mapRef, q: filters.q, ships, setSel },
  })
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

  const close = useCloseUp({ target, data, globe: view === '3D', w3Ready, w3El, stageRef, setSel })
  zoomInRef.current = p => close.openCloseUp(p)
  const { stageReady, inCloseUp } = close
  useGlobeMap({
    ...{ supabase, routes, company, mapReady, view, setView, w3Ready, setNote, wrapH, narrow, sheetMin, data },
    ...{ byCompany, compColor, ringOf, priOf, wrapRef, sat, setSat, setSatBusy, setPortInfo, home, setHome, pickCc },
    ...{ setCountries, carriers, places, selCarrier, track, flowOf, selKey, carrierTick, stageReady, inCloseUp },
    ...parts,
  })

  return {
    ...{ companyName, liveData, data, err, updated, company, setCompany, nowMs, admin, director, multi, byCompany },
    ...{ compColor, colorBy, setColorBy, sel, setSel, selShips, selCarrier, selPlace, view, w3Ready, note },
    ...{ sat, satBusy, portInfo, setPortInfo, home, pickCc, setPickCc, portKinds, setPortKinds, countries },
    ...{ flows, toggleFlows, sky, replayT, replayPlay, toggleReplay, flyTo, focusShip, resetView },
    ...filters,
    ...win,
    ...target,
    ...close,
    ...replay,
    w3Ref,
    w3El,
    mapEl: parts.mapEl,
    satEl: parts.satEl,
    anySample: (data?.shipments || []).some(s => s.is_sample),
    total: data?.shipments.length || 0,
  }
}
export type MyMap = ReturnType<typeof useMyMap>
