// My MAP storage in the browser: starts the map service worker (public/map-sw.js) and asks it to download,
// in the background, the map engine, the whole world at low detail and the home country close up.
// The pictures are public NASA GIBS tiles (the same addresses the satellite globe uses), never company data.
import type { Db } from '@/infra/supabase/types'
import type { Database } from '@/infra/supabase/database.types'
const CZ = 'https://cdn.jsdelivr.net/npm/cesium@1.148.1/Build/Cesium/'
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/'
const BASE = GIBS + 'BlueMarble_ShadedRelief_Bathymetry/default//GoogleMapsCompatible_Level8/'
const DETAIL =
  GIBS + 'Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/2000-01-01/GoogleMapsCompatible_Level12/'
// every file of the map engine (workers, star sky, terrain heights, sun/moon tables...), about 7 MB
const CZ_FILES =
  'Assets/IAU2006_XYS/IAU2006_XYS_0.json|Assets/IAU2006_XYS/IAU2006_XYS_1.json|Assets/IAU2006_XYS/IAU2006_XYS_10.json|Assets/IAU2006_XYS/IAU2006_XYS_11.json|Assets/IAU2006_XYS/IAU2006_XYS_12.json|Assets/IAU2006_XYS/IAU2006_XYS_13.json|Assets/IAU2006_XYS/IAU2006_XYS_14.json|Assets/IAU2006_XYS/IAU2006_XYS_15.json|Assets/IAU2006_XYS/IAU2006_XYS_16.json|Assets/IAU2006_XYS/IAU2006_XYS_17.json|Assets/IAU2006_XYS/IAU2006_XYS_18.json|Assets/IAU2006_XYS/IAU2006_XYS_19.json|Assets/IAU2006_XYS/IAU2006_XYS_2.json|Assets/IAU2006_XYS/IAU2006_XYS_20.json|Assets/IAU2006_XYS/IAU2006_XYS_21.json|Assets/IAU2006_XYS/IAU2006_XYS_22.json|Assets/IAU2006_XYS/IAU2006_XYS_23.json|Assets/IAU2006_XYS/IAU2006_XYS_24.json|Assets/IAU2006_XYS/IAU2006_XYS_25.json|Assets/IAU2006_XYS/IAU2006_XYS_26.json|Assets/IAU2006_XYS/IAU2006_XYS_27.json|Assets/IAU2006_XYS/IAU2006_XYS_3.json|Assets/IAU2006_XYS/IAU2006_XYS_4.json|Assets/IAU2006_XYS/IAU2006_XYS_5.json|Assets/IAU2006_XYS/IAU2006_XYS_6.json|Assets/IAU2006_XYS/IAU2006_XYS_7.json|Assets/IAU2006_XYS/IAU2006_XYS_8.json|Assets/IAU2006_XYS/IAU2006_XYS_9.json|Assets/Images/bing_maps_credit.png|Assets/Images/cesium_credit.png|Assets/Images/google_earth_credit.png|Assets/Images/ion-credit.png|Assets/Textures/LensFlare/DirtMask.jpg|Assets/Textures/LensFlare/StarBurst.jpg|Assets/Textures/NaturalEarthII/0/0/0.jpg|Assets/Textures/NaturalEarthII/0/1/0.jpg|Assets/Textures/NaturalEarthII/1/0/0.jpg|Assets/Textures/NaturalEarthII/1/0/1.jpg|Assets/Textures/NaturalEarthII/1/1/0.jpg|Assets/Textures/NaturalEarthII/1/1/1.jpg|Assets/Textures/NaturalEarthII/1/2/0.jpg|Assets/Textures/NaturalEarthII/1/2/1.jpg|Assets/Textures/NaturalEarthII/1/3/0.jpg|Assets/Textures/NaturalEarthII/1/3/1.jpg|Assets/Textures/NaturalEarthII/2/0/0.jpg|Assets/Textures/NaturalEarthII/2/0/1.jpg|Assets/Textures/NaturalEarthII/2/0/2.jpg|Assets/Textures/NaturalEarthII/2/0/3.jpg|Assets/Textures/NaturalEarthII/2/1/0.jpg|Assets/Textures/NaturalEarthII/2/1/1.jpg|Assets/Textures/NaturalEarthII/2/1/2.jpg|Assets/Textures/NaturalEarthII/2/1/3.jpg|Assets/Textures/NaturalEarthII/2/2/0.jpg|Assets/Textures/NaturalEarthII/2/2/1.jpg|Assets/Textures/NaturalEarthII/2/2/2.jpg|Assets/Textures/NaturalEarthII/2/2/3.jpg|Assets/Textures/NaturalEarthII/2/3/0.jpg|Assets/Textures/NaturalEarthII/2/3/1.jpg|Assets/Textures/NaturalEarthII/2/3/2.jpg|Assets/Textures/NaturalEarthII/2/3/3.jpg|Assets/Textures/NaturalEarthII/2/4/0.jpg|Assets/Textures/NaturalEarthII/2/4/1.jpg|Assets/Textures/NaturalEarthII/2/4/2.jpg|Assets/Textures/NaturalEarthII/2/4/3.jpg|Assets/Textures/NaturalEarthII/2/5/0.jpg|Assets/Textures/NaturalEarthII/2/5/1.jpg|Assets/Textures/NaturalEarthII/2/5/2.jpg|Assets/Textures/NaturalEarthII/2/5/3.jpg|Assets/Textures/NaturalEarthII/2/6/0.jpg|Assets/Textures/NaturalEarthII/2/6/1.jpg|Assets/Textures/NaturalEarthII/2/6/2.jpg|Assets/Textures/NaturalEarthII/2/6/3.jpg|Assets/Textures/NaturalEarthII/2/7/0.jpg|Assets/Textures/NaturalEarthII/2/7/1.jpg|Assets/Textures/NaturalEarthII/2/7/2.jpg|Assets/Textures/NaturalEarthII/2/7/3.jpg|Assets/Textures/NaturalEarthII/tilemapresource.xml|Assets/Textures/SkyBox/tycho2t3_80_mx.jpg|Assets/Textures/SkyBox/tycho2t3_80_my.jpg|Assets/Textures/SkyBox/tycho2t3_80_mz.jpg|Assets/Textures/SkyBox/tycho2t3_80_px.jpg|Assets/Textures/SkyBox/tycho2t3_80_py.jpg|Assets/Textures/SkyBox/tycho2t3_80_pz.jpg|Assets/Textures/moonSmall.jpg|Assets/Textures/pin.svg|Assets/Textures/waterNormals.jpg|Assets/Textures/waterNormalsSmall.jpg|Assets/approximateTerrainHeights.json|Cesium.js|ThirdParty/Workers/package.json|ThirdParty/Workers/zip-web-worker.js|ThirdParty/basis_transcoder.wasm|ThirdParty/draco_decoder.wasm|ThirdParty/google-earth-dbroot-parser.js|ThirdParty/wasm_splats_bg.wasm|ThirdParty/zip-module.wasm|Widgets/Animation/Animation.css|Widgets/Animation/lighter.css|Widgets/BaseLayerPicker/BaseLayerPicker.css|Widgets/BaseLayerPicker/lighter.css|Widgets/Cesium3DTilesInspector/Cesium3DTilesInspector.css|Widgets/CesiumInspector/CesiumInspector.css|Widgets/CesiumWidget/CesiumWidget.css|Widgets/CesiumWidget/lighter.css|Widgets/FullscreenButton/FullscreenButton.css|Widgets/Geocoder/Geocoder.css|Widgets/Geocoder/lighter.css|Widgets/I3SBuildingSceneLayerExplorer/I3SBuildingSceneLayerExplorer.css|Widgets/Images/ImageryProviders/ArcGisMapServiceWorldHillshade.png|Widgets/Images/ImageryProviders/ArcGisMapServiceWorldImagery.png|Widgets/Images/ImageryProviders/ArcGisMapServiceWorldOcean.png|Widgets/Images/ImageryProviders/azureAerial.png|Widgets/Images/ImageryProviders/azureRoads.png|Widgets/Images/ImageryProviders/bingAerial.png|Widgets/Images/ImageryProviders/bingAerialLabels.png|Widgets/Images/ImageryProviders/bingRoads.png|Widgets/Images/ImageryProviders/blueMarble.png|Widgets/Images/ImageryProviders/earthAtNight.png|Widgets/Images/ImageryProviders/googleContour.png|Widgets/Images/ImageryProviders/googleRoadmap.png|Widgets/Images/ImageryProviders/googleSatellite.png|Widgets/Images/ImageryProviders/googleSatelliteLabels.png|Widgets/Images/ImageryProviders/mapQuestOpenStreetMap.png|Widgets/Images/ImageryProviders/mapboxSatellite.png|Widgets/Images/ImageryProviders/mapboxStreets.png|Widgets/Images/ImageryProviders/mapboxTerrain.png|Widgets/Images/ImageryProviders/naturalEarthII.png|Widgets/Images/ImageryProviders/openStreetMap.png|Widgets/Images/ImageryProviders/sentinel-2.png|Widgets/Images/ImageryProviders/stadiaAlidadeSmooth.png|Widgets/Images/ImageryProviders/stadiaAlidadeSmoothDark.png|Widgets/Images/ImageryProviders/stamenToner.png|Widgets/Images/ImageryProviders/stamenWatercolor.png|Widgets/Images/NavigationHelp/Mouse.svg|Widgets/Images/NavigationHelp/MouseLeft.svg|Widgets/Images/NavigationHelp/MouseMiddle.svg|Widgets/Images/NavigationHelp/MouseRight.svg|Widgets/Images/NavigationHelp/Touch.svg|Widgets/Images/NavigationHelp/TouchDrag.svg|Widgets/Images/NavigationHelp/TouchRotate.svg|Widgets/Images/NavigationHelp/TouchTilt.svg|Widgets/Images/NavigationHelp/TouchZoom.svg|Widgets/Images/TerrainProviders/CesiumWorldTerrain.png|Widgets/Images/TerrainProviders/Ellipsoid.png|Widgets/Images/TimelineIcons.png|Widgets/Images/info-loading.gif|Widgets/InfoBox/InfoBox.css|Widgets/InfoBox/InfoBoxDescription.css|Widgets/NavigationHelpButton/NavigationHelpButton.css|Widgets/NavigationHelpButton/lighter.css|Widgets/PerformanceWatchdog/PerformanceWatchdog.css|Widgets/ProjectionPicker/ProjectionPicker.css|Widgets/SceneModePicker/SceneModePicker.css|Widgets/SelectionIndicator/SelectionIndicator.css|Widgets/Timeline/Timeline.css|Widgets/Timeline/lighter.css|Widgets/VRButton/VRButton.css|Widgets/Viewer/Viewer.css|Widgets/VoxelInspector/VoxelInspector.css|Widgets/lighter.css|Widgets/lighterShared.css|Widgets/shared.css|Widgets/widgets.css|Workers/chunk-DXU2K4ZL.js|Workers/chunk-EWYKXBW5.js|Workers/chunk-FCWOVGPB.js|Workers/chunk-NBFL6WKQ.js|Workers/chunk-NHZL336Z.js|Workers/chunk-QHWUZVHL.js|Workers/chunk-TTINHEKU.js|Workers/chunk-W276L4L4.js|Workers/chunk-XPNVKSB7.js|Workers/chunk-YOZ22G4X.js|Workers/combineGeometry.js|Workers/createBoxGeometry.js|Workers/createBoxOutlineGeometry.js|Workers/createCircleGeometry.js|Workers/createCircleOutlineGeometry.js|Workers/createCoplanarPolygonGeometry.js|Workers/createCoplanarPolygonOutlineGeometry.js|Workers/createCorridorGeometry.js|Workers/createCorridorOutlineGeometry.js|Workers/createCylinderGeometry.js|Workers/createCylinderOutlineGeometry.js|Workers/createEllipseGeometry.js|Workers/createEllipseOutlineGeometry.js|Workers/createEllipsoidGeometry.js|Workers/createEllipsoidOutlineGeometry.js|Workers/createFrustumGeometry.js|Workers/createFrustumOutlineGeometry.js|Workers/createGeometry.js|Workers/createGroundPolylineGeometry.js|Workers/createPlaneGeometry.js|Workers/createPlaneOutlineGeometry.js|Workers/createPolygonGeometry.js|Workers/createPolygonOutlineGeometry.js|Workers/createPolylineGeometry.js|Workers/createPolylineVolumeGeometry.js|Workers/createPolylineVolumeOutlineGeometry.js|Workers/createRectangleGeometry.js|Workers/createRectangleOutlineGeometry.js|Workers/createSimplePolylineGeometry.js|Workers/createSphereGeometry.js|Workers/createSphereOutlineGeometry.js|Workers/createTaskProcessorWorker.js|Workers/createVectorTileClampedPolylines.js|Workers/createVectorTileGeometries.js|Workers/createVectorTilePoints.js|Workers/createVectorTilePolygons.js|Workers/createVectorTilePolylines.js|Workers/createVerticesFromCesium3DTilesTerrain.js|Workers/createVerticesFromGoogleEarthEnterpriseBuffer.js|Workers/createVerticesFromHeightmap.js|Workers/createVerticesFromQuantizedTerrainMesh.js|Workers/createWallGeometry.js|Workers/createWallOutlineGeometry.js|Workers/decodeDraco.js|Workers/decodeGoogleEarthEnterprisePacket.js|Workers/decodeI3S.js|Workers/gaussianSplatSorter.js|Workers/gaussianSplatTextureGenerator.js|Workers/incrementallyBuildTerrainPicker.js|Workers/transcodeKTX2.js|Workers/transferTypedArrayTest.js|Workers/upsampleQuantizedTerrainMesh.js|Workers/upsampleVerticesFromCesium3DTilesTerrain.js'.split(
    '|',
  )
