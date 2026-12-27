// My MAP: live world map of the shipments of an organization (vessels, flights, trucks, ports and customs).
import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { CloseUpStage } from '../lib/closeup'
import type { CloseUpTarget } from '../lib/closeUpOf'
import type { Ways } from '../lib/estimate'
import type { EarthGlobe } from '../lib/globe'
import { MapSource, webglOk } from '../lib/mapSource'
import type { W3Port } from '../lib/w3-types'
import { withDelivered } from '../lib/mapFilter'
import type { MapData } from '../lib/mapLib'
import { VIEW_KEY, type LLayers, type LMap, type LTiles, type PortDetail, type Sel } from '../lib/map-helpers'
import type { ReplayData } from './Replay'
import { keyOf, tickOf, useChosen, useTrack } from './state/useChosen'
import { useCloseUp, useCloseUpTarget } from './state/useCloseUp'
import { useMapData } from './state/useMapData'
import { useMapFilters } from './state/useMapFilters'
import { useMapMoves } from './state/useMapMoves'
import { useMapWindow } from './state/useMapWindow'
import { rolesOf, useRingColors } from './state/useRingColors'
import { useSearch } from './state/useSearch'
import { useShipPorts } from './state/useShipPorts'
import { useViewSettings } from './state/useViewSettings'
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
  const rtRef = useRef(0)
  const replayT = (t: number) => {
    rtRef.current = t
    setRt(t)
  }
  const replayPlay = (p: boolean) => {
    if (p && rp && rtRef.current >= Date.parse(rp.to)) replayT(Date.parse(rp.from)) // at its end: from the start again
    setRPlaying(p)
  }
  return {
    ...{ replayOn, setReplayOn, rp, setRp, rHours, setRHours, rSpeed, setRSpeed, rPlaying, setRPlaying },
    ...{ rt, setRt, rLoading, setRLoading, rErr, setRErr, rtRef, replayT, replayPlay },
  }
}

const countsOf = (data: MapData | null) => ({
  anySample: !!data?.shipments.some(s => s.is_sample),
})

export function useMyMap({ isAdmin, companyName, startFull }: Args) {
  const supabase = useMemo(() => createClient(), [])
  useViewSettings(supabase)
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
  const { replayOn, rp, rt } = replay
  const { liveData, routes: liveRoutes, err, setErr, updated } = useMapData(supabase, company)
  const target = useCloseUpTarget()
  const { closeUp, exitCloseUp } = target
  const win = useMapWindow(!!startFull, { open: !!closeUp, leave: exitCloseUp })
  const { narrow, sheetMin, setSheetMin, wrapH, wrapRef, listOpen, full } = win
  useEffect(() => setSheetMin(false), [sel, closeUp, setSheetMin])
  useEffect(() => {
    fittedRef.current = false
  }, [company, fittedRef])

  const search = useSearch(supabase, company, setErr)
  const found = useMemo(() => withDelivered(liveData, search.delivered, company), [liveData, search.delivered, company])
  const { data, routes } = useEstimates(found, liveRoutes as Ways, replayOn ? rp : null, rt)
  const nowMs = data ? Date.parse(data.now) : Date.now()
  const { admin, director, multi, picksCustomer } = rolesOf(liveData, isAdmin, company)
  const byCompany = multi && colorBy === 'company'
  const { compColor, ringOf, priOf } = useRingColors(liveData, byCompany, nowMs)
  const filters = useMapFilters(data, liveData, nowMs, multi, search)
  const { ships, carriers, places, flowOf } = filters
  const setCompany = (id: string) => {
    setCompanyId(id)
    if (id !== company) filters.clearPanel()
  }

  useReplay({ supabase, company, view, ...replay })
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

  const { selShips, selCarrier, selPlace } = useChosen(sel, data, ships, places)
  const track = useTrack(replay, selCarrier)
  const shipPorts = useShipPorts({ supabase, setErr, ships: selShips, w3Ready, mapReady, w3Ref, mapRef })

  const { flows, toggleFlows } = useRoutesSwitch(w3Ready, w3Ref)
  const sky = useDayNight(w3Ref, w3Ready, nowMs)
  useFlatMap({
    ...{ routes, sel, setSel, mapReady, flows, data, byCompany, compColor, ringOf, priOf, z2, spider, setSpider },
    ...{ carriers, places, selCarrier, track, flowOf, ...parts },
  })

  // 3D: models, labels and the selected route
  const selKey = keyOf(sel, selCarrier)
  const carrierTick = tickOf(selCarrier, replayOn)

  const { flyTo, focusShip, resetView } = useMapMoves({
    ...{ view, w3Ready, mapReady, w3Ref, mapRef, ships, setSel },
    // the map moves when the answers of the search are there too
    q: search.searchPending ? '' : search.q,
  })
  pickRef.current = p => {
    const at = (p.type === 'carrier' ? data?.carriers : places)?.find(x => x.key === p.key)
    setSel({ type: p.type, key: p.key })
    if (at) flyTo(at.lat, at.lon, 'state' in at && at.state === 'UNDERWAY')
  }

  const close = useCloseUp({ target, data, globe: view === '3D', w3Ready, w3El, stageRef, setSel, now: nowMs })
  zoomInRef.current = p => close.openCloseUp(p)
  const { stageReady, inCloseUp } = close
  useGlobeMap({
    ...{ supabase, routes, company, mapReady, view, setView, w3Ready, setNote, wrapH, narrow, sheetMin, data },
    ...{ byCompany, compColor, ringOf, priOf, wrapRef, sat, setSat, setSatBusy, setPortInfo, home, setHome, pickCc },
    ...{ setCountries, carriers, places, selCarrier, track, flowOf, selKey, carrierTick, stageReady, inCloseUp },
    ...parts,
  })

  return {
    ...{
      companyName,
      liveData,
      data,
      err,
      updated,
      company,
      setCompany,
      nowMs,
      admin,
      director,
      multi,
      picksCustomer,
      byCompany,
    },
    ...{ compColor, colorBy, setColorBy, sel, setSel, selShips, selCarrier, selPlace, shipPorts, view, w3Ready, note },
    ...{ sat, satBusy, portInfo, setPortInfo, home, pickCc, setPickCc, portKinds, setPortKinds, countries },
    ...{ flows, toggleFlows, sky, toggleReplay, flyTo, focusShip, resetView },
    ...search,
    ...filters,
    ...win,
    ...target,
    ...close,
    ...replay,
    w3Ref,
    w3El,
    mapEl: parts.mapEl,
    satEl: parts.satEl,
    ...countsOf(data),
  }
}
export type MyMap = ReturnType<typeof useMyMap>
