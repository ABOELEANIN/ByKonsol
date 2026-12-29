import type React from 'react'
import { useEffect } from 'react'
import { mapRpc } from '@/infra/cache/mapAnswers'
import { MapSource, loadCountries } from '../lib/mapSource'
import type { CloseUpStage } from '../lib/closeup'
import type { W3Port } from '../lib/w3-types'
import { type Sel, type LLayers, type LMap, type LTiles, type PortDetail, loadLeaflet } from '../lib/map-helpers'
import type { Db } from '@/infra/supabase/types'

type UseMapSetupIn = {
  supabase: Db
  setErr: React.Dispatch<React.SetStateAction<string>>
  sel: Sel
  setMapReady: React.Dispatch<React.SetStateAction<boolean>>
  listOpen: boolean
  view: '3D' | '2D'
  setView: React.Dispatch<React.SetStateAction<'3D' | '2D'>>
  setW3Ready: React.Dispatch<React.SetStateAction<boolean>>
  setNote: React.Dispatch<React.SetStateAction<string>>
  full: '' | 'api' | 'css'
  wrapH: number
  zoomInRef: React.RefObject<(p: { type: 'carrier' | 'place'; key: string }) => void>
  w3El: React.RefObject<HTMLDivElement | null>
  w3Ref: React.RefObject<MapSource | null>
  stageRef: React.RefObject<CloseUpStage | null>
  pickRef: React.RefObject<(p: { type: 'carrier' | 'place'; key: string }) => void>
  mapEl: React.RefObject<HTMLDivElement | null>
  mapRef: React.RefObject<LMap | null>
  layerRef: React.RefObject<LLayers | null>
  routeLayerRef: React.RefObject<LLayers | null>
  flowLayerRef: React.RefObject<LLayers | null>
  tileRef: React.RefObject<LTiles | null>
  setSel: (sel: Sel) => void
  setPortInfo: React.Dispatch<
    React.SetStateAction<{
      p: W3Port
      d: PortDetail | null
      d2?: PortDetail | null | undefined
    } | null>
  >
  setZ2: React.Dispatch<React.SetStateAction<number>>
  setSpider: React.Dispatch<React.SetStateAction<{ keys: string[]; lat: number; lon: number } | null>>
}

export function useMapSetup(p: UseMapSetupIn) {
  const {
    supabase,
    setErr,
    sel,
    setSel,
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
  } = p
  // 3D world setup
  useEffect(() => {
    if (view !== '3D') return
    let cancelled = false
    loadCountries()
      .then(countries => {
        if (cancelled || !w3El.current || w3Ref.current) return
        try {
          const w = (w3Ref.current = new MapSource(countries, p => pickRef.current(p)))
          w.onZoomIn = p => zoomInRef.current(p)
          w.onPortInfo = p => {
            setSel(null) // its details stand in the same place
            setPortInfo({ p, d: null })
            // no answer leaves the kept one that is shown already
            const put = (d: unknown) =>
              setPortInfo(cur => (cur && cur.p === p ? { ...cur, d: (d as PortDetail) || cur.d || {} } : cur))
            if (p.nb && p.nb.code) {
              const put2 = (d: unknown) =>
                setPortInfo(cur => (cur && cur.p === p ? { ...cur, d2: (d as PortDetail) || cur.d2 || {} } : cur))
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
        } catch {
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
      w3Ref.current = null
      if (stageRef.current) {
        stageRef.current.dispose()
        stageRef.current = null
      }
    }
  }, [supabase, view, pickRef, setNote, setPortInfo, setSel, setView, setW3Ready, stageRef, w3El, w3Ref, zoomInRef])

  // 2D map setup
  useEffect(() => {
    if (view !== '2D') return
    let cancelled = false
    loadLeaflet()
      .then(L => {
        if (cancelled || !mapEl.current || mapRef.current) return
        const map: LMap = L.map(mapEl.current, {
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
        map.__mo = mo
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
  }, [view, flowLayerRef, layerRef, mapEl, mapRef, routeLayerRef, setErr, setMapReady, setSpider, setZ2, tileRef])

  useEffect(() => {
    const m = mapRef.current
    if (m) setTimeout(() => m.invalidateSize(), 220)
  }, [listOpen, sel, view, full, wrapH, mapRef])
}