const LIB = [
  ...CZ_FILES.map(f => CZ + f),
  'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json',
  'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json',
]
const NIGHT = GIBS + 'VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/'
const WORLD_LEVEL = 7 // whole Earth, levels 0-7: 21,845 pictures, about 400 MB (21 Dec: was 6, "we have space")
// whole Earth in the close-up (Landsat) pictures too, levels 6-7: 20,480 pictures (open sea ones are tiny)
const DETAIL_FROM = 6,
  DETAIL_WORLD = 7
// A computer (browser tab or installed app) and the installed phone app keep much more: the whole Earth at the
// full Blue Marble detail (level 8, 65,536 more pictures, about 1.2 GB) and a 5x bigger home country close-up.
// Together with the pictures looked at, it stays under the 8 GB cap of public/map-sw.js.
const WORLD_FULL = 8
// A computer also keeps the close-up pictures of the whole Earth one level sharper (level 8: 65,536 pictures, open sea is tiny)
// and the lights of the night side (levels 0-7: 21,845 pictures, mostly dark). A phone does not: that is a lot of mobile data.
const DETAIL_SHARP = 8,
  NIGHT_LEVEL = 7
const isComputer = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: fine)').matches
// A phone browser tab keeps the small set: about 2 GB over mobile data is only for people who installed the app.
const keepsMore = () =>
  typeof window !== 'undefined' &&
  (isComputer() ||
    ['standalone', 'window-controls-overlay', 'fullscreen', 'minimal-ui'].some(
      m => window.matchMedia?.(`(display-mode: ${m})`).matches,
    ))
