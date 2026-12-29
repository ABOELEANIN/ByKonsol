import { isRtl } from '@/shared/lib/direction'
import type React from 'react'
import { useEffect } from 'react'
import { mapRpc } from '@/infra/cache/mapAnswers'
import { MapSource } from '../lib/mapSource'
import { watchPlaceNames } from '../lib/placeNames'
import type { CloseUpStage } from '../lib/closeup'
import { EarthGlobe, loadCesium } from '../lib/globe'
import type { W3Carrier, W3Place, W3Port } from '../lib/w3-types'
import type { Ship, Carrier, MapData } from '../lib/mapLib'
import { KIND_COLOR, fmtDate } from '../lib/mapLib'
import { type LMap, type PortDetail, PLACE_COLOR, FLOW_COLOR, placeKind } from '../lib/map-helpers'
import type { Db } from '@/infra/supabase/types'

type UseGlobeMapIn = {
  supabase: Db
  routes: Record<string, [number, number, number][] | null>
  company: string
  mapReady: boolean
  view: '3D' | '2D'
  setView: React.Dispatch<React.SetStateAction<'3D' | '2D'>>
  w3Ready: boolean
  setNote: React.Dispatch<React.SetStateAction<string>>
  wrapH: number
  narrow: boolean
  sheetMin: boolean
  data: MapData | null
  byCompany: boolean
  compColor: Record<string, string>
  ringOf: (list: Ship[]) => string
  priOf: (list: Ship[]) => number
  wrapRef: React.RefObject<HTMLDivElement | null>
  w3Ref: React.RefObject<MapSource | null>
  stageRef: React.RefObject<CloseUpStage | null>
  mapRef: React.RefObject<LMap | null>
  fittedRef: React.RefObject<boolean>
  sat: boolean
  setSat: React.Dispatch<React.SetStateAction<boolean>>
  setSatBusy: React.Dispatch<React.SetStateAction<boolean>>
  satEl: React.RefObject<HTMLDivElement | null>
  satRef: React.RefObject<EarthGlobe | null>
  setPortInfo: React.Dispatch<
    React.SetStateAction<{
      p: W3Port
      d: PortDetail | null
      d2?: PortDetail | null | undefined
    } | null>
  >
  home: { cc: string; home: string | null; ports: W3Port[] } | null
  setHome: React.Dispatch<React.SetStateAction<{ cc: string; home: string | null; ports: W3Port[] } | null>>
  pickCc: string
  setCountries: React.Dispatch<React.SetStateAction<{ code: string; name: string }[]>>
  homeOnRef: React.RefObject<boolean>
  carriers: { c: Carrier; ships: Ship[] }[]
  places: { key: string; name: string; kind: string; lat: number; lon: number; ships: Ship[] }[]
  selCarrier: Carrier | null
  track: { lat: number; lon: number; f: number | null }[] | null
  flowOf: Record<string, string>
  selKey: string
  carrierTick: number | null | undefined
  stageReady: boolean
  inCloseUp: boolean
}

type Home = NonNullable<UseGlobeMapIn['home']>
type Geo = {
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

/** The country and its ports as public.fn_map_country_geo answers; null when the organization has no country */
function homeOf(answer: unknown): Home | null {
  const d = answer as Geo
  if (!d?.cc) return null
  return {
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
  }
}

/** What the details card covers of a close-up, sideways and from below: the model stands in the rest */
function padOf(narrow: boolean, sheetMin: boolean, height: number): [number, number?] {
  if (narrow) return [0, sheetMin ? 90 : Math.round(height * 0.58)]
  return [isRtl() ? -370 : 370]
}

/** A chosen carrier as the globe draws it */
const onGlobe = (c: Carrier, routes: UseGlobeMapIn['routes']): W3Carrier => ({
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
  color: KIND_COLOR[c.kind] || '#129AF1',
  active: true,
})

/** The carriers, the places and the chosen route on the globe */
function useWhatIsOnIt({
  routes,
  w3Ready,
  data,
  byCompany,
  compColor,
  ringOf,
  priOf,
  w3Ref,
  fittedRef,
  homeOnRef,
  carriers,
  places,
  selCarrier,
  track,
  flowOf,
  selKey,
  carrierTick,
}: UseGlobeMapIn) {
  useEffect(() => {
    const w = w3Ref.current
    if (!w3Ready || !w || !data) return
    const wc: W3Carrier[] = carriers.map(({ c, ships: cs }) => ({
      ...onGlobe(c, routes),
      count: cs.length,
      active: c.key === selKey,
      flow: flowOf[c.key],
      flowColor: flowOf[c.key] ? FLOW_COLOR[flowOf[c.key]] : undefined,
      vtype: c.vessel_type,
      speed: c.speed_kmh,
      ring: ringOf(cs),
      eta: c.eta ? fmtDate(c.eta) : undefined,
      pri: priOf(cs),
    }))
    if (selCarrier && !wc.some(x => x.key === selCarrier.key)) wc.push(onGlobe(selCarrier, routes))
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
      const pts = [...wc, ...wp].map(p => [p.lat, p.lon] as [number, number])
      if (pts.length) {
        fittedRef.current = true
        w.fitPoints(pts, 260, 40)
      }
    }
  }, [w3Ready, data, places, carriers, selKey, selCarrier, routes, flowOf, byCompany, compColor]) // eslint-disable-line react-hooks/exhaustive-deps -- refs never change; ringOf and priOf are read again with every new answer
  useEffect(() => {
    if (w3Ready) w3Ref.current?.setTrack(track)
  }, [w3Ready, track, w3Ref])

  useEffect(() => {
    const w = w3Ref.current
    if (!w3Ready || !w) return
    w.setRoute(selCarrier && onGlobe(selCarrier, routes))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the carrier fields that change the drawn route
  }, [w3Ready, selCarrier?.key, selCarrier?.leg, selCarrier?.state, carrierTick, routes])
}