const homeTiles = () => (keepsMore() ? 40000 : 8000) // home country budget: about 750 MB, or 150 MB in a phone tab

let reg: Promise<ServiceWorkerRegistration | null> | null = null
function ready(): Promise<ServiceWorkerRegistration | null> {
  if (reg) return reg
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !window.isSecureContext)
    return (reg = Promise.resolve(null))
  reg = navigator.serviceWorker
    .register('/map-sw.js', { scope: '/' })
    .then(() => navigator.serviceWorker.ready)
    .then(r => {
      try {
        navigator.storage?.persist?.()
      } catch {}
      goOn(r)
      return r
    })
    .catch(() => null)
  return reg
}
/** What was asked for and is not known to be complete. The addresses are made again when they are needed: they are many. */
const open = new Map<string, { urls: () => string[]; lib: boolean }>()
function send(key: string, urls: () => string[], lib = false) {
  ready().then(r => {
    const list = urls()
    if (!r?.active || !list.length) return
    open.set(key, { urls, lib })
    r.active.postMessage({ t: 'warm', key, urls: list, lib })
  })
}
/** The service worker downloads for some minutes and stops. While the app is open it is asked every minute what is left. */
const EVERY = 60_000
function goOn(r: ServiceWorkerRegistration) {
  navigator.serviceWorker.addEventListener('message', e => {
    const left = e.data as { t?: string; done?: string[]; again?: string[] } | null
    if (left?.t !== 'left') return
    left.done?.forEach(key => open.delete(key))
    left.again?.forEach(key => {
      const ask = open.get(key)
      if (ask) r.active?.postMessage({ t: 'warm', key, urls: ask.urls(), lib: ask.lib })
    })
  })
  setInterval(() => {
    if (open.size && navigator.onLine !== false) r.active?.postMessage({ t: 'left', keys: [...open.keys()] })
  }, EVERY)
}
const idle = (f: () => void, ms: number) =>
  setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(() => f()) : f()), ms)

/** Every picture of the Earth from one level to another, row by row. */
function wholeEarth(base: string, from: number, to: number, type = 'jpeg'): string[] {
  const urls: string[] = []
  for (let z = from; z <= to; z++) {
    const n = 1 << z
    for (let i = 0; i < n * n; i++) urls.push(`${base}${z}/${Math.floor(i / n)}/${i % n}.${type}`)
  }
  return urls
}

let worldAsked = false
/** after sign-in: map engine + world shapes + the whole Earth at low detail */
export function warmWorld() {
  if (worldAsked || typeof window === 'undefined') return
  worldAsked = true
  idle(() => {
    send('lib2', () => LIB, true)
    send('world' + WORLD_LEVEL, () => wholeEarth(BASE, 0, WORLD_LEVEL))
    send('detail' + DETAIL_FROM + '-' + DETAIL_WORLD, () => wholeEarth(DETAIL, DETAIL_FROM, DETAIL_WORLD))
    if (keepsMore()) send('world' + WORLD_LEVEL + '-' + WORLD_FULL, () => wholeEarth(BASE, WORLD_LEVEL + 1, WORLD_FULL))
    if (!isComputer()) return
    send('detail' + DETAIL_SHARP, () => wholeEarth(DETAIL, DETAIL_SHARP, DETAIL_SHARP))
    send('night' + NIGHT_LEVEL, () => wholeEarth(NIGHT, 0, NIGHT_LEVEL, 'png'))
  }, 8000)
}