/** The country that is looked at, with its ports and the list to pick another */
function useCountry({
  supabase,
  company,
  mapReady,
  view,
  w3Ready,
  w3Ref,
  mapRef,
  setPortInfo,
  home,
  setHome,
  pickCc,
  setCountries,
  homeOnRef,
}: UseGlobeMapIn) {
  useEffect(() => {
    let off = false
    let shown = ''
    const geo = (res: { data: unknown; error: { message: string } | null }) => {
      // a refused question leaves the kept answer that is shown already
      if (off || (res.error && shown)) return
      const sig = res.error ? 'e' : JSON.stringify(res.data)
      if (sig === shown) return
      shown = sig
      setPortInfo(null)
      w3Ref.current?.markPort(null)
      setHome(res.error ? null : homeOf(res.data))
    }
    mapRpc(supabase, 'fn_map_country_geo', { p_company: company || null, p_cc: pickCc || null }, (k: unknown) =>
      geo({ data: k, error: null }),
    ).then(geo)
    return () => {
      off = true
    }
  }, [supabase, company, pickCc, setHome, setPortInfo, w3Ref])
  // names of its places in the language of the app
  useEffect(() => {
    if (!home?.cc) return
    const near = home.ports.flatMap(p => (p.nb?.code ? [p.nb.cc] : []))
    return watchPlaceNames(supabase, home.cc, near, () => w3Ref.current?.namePorts())
  }, [supabase, home, w3Ref])
  // the picker's list: map countries, names in the page language (follows language changes)
  useEffect(() => {
    const w = w3Ref.current
    if (!w3Ready || !w) return
    const fill = () => setCountries(w.countryList(document.documentElement.lang || 'en'))
    fill()
    const mo = new MutationObserver(fill)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
    return () => mo.disconnect()
  }, [w3Ready, setCountries, w3Ref])
  useEffect(() => {
    if (view !== '3D' || !w3Ready || !w3Ref.current) return
    homeOnRef.current = !!home && w3Ref.current.focusCountry(home.cc, home.ports)
  }, [w3Ready, view, home, homeOnRef, w3Ref])
  // 2D (only when the device cannot draw 3D): fit the country's ports
  useEffect(() => {
    const map = mapRef.current
    if (view === '3D' || !mapReady || !map || !home?.ports.length) return
    homeOnRef.current = true
    map.fitBounds(
      home.ports.map(p => [p.lat, p.lon]),
      { padding: [30, 30], maxZoom: 7 },
    )
  }, [mapReady, view, home, homeOnRef, mapRef])
}

/** Starts the satellite globe; where it cannot start, the flat map is shown and a note says so */
function useSatellite({ setView, w3Ready, setNote, w3Ref, sat, setSat, setSatBusy, satEl, satRef }: UseGlobeMapIn) {
  // satellite globe: the only world view (owner 21 Dec: drawn 3D view removed). It reads its data from
  // MapSource; the pin close-up has its own three.js stage (lib/closeup.ts). If the globe cannot start on
  // this device, the flat 2D map is shown instead (owner 22 Dec: old hidden 3D engine removed).
  useEffect(() => {
    try {
      localStorage.removeItem('byk_mm_sat') // old Satellite on/off choice, no longer used
    } catch {
      /* private mode */
    }
  }, [])
  useEffect(() => {
    const w = w3Ref.current
    if (!sat || !w3Ready || !w || !satEl.current) return
    let gone = false
    const flatInstead = () => {
      setSat(false)
      setView('2D')
      setNote('The 3D map could not start on this device, so the 2D map is shown.')
    }
    setSatBusy(true)
    loadCesium()
      .then(Cz => {
        if (gone || !satEl.current || w3Ref.current !== w) return
        try {
          const g = (satRef.current = new EarthGlobe(satEl.current, Cz, w))
          w.sat = g
        } catch {
          flatInstead()
        }
        setSatBusy(false)
      })
      .catch(() => {
        if (gone) return
        flatInstead()
        setSatBusy(false)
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
  }, [sat, w3Ready, satEl, satRef, setNote, setSat, setSatBusy, setView, w3Ref])
}

/** Moves the close-up beside the details card */
function useRoomForCard({ wrapH, narrow, sheetMin, wrapRef, stageRef, stageReady, inCloseUp }: UseGlobeMapIn) {
  useEffect(() => {
    if (!stageReady) return
    const pad: [number, number?] = inCloseUp ? padOf(narrow, sheetMin, wrapRef.current?.clientHeight || 600) : [0, 0]
    stageRef.current?.setStagePad(...pad)
  }, [stageReady, inCloseUp, narrow, sheetMin, wrapH, stageRef, wrapRef])
}

export function useGlobeMap(p: UseGlobeMapIn) {
  useWhatIsOnIt(p)
  useCountry(p)
  useSatellite(p)
  useRoomForCard(p)
}