// tile corners in degrees (Web Mercator, XYZ)
const lon = (x: number, z: number) => (x / (1 << z)) * 360 - 180
const lat = (y: number, z: number) => {
  const n = Math.PI - (2 * Math.PI * y) / (1 << z)
  return (180 / Math.PI) * Math.atan(Math.sinh(n))
}
const tx = (lo: number, z: number) => Math.min((1 << z) - 1, Math.max(0, Math.floor(((lo + 180) / 360) * (1 << z))))
const ty = (la: number, z: number) => {
  const r = (Math.max(-85, Math.min(85, la)) * Math.PI) / 180
  return Math.min(
    (1 << z) - 1,
    Math.max(0, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * (1 << z))),
  )
}
function inside(r: [number, number][], x: number, y: number) {
  let c = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i],
      [xj, yj] = r[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
/** pictures of level z that touch the country (rings of [lon, lat]) */
function tilesFor(rings: [number, number][][], z: number) {
  const out = new Set<string>()
  rings.forEach(r => {
    if (r.length < 3) return
    let a = 180,
      b = -180,
      c = 90,
      d = -90
    r.forEach(p => {
      a = Math.min(a, p[0])
      b = Math.max(b, p[0])
      c = Math.min(c, p[1])
      d = Math.max(d, p[1])
    })
    if (b - a > 180) return // ring across the date line: its pieces elsewhere are enough
    const x0 = tx(a, z),
      x1 = tx(b, z),
      y0 = ty(d, z),
      y1 = ty(c, z)
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const k = z + '/' + y + '/' + x
        if (out.has(k)) continue
        const w = lon(x, z),
          e = lon(x + 1, z),
          n = lat(y, z),
          s = lat(y + 1, z)
        const hit =
          (x0 === x1 && y0 === y1) ||
          [
            [w, n],
            [e, n],
            [w, s],
            [e, s],
            [(w + e) / 2, (n + s) / 2],
          ].some(p => inside(r, p[0], p[1])) ||
          r.some(p => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n)
        if (hit) out.add(k)
      }
  })
  return Array.from(out)
}
const homeAsked = new Set<string>()
/** the chosen country close up: satellite pictures to the deepest level that fits the budget */
export function warmCountry(code: string, rings: [number, number][][] | undefined) {
  if (!code || !rings || !rings.length || homeAsked.has(code) || typeof window === 'undefined') return
  homeAsked.add(code)
  idle(() => {
    // level by level (Blue Marble up to 8, Landsat from 6 to 12) until the budget is used
    const HOME_TILES = homeTiles()
    const urls: string[] = []
    for (let z = WORLD_LEVEL + 1; z <= 12; z++) {
      const t = tilesFor(rings, z)
      const add = t.length * ((z <= 8 ? 1 : 0) + (z >= 6 ? 1 : 0))
      if (urls.length + add > HOME_TILES) break
      if (z <= 8) t.forEach(k => urls.push(BASE + k + '.jpeg'))
      t.forEach(k => urls.push(DETAIL + k + '.jpeg'))
    }
    send('home-' + code + '-' + HOME_TILES, () => urls)
  }, 3000)
}

/** The picture with this point and the eight around it. */
function tilesAround(p: { lat: number; lon: number }, z: number): string[] {
  const n = 1 << z,
    x0 = tx(p.lon, z),
    y0 = ty(p.lat, z)
  const rows = [y0 - 1, y0, y0 + 1].filter(y => y >= 0 && y < n)
  return rows.flatMap(y => [-1, 0, 1].map(dx => `${z}/${y}/${(x0 + dx + n) % n}`))
}

/** every shipment, vessel, flight, truck and place on the map: close-up pictures around it (levels 8-12, 3 x 3 each),
 *  so zooming in on your own cargo shows at once (21 Dec 2026, owner "put extra map layers/levels to speed my map") */
const ptAsked = new Set<string>()
export function warmPoints(pts: { lat: number; lon: number }[]) {
  if (typeof window === 'undefined' || !pts?.length) return
  const fresh = pts.filter(p => {
    if (!Number.isFinite(p?.lat) || !Number.isFinite(p?.lon)) return false
    const k = p.lat.toFixed(2) + ',' + p.lon.toFixed(2)
    if (ptAsked.has(k) || ptAsked.size > 2000) return false
    ptAsked.add(k)
    return true
  })
  if (!fresh.length) return
  idle(() => {
    const LEVELS = [8, 9, 10, 11, 12]
    const tiles = new Set(fresh.flatMap(p => LEVELS.flatMap(z => tilesAround(p, z))))
    const urls = Array.from(tiles).flatMap(k => {
      const detail = DETAIL + k + '.jpeg'
      return k.startsWith('8/') ? [BASE + k + '.jpeg', detail] : [detail]
    })
    let h = 0
    for (const u of urls) for (let i = u.length - 12; i < u.length; i++) h = (h * 31 + u.charCodeAt(i)) | 0
    send('pts-' + urls.length + '-' + (h >>> 0).toString(36), () => urls)
  }, 5000)
}

/* ---------- My MAP data kept in the browser ----------
 * The answers of the map's own database calls (shipments, country ports, pin details) are kept in IndexedDB per
 * signed-in user. My MAP shows the kept copy at once, then asks the database as before and replaces it.
 * Signing out empties it. */
const DDB = 'byk-map',
  DST = 'kv'
function ddb(): Promise<IDBDatabase | null> {
  return new Promise(res => {
    try {
      const r = indexedDB.open(DDB, 1)
      r.onupgradeneeded = () => r.result.createObjectStore(DST)
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(null)
    } catch {
      res(null)
    }
  })
}
async function ddo<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await ddb()
  if (!db) return undefined
  return new Promise(res => {
    try {
      const tx = db.transaction(DST, mode)
      const rq = f(tx.objectStore(DST))
      tx.oncomplete = () => {
        res(rq ? (rq as IDBRequest).result : undefined)
        db.close()
      }
      tx.onerror = tx.onabort = () => {
        res(undefined)
        db.close()
      }
    } catch {
      res(undefined)
    }
  })
}
export async function clearMapData() {
  if (typeof indexedDB !== 'undefined')
    await ddo('readwrite', s => {
      s.clear()
    })
}

type RpcRes<T> = { data: T | null; error: { message: string } | null }
/** the two parts of the Supabase client mapRpc uses */
type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>
  auth: { getSession: () => Promise<{ data: { session: { user?: { id?: string } } | null } }> }
}
async function uidOf(sb: RpcClient): Promise<string> {
  try {
    const { data } = await sb.auth.getSession()
    return data?.session?.user?.id || ''
  } catch {
    return ''
  }
}
/** sb.rpc(fn, args) with a kept copy: early(copy) runs first when the browser has one; the database answer is kept */
export async function mapRpc<T = unknown>(
  db: Db,
  fn: keyof Database['public']['Functions'],
  args: Record<string, unknown>,
  early?: (data: T) => void,
): Promise<RpcRes<T>> {
  const sb = db as RpcClient
  const uid = typeof indexedDB === 'undefined' ? '' : await uidOf(sb)
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en'
  const key = uid && [uid, lang, fn, JSON.stringify(args)].join('|')
  let fresh = false
  const net = Promise.resolve(sb.rpc(fn, args)).then(r => {
    fresh = !r.error // a refusal that comes before the kept copy is read does not replace it
    return r as RpcRes<T>
  })
  if (key && early)
    ddo<{ uid: string; data: T }>('readonly', s => s.get(key)).then(v => {
      if (fresh || v?.uid !== uid) return
      try {
        early(v.data)
      } catch {}
    })
  const r = await net
  if (key && !r.error && r.data != null)
    ddo('readwrite', s => {
      s.put({ uid, at: Date.now(), data: r.data }, key)
    })
  return r
}
