// My MAP satellite globe: a round Earth with real satellite pictures, next to the drawn 3D map.
// Engine: CesiumJS (Apache-2.0) from the jsDelivr CDN, no Cesium ion and no keys.
// Pictures: NASA GIBS (free and open, attribution only): Blue Marble for the whole Earth, Landsat WELD (30 m) when close.
// It shows the same shipments, sites, routes, country borders and port pins as the drawn map (World3D), which feeds it.
import { showGlobeLevel } from './viewLevel'
import type { W3Carrier, W3Place, W3Port, W3Pick, W3ShipPort } from './w3-types'
import { pinHtml, pinPicture, twinHtml, vehiclePicture } from './pins'
import { SIGN_PX, shipPortLabel, shipPortTitle, signsHtml } from './shipPorts'
import { placeName } from './placeNames'
import { answerFirst } from './answerFirst'
import type {
  Cartesian2,
  Cartesian3,
  Cesium,
  CesiumWidget,
  CzScene,
  Occluder,
  PolylineCollection,
} from './cesium-types'

const CZ = 'https://cdn.jsdelivr.net/npm/cesium@1.148.1/Build/Cesium/'
const CZ_JS_SRI = 'sha384-NjnfFmgGsZtIySUfjWCAj8vyIDsmBcVTfQir26MMRe9pYb7nAJQbnclZdJ0QaMSp'
const CZ_CSS_SRI = 'sha384-ghEeMdcWWzRv/BPeUcX835vcKDGrxvROXisl/Btpv3GeekBUXTSPVcFJpI1Tcrgp'
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/'
const BASE_URL = GIBS + 'BlueMarble_ShadedRelief_Bathymetry/default//GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg'
const DETAIL_URL =
  GIBS +
  'Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/2000-01-01/GoogleMapsCompatible_Level12/{z}/{y}/{x}.jpeg'
const NIGHT_URL = GIBS + 'VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png'
/** metres of camera height for one unit of the drawn map's camera distance */
const K = 110000
/** The camera comes no nearer than this, in metres */
const NEAREST = 1500
const D2R = Math.PI / 180
const EARTH_M = 6378137
/** Narrower than this the map is on a phone (useMapWindow.ts) */
const PHONE = 720
/** Latitude and longitude in the middle of the first picture when no country is known */
const FIRST = [32, 30]
/** The buttons on the map are looked up again at most this often */
const OVER_MS = 500

let czP: Promise<Cesium> | null = null
/** load CesiumJS once (script + widget styles, both checked with SRI) */
export function loadCesium(): Promise<Cesium> {
  const w = window as Window & { Cesium?: Cesium; CESIUM_BASE_URL?: string; eval: (c: unknown) => unknown }
  if (w.Cesium) return Promise.resolve(w.Cesium)
  if (czP) return czP
  czP = new Promise((res, rej) => {
    w.CESIUM_BASE_URL = CZ
    const l = document.createElement('link')
    l.rel = 'stylesheet'
    l.href = CZ + 'Widgets/widgets.css'
    l.integrity = CZ_CSS_SRI
    l.crossOrigin = 'anonymous'
    document.head.appendChild(l)
    const s = document.createElement('script')
    s.src = CZ + 'Cesium.js'
    s.integrity = CZ_JS_SRI
    s.crossOrigin = 'anonymous'
    s.async = true
    // Knockout, inside Cesium, asks eval('this') for the window. Our security policy refuses every eval, which stopped the whole
    // library: answer that one question here and leave the policy strict.
    const realEval = w.eval
    w.eval = (code: unknown) => (code === 'this' ? w : realEval(code))
    s.onload = () => {
      w.eval = realEval
      if (w.Cesium) res(w.Cesium)
      else {
        czP = null
        rej(new Error('Cesium missing'))
      }
    }
    s.onerror = () => {
      w.eval = realEval
      czP = null
      s.remove()
      rej(new Error('Cesium failed to load'))
    }
    document.head.appendChild(s)
  })
  return czP
}

type SatInfo = {
  carriers: W3Carrier[]
  places: W3Place[]
  selKey: string
  ports: W3Port[]
  shipPorts: W3ShipPort[]
  kinds?: string[] | null
  homeFit: [number, number][] | null
  homeCc: string
  shapes: Record<string, [number, number][][]>
  labels: { code: string; en: string; lon: number; lat: number; size: number }[]
  route: W3Carrier | null
  flows: boolean
  track: { lat: number; lon: number }[] | null
  sun: number | null
  cname: (code: string, en: string, lang: string) => string
  view: { lat: number; lon: number; dist: number } | null
  pick: (p: W3Pick) => void
  compass: () => HTMLElement | null
}
type Src = { satInfo(): SatInfo; onZoomIn: ((p: W3Pick) => void) | null; onPortInfo: ((p: W3Port) => void) | null }
/** Marks move at most this often, and only when the step can be seen (a tenth of a second, half a pixel). */
const GLIDE_MS = 100
type Glide = { lat: number; lon: number; dLat: number; dLon: number; t0: number; ms: number }
type Room = {
  at: (pos: Cartesian3 | null) => Cartesian2 | null
  hit: (r: number[]) => boolean
  measure: (m: Mark) => void
  show: (m: Mark, on: boolean, x?: number, y?: number) => void
  taken: number[][]
  d: number
  W: number
}
/** Country names: how many, how much air around each, how far one may hang out of the picture. Farther away than farFrom a
 *  phone shows fewer, and none that would hang over the edge of the earth (facing: 1 in the middle, 0 at the edge). */
const WIDE_NAMES = { near: 70, far: 70, farFrom: Infinity, facing: 0, air: 0, out: Infinity }
const PHONE_NAMES = { near: 70, far: 14, farFrom: 100, facing: 0.55, air: 7, out: 0 }
/** w: how wide it is as it is shown now, other: with its name shown or hidden the other way; 0 is not measured yet */
type Mark = { el: HTMLDivElement; pos: Cartesian3 | null; on: boolean; w: number; other?: number }

/** The shorter way round the earth */
const shortWay = (dLon: number) => (dLon > 180 ? dLon - 360 : dLon < -180 ? dLon + 360 : dLon)
const samePlace = (a: W3Carrier, b: W3Carrier) => a.lat === b.lat && a.lon === b.lon
const wantsCalm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** A route in two parts: what is behind the carrier, and what is still to come */
function partsAt(pts: { lat: number; lon: number; f: number }[], f: number, c: W3Carrier) {
  const line = (list: typeof pts) => list.map(p => [p.lat, p.lon] as [number, number])
  const done = line(pts.filter(p => p.f <= f))
  const rest = line(pts.filter(p => p.f > f))
  if (f > 0) {
    done.push([c.lat, c.lon])
    rest.unshift([c.lat, c.lon])
  }
  return { done, rest }
}

/** Shows or hides the name beside a mark. Both widths are kept: this runs for every mark in every picture of the globe, and measuring makes the browser lay out the page. */
function showName(m: Mark, on: boolean) {
  const lab = m.el.lastChild as HTMLElement
  if (lab.style.display !== (on ? '' : 'none')) {
    lab.style.display = on ? '' : 'none'
    ;[m.w, m.other] = [m.other || 0, m.w]
  }
}
/** The words beside a mark; only other words are measured again. */
function writeName(m: Mark, text: string) {
  const lab = m.el.lastChild as HTMLElement
  if (lab.textContent === text) return
  lab.textContent = text
  m.w = m.other = 0
}

export class EarthGlobe {
  private Cz: Cesium
  private src: Src
  private el: HTMLElement
  private widget: CesiumWidget
  private scene: CzScene
  private layer: HTMLDivElement
  private credit: HTMLDivElement
  private lines: PolylineCollection
  private homeLines: PolylineCollection
  private routeLines: PolylineCollection
  private flowLines: PolylineCollection
  private trackLines: PolylineCollection
  private cMarks: (Mark & { code: string; en: string; size: number; lat: number; lon: number })[] = []
  private over: number[][] = []
  private overAt = 0
  private pMarks: (Mark & { p: W3Port })[] = []
  private sMarks: Mark[] = []
  private kinds: Set<string> | null = null
  private carriers: Record<string, Mark & { c: W3Carrier; since: number; glide: Glide | null }> = {}
  private gliding = 0
  private night: unknown = null
  private places: Record<string, Mark & { p: W3Place }> = {}
  private selKey = ''
  private flowsOn = true
  private flowSig = ''
  private lastCarriers: W3Carrier[] = []
  private marked: W3Port | null = null
  private mo: MutationObserver
  private ro: ResizeObserver | null = null
  private alive = true
  private unhold: () => void
  private occ: Occluder
  private sc: Cartesian2

  constructor(el: HTMLElement, Cz: Cesium, src: Src) {
    this.Cz = Cz
    this.src = src
    this.el = el
    const info = src.satInfo()
    const base = new Cz.ImageryLayer(
      new Cz.UrlTemplateImageryProvider({
        url: BASE_URL,
        maximumLevel: 8,
        credit: new Cz.Credit('Imagery: NASA GIBS · Blue Marble · Landsat WELD', true),
      }),
    )
    this.credit = document.createElement('div')
    this.credit.className = 'byk-globe-credit'
    const host = document.createElement('div')
    host.style.cssText = 'position:absolute;inset:0'
    el.appendChild(host)
    el.appendChild(this.credit)
    this.widget = new Cz.CesiumWidget(host, {
      baseLayer: base,
      terrainProvider: new Cz.EllipsoidTerrainProvider(),
      creditContainer: this.credit,
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
      scene3DOnly: true,
      shouldAnimate: false,
    })
    this.unhold = answerFirst(this.widget)
    const scene = (this.scene = this.widget.scene)
    // close up: Landsat 30 m pictures; black (no data, open sea) lets Blue Marble show through
    const detail = new Cz.ImageryLayer(
      new Cz.UrlTemplateImageryProvider({
        url: DETAIL_URL,
        maximumLevel: 12,
        credit: new Cz.Credit('Landsat WELD: NASA / USGS', false),
      }),
      { minimumTerrainLevel: 6, colorToAlpha: Cz.Color.BLACK, colorToAlphaThreshold: 0.035 },
    )
    scene.imageryLayers.add(detail)
    scene.globe.baseColor = Cz.Color.fromCssColorString('#0B2545')
    scene.globe.showGroundAtmosphere = true
    scene.globe.enableLighting = false
    // night starts to show 600 km up and is complete from 3,000 km; closer than that the ground stays bright.
    // Cesium measures these from the middle of the Earth.
    scene.globe.lightingFadeOutDistance = EARTH_M + 0.6e6
    scene.globe.lightingFadeInDistance = EARTH_M + 3e6
    // the air stays lit, or the night side would turn completely black
    scene.globe.dynamicAtmosphereLighting = false
    scene.globe.maximumScreenSpaceError = 1.5
    scene.highDynamicRange = false
    const ctl = scene.screenSpaceCameraController
    ctl.minimumZoomDistance = NEAREST
    ctl.maximumZoomDistance = 40000000
    this.occ = new Cz.EllipsoidalOccluder(Cz.Ellipsoid.WGS84, Cz.Cartesian3.ZERO)
    this.sc = new Cz.Cartesian2()
    this.lines = scene.primitives.add(new Cz.PolylineCollection())
    this.homeLines = scene.primitives.add(new Cz.PolylineCollection())
    this.flowLines = scene.primitives.add(new Cz.PolylineCollection())
    this.trackLines = scene.primitives.add(new Cz.PolylineCollection())
    this.routeLines = scene.primitives.add(new Cz.PolylineCollection())
    // HTML layer on top: country names, port pins, sites, shipments (same look as the drawn map)
    const layer = (this.layer = document.createElement('div'))
    layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2'
    layer.setAttribute('translate', 'no')
    el.appendChild(layer)
    this.buildBorders(info)
    this.buildCountryNames(info)
    this.setHome()
    this.flowsOn = info.flows
    this.setData(info.carriers, info.places, info.selKey)
    this.setRoute(info.route)
    this.setTrack(info.track)
    this.setShipPorts(info.shipPorts)
    this.setSun(info.sun)
    scene.postRender.addEventListener(this.place)
    this.mo = new MutationObserver(() => this.nameCountries())
    this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
    document.fonts?.addEventListener('loadingdone', this.measureAgain)
    const RO = window.ResizeObserver
    if (RO) {
      this.ro = new RO(() => scene.requestRender())
      this.ro.observe(el)
    }
    // start where the drawn map was looking
    const v = info.view
    if (v) this.look(v.lat, v.lon, Math.max(NEAREST, v.dist * K), 0, -Math.PI / 2, 0)
    else if (!this.showHome(0)) this.look(FIRST[0], FIRST[1], this.wholeEarth(), 0, -Math.PI / 2, 0)
  }

  dispose() {
    this.alive = false
    window.clearInterval(this.gliding)
    document.fonts?.removeEventListener('loadingdone', this.measureAgain)
    try {
      this.unhold()
      this.scene.postRender.removeEventListener(this.place)
    } catch {
      /* gone */
    }
    this.mo.disconnect()
    if (this.ro) this.ro.disconnect()
    try {
      this.widget.destroy()
    } catch {
      /* already gone */
    }
    this.el.innerHTML = ''
  }

  /** A font that came in late makes every name wider or narrower */
  private measureAgain = () => {
    const all: Mark[] = [...this.cMarks, ...this.pMarks, ...this.sMarks]
    all.push(...Object.values(this.carriers), ...Object.values(this.places))
    all.forEach(m => (m.w = m.other = 0))
    this.scene.requestRender()
  }

  // ---------- camera ----------
  private cart(lat: number, lon: number, h = 0) {
    return this.Cz.Cartesian3.fromDegrees(lon, lat, h)
  }
  /** the point on the ground in the middle of the view (or under the camera) */
  private center() {
    const Cz = this.Cz,
      cv = this.scene.canvas
    const p = this.scene.camera.pickEllipsoid(new Cz.Cartesian2(cv.clientWidth / 2, cv.clientHeight / 2))
    if (p) return p
    const c = this.scene.camera.positionCartographic
    return Cz.Cartesian3.fromRadians(c.longitude, c.latitude, 0)
  }
  private look(lat: number, lon: number, range: number, heading: number, pitch: number, dur = 1.1) {
    const Cz = this.Cz
    this.scene.camera.flyToBoundingSphere(new Cz.BoundingSphere(this.cart(lat, lon), 0), {
      offset: new Cz.HeadingPitchRange(heading, pitch, range),
      duration: dur,
    })
    this.scene.requestRender()
  }
  private lookAt(c: Cartesian3, heading: number, pitch: number, range: number, dur = 0.45) {
    const Cz = this.Cz
    this.scene.camera.flyToBoundingSphere(new Cz.BoundingSphere(c, 0), {
      offset: new Cz.HeadingPitchRange(heading, pitch, range),
      duration: dur,
    })
    this.scene.requestRender()
  }
  private range(c: Cartesian3) {
    return this.Cz.Cartesian3.distance(this.scene.camera.positionWC, c)
  }
  /** where the globe is looking, in the drawn map's terms (to go back to the same place) */
  view() {
    const Cz = this.Cz
    const c = Cz.Cartographic.fromCartesian(this.center())
    return {
      lat: c.latitude / D2R,
      lon: c.longitude / D2R,
      dist: Math.max(NEAREST / K, Math.min(320, this.range(this.center()) / K)),
    }
  }
  flyTo(lat: number, lon: number, dist?: number) {
    const cam = this.scene.camera
    this.look(lat, lon, dist == null ? this.range(this.center()) : Math.max(NEAREST, dist * K), cam.heading, cam.pitch)
  }
  /** half of the narrower side of the picture, as an angle */
  private halfView() {
    const fr = this.scene.camera.frustum
    const cv = this.scene.canvas
    const asp = cv.clientWidth / Math.max(1, cv.clientHeight)
    return Math.min(fr.fovy || fr.fov, 2 * Math.atan(Math.tan((fr.fovy || fr.fov) / 2) * asp)) / 2
  }
  /** how far away the whole earth fills the picture; on a phone it reaches nearly from side to side */
  private wholeEarth() {
    const air = this.scene.canvas.clientWidth < PHONE ? 1.03 : 1.12
    return (EARTH_M * air) / Math.sin(this.halfView()) - EARTH_M
  }
  /** the whole earth in the picture, turned to the country that was chosen; false when there is none */
  showHome(dur = 1.1) {
    const f = this.src.satInfo().homeFit
    if (!f?.length) return false
    const Cz = this.Cz
    const { center } = Cz.BoundingSphere.fromPoints(f.map(p => this.cart(p[0], p[1])))
    const ground = Cz.Ellipsoid.WGS84.scaleToGeodeticSurface(center, new Cz.Cartesian3()) || center
    this.lookAt(ground, 0, -Math.PI / 2, this.wholeEarth(), dur)
    return true
  }
  fitPoints(pts: [number, number][], maxDist = 320, minDist = 22, pad = 1.2, north = false) {
    if (!pts.length) return
    const Cz = this.Cz
    const bs = Cz.BoundingSphere.fromPoints(pts.map(p => this.cart(p[0], p[1])))
    const r = Math.max(minDist * K, Math.min(maxDist * K, (bs.radius * pad) / Math.sin(this.halfView())))
    const surf = Cz.Ellipsoid.WGS84.scaleToGeodeticSurface(bs.center, new Cz.Cartesian3()) || bs.center
    const cam = this.scene.camera
    this.lookAt(surf, north ? 0 : cam.heading, north ? -Math.PI / 2 : cam.pitch, r, 1.1)
  }
  fitHome() {
    const f = this.src.satInfo().homeFit
    if (!f) return false
    this.fitPoints(f, 320, 10, 1.04, true)
    return true
  }
  zoomBy(f: number) {
    const c = this.center(),
      cam = this.scene.camera
    this.lookAt(c, cam.heading, cam.pitch, Math.max(NEAREST, Math.min(40000000, this.range(c) * f)), 0.35)
  }
  tiltBy(deg: number) {
    const c = this.center(),
      cam = this.scene.camera
    const p = Math.max(-Math.PI / 2 + 0.001, Math.min(-10 * D2R, cam.pitch - deg * D2R))
    this.lookAt(c, cam.heading, p, this.range(c))
  }
  turnBy(deg: number) {
    const c = this.center(),
      cam = this.scene.camera
    this.lookAt(c, cam.heading + deg * D2R, cam.pitch, this.range(c))
  }
  resetView() {
    const c = this.center()
    this.lookAt(c, 0, -Math.PI / 2, this.range(c), 0.6)
  }

  // ---------- borders and names ----------
  private line(coll: PolylineCollection, pts: [number, number][], color: string, width: number, h = 0, dash = false) {
    const Cz = this.Cz
    // dense points so long lines follow the round Earth
    const out: number[] = []
    for (let i = 0; i < pts.length; i++) {
      const [lat, lon] = pts[i]
      if (i) {
        const [la0, lo0] = pts[i - 1]
        let dl = lon - lo0
        if (dl > 180) dl -= 360
        if (dl < -180) dl += 360
        const n = Math.min(64, Math.ceil(Math.max(Math.abs(lat - la0), Math.abs(dl)) / 1.5))
        for (let k = 1; k < n; k++) out.push(lo0 + (dl * k) / n, la0 + ((lat - la0) * k) / n, h)
      }
      out.push(lon, lat, h)
    }
    if (out.length < 6) return
    const material = dash
      ? Cz.Material.fromType('PolylineDash', { color: Cz.Color.fromCssColorString(color), dashLength: 14 })
      : Cz.Material.fromType('Color', { color: Cz.Color.fromCssColorString(color) })
    coll.add({ positions: Cz.Cartesian3.fromDegreesArrayHeights(out), width, material })
  }
  private buildBorders(info: SatInfo) {
    Object.keys(info.shapes).forEach(code => {
      info.shapes[code].forEach(r =>
        this.line(
          this.lines,
          r.map(p => [p[1], p[0]] as [number, number]).concat([[r[0][1], r[0][0]]]),
          'rgba(253,230,138,0.75)',
          1.2,
          200,
        ),
      )
    })
  }
  private buildCountryNames(info: SatInfo) {
    const big = info.labels.length ? info.labels[Math.min(14, info.labels.length - 1)].size : 0
    this.cMarks = info.labels.map(c => {
      const el = document.createElement('div')
      const major = c.size >= big
      el.style.cssText =
        `position:absolute;left:0;top:0;white-space:nowrap;display:none;will-change:transform;font:${major ? '700 12px' : '600 10.5px'}/1.15 'Poppins',sans-serif;` +
        `letter-spacing:${major ? '0.12em' : '0.06em'};text-transform:uppercase;color:#fff;text-shadow:0 0 2px #000,0 0 4px rgba(0,0,0,.85)`
      this.layer.appendChild(el)
      return {
        el,
        pos: this.cart(c.lat, c.lon),
        on: false,
        w: 0,
        code: c.code,
        en: c.en,
        size: c.size,
        lat: c.lat,
        lon: c.lon,
      }
    })
    this.nameCountries()
  }
  private nameCountries() {
    const info = this.src.satInfo(),
      lang = document.documentElement.lang || 'en'
    this.cMarks.forEach(c => {
      c.el.lang = lang
      c.el.textContent = info.cname(c.code, c.en, lang)
      c.w = 0
    })
    this.scene.requestRender()
  }

  // ---------- the chosen country: outline + port pins ----------
  setPortKinds(k: string[] | null) {
    this.kinds = k ? new Set(k) : null
    this.scene.requestRender()
  }
  setHome() {
    const info = this.src.satInfo()
    this.kinds = info.kinds ? new Set(info.kinds) : null
    this.homeLines.removeAll()
    this.pMarks.forEach(m => m.el.remove())
    this.pMarks = []
    this.marked = null
    const shp = info.homeCc ? info.shapes[info.homeCc] : null
    if (shp)
      shp.forEach(r => {
        const pts = r.map(p => [p[1], p[0]] as [number, number]).concat([[r[0][1], r[0][0]]])
        this.line(this.homeLines, pts, '#FFFFFF', 5, 400)
        this.line(this.homeLines, pts, '#0EA5E9', 2.6, 500)
      })
    const anchor = this.layer.querySelector('[data-k="site"]')
    info.ports
      .slice()
      .sort((p, q) => (p.rank || 9) - (q.rank || 9))
      .forEach(p => {
        const el = document.createElement('div')
        el.style.cssText =
          'position:absolute;left:0;top:0;display:none;align-items:center;gap:4px;pointer-events:auto;cursor:pointer;user-select:none;white-space:nowrap;will-change:transform;'
        el.innerHTML =
          (p.nb ? twinHtml(p.rank, '0 1px 3px rgba(0,0,0,.5)') : pinHtml(p.kind, p.rank, '0 1px 3px rgba(0,0,0,.5)')) +
          `<span style="font:600 10.5px/1.1 'Poppins',sans-serif;color:#fff;text-shadow:0 0 2px #000,0 0 3px #000,0 0 4px rgba(0,0,0,.8)"></span>`
        let last = 0
        el.addEventListener('click', e => {
          e.stopPropagation()
          const t = Date.now()
          if (t - last < 450) {
            last = 0
            this.markPort(p)
            if (this.src.onPortInfo) this.src.onPortInfo(p)
          } else last = t
        })
        el.addEventListener('dblclick', e => e.stopPropagation())
        if (anchor) this.layer.insertBefore(el, anchor)
        else this.layer.appendChild(el)
        this.pMarks.push({ el, pos: this.cart(p.lat, p.lon), on: false, w: 0, p })
      })
    this.namePorts()
  }
  namePorts() {
    const info = this.src.satInfo(),
      lang = document.documentElement.lang || 'en'
    this.pMarks.forEach(m => {
      const p = m.p,
        name = placeName(info.homeCc, p.name)
      m.el.title =
        name +
        (p.code ? ' (' + p.code + ')' : '') +
        (!p.nb
          ? ''
          : p.nb.code
            ? ' ⇄ ' + placeName(p.nb.cc, p.nb.name || p.nb.cc) + ' (' + p.nb.code + ')'
            : ' ⇄ ' + info.cname(p.nb.cc, p.nb.name || p.nb.cc, lang))
      writeName(m, p.nb ? p.code + ' ⇄ ' + (p.nb.code || p.nb.cc) : p.code || name)
    })
    this.scene.requestRender()
  }
  markPort(p: W3Port | null) {
    this.marked = p
    this.pMarks.forEach(m => {
      const d = m.el.firstChild as HTMLElement
      d.style.boxShadow =
        p && m.p.kind === p.kind && m.p.code === p.code
          ? '0 0 0 3px #F59E0B,0 1px 3px rgba(0,0,0,.5)'
          : '0 1px 3px rgba(0,0,0,.5)'
    })
  }

  // ---------- shipments and sites ----------
  private tap(el: HTMLElement, pick: W3Pick) {
    let last = 0
    el.addEventListener('click', e => {
      e.stopPropagation()
      const t = Date.now()
      if (t - last < 450) {
        last = 0
        if (this.src.onZoomIn) this.src.onZoomIn(pick)
      } else {
        last = t
        this.src.satInfo().pick(pick)
      }
    })
    el.addEventListener('dblclick', e => e.stopPropagation())
  }
  setData(carriers: W3Carrier[], places: W3Place[], selKey: string) {
    if (!this.alive) return
    this.selKey = selKey
    this.lastCarriers = carriers
    const seenP: Record<string, boolean> = {}
    places.forEach(p => {
      seenP[p.key] = true
      let m = this.places[p.key]
      if (!m) {
        const el = document.createElement('div')
        el.dataset.k = 'site'
        el.style.cssText =
          'position:absolute;left:0;top:0;display:none;align-items:center;gap:8px;pointer-events:auto;cursor:pointer;white-space:nowrap;will-change:transform;'
        el.innerHTML =
          '<span style="flex:0 0 auto;width:26px;height:26px;border-radius:50%;background-size:100% 100%"></span><span style="font:700 11px/1.1 \'Poppins\',sans-serif;color:#fff;text-shadow:0 0 2px #000,0 0 4px #000"></span>'
        this.tap(el, { type: 'place', key: p.key })
        this.layer.appendChild(el)
        m = this.places[p.key] = { el, pos: null, on: false, w: 0, p }
      }
      m.p = p
      m.pos = this.cart(p.lat, p.lon)
      const gem = m.el.firstChild as HTMLElement
      gem.style.backgroundImage = `url(${pinPicture(p.kind)})`
      gem.style.boxShadow = `0 0 0 3px ${p.color},0 1px 5px rgba(0,0,0,.6)`
      gem.style.outline = p.key === selKey ? '3px solid #22C55E' : ''
      gem.style.outlineOffset = '3px'
      writeName(m, p.name + (p.count > 1 ? ' · ' + p.count : ''))
      m.el.style.opacity = p.active || !selKey ? '1' : '0.6' // only beside a chosen one
    })
    Object.keys(this.places).forEach(k => {
      if (!seenP[k]) {
        this.places[k].el.remove()
        delete this.places[k]
      }
    })
    const seenC: Record<string, boolean> = {}
    carriers.forEach(c => {
      seenC[c.key] = true
      let m = this.carriers[c.key]
      if (!m) {
        const el = document.createElement('div')
        el.style.cssText =
          'position:absolute;left:0;top:0;display:none;align-items:center;gap:10px;pointer-events:auto;cursor:pointer;white-space:nowrap;will-change:transform;z-index:2'
        el.innerHTML =
          '<span style="position:relative;flex:0 0 auto;width:28px;height:28px;box-sizing:border-box;border-radius:50%;border:2px solid #fff"><span style="position:absolute;inset:-8px;background-size:100% 100%;filter:drop-shadow(0 1px 2px rgba(0,0,0,.7))"></span></span>' +
          '<span style="font:700 11px/1.1 \'Poppins\',sans-serif;color:#fff;background:rgba(15,23,42,.72);padding:2px 6px;border-radius:5px"></span>'
        this.tap(el, { type: 'carrier', key: c.key })
        this.layer.appendChild(el)
        m = this.carriers[c.key] = { el, pos: null, on: false, w: 0, c, since: 0, glide: null }
      }
      this.moveTo(m, c)
      m.c = c
      const dot = m.el.firstChild as HTMLElement
      dot.style.background = c.color
      dot.style.boxShadow = c.key === selKey ? '0 0 0 4px #22C55E,0 1px 5px rgba(0,0,0,.6)' : '0 1px 5px rgba(0,0,0,.6)'
      const vehicle = dot.firstChild as HTMLElement
      vehicle.style.backgroundImage = `url(${vehiclePicture(c.kind, c.vtype)})`
      vehicle.style.transform = `rotate(${(c.heading || 0).toFixed(0)}deg)`
      writeName(m, c.name)
      m.el.style.opacity = c.active || !selKey ? '1' : '0.6'
    })
    Object.keys(this.carriers).forEach(k => {
      if (!seenC[k]) {
        this.carriers[k].el.remove()
        delete this.carriers[k]
      }
    })
    this.drawFlows()
    this.scene.requestRender()
  }
  /** A mark glides to its new place in the time that passed since it last moved, so it never jumps between two updates. */
  private moveTo(m: Mark & { c: W3Carrier; since: number; glide: Glide | null }, c: W3Carrier) {
    const now = performance.now()
    if (m.pos && samePlace(c, m.c)) return
    const ms = m.pos ? now - m.since : 0
    m.since = now
    const from = m.glide ? this.glideAt(m.glide, now) : m.c
    const dLon = shortWay(c.lon - from.lon)
    const dLat = c.lat - from.lat
    // the replay draws its own small steps; a very long step is another voyage, not a movement
    if (!m.pos || wantsCalm() || ms < 2000 || Math.hypot(dLat, dLon) > 15) {
      m.glide = null
      m.pos = this.cart(c.lat, c.lon)
      return
    }
    m.glide = { lat: from.lat, lon: from.lon, dLat, dLon, t0: now, ms: Math.min(ms, 150000) }
    if (!this.gliding) this.gliding = window.setInterval(this.glideAll, GLIDE_MS)
  }
  private glideAt(g: Glide, now: number) {
    const f = Math.min(1, (now - g.t0) / g.ms)
    return { lat: g.lat + g.dLat * f, lon: g.lon + g.dLon * f, done: f === 1 }
  }
  private glideAll = () => {
    if (document.hidden) return
    const now = performance.now(),
      metresPerPixel = this.scene.camera.positionCartographic.height / Math.max(1, this.el.clientHeight)
    let left = 0,
      seen = false
    Object.values(this.carriers).forEach(m => {
      if (!m.glide) return
      const p = this.glideAt(m.glide, now),
        next = this.cart(p.lat, p.lon)
      left++
      if (!p.done && m.pos && this.Cz.Cartesian3.distance(m.pos, next) < metresPerPixel / 2) return
      m.pos = next
      seen = true
      if (p.done) {
        m.glide = null
        left--
      }
    })
    if (seen) this.place()
    if (!left) {
      window.clearInterval(this.gliding)
      this.gliding = 0
    }
  }

  // ---------- day and night ----------
  /** The sun as it stands at this moment (null: daylight everywhere). City lights show on the dark side. */
  setSun(at: number | null) {
    if (!this.alive) return
    const Cz = this.Cz,
      { globe, imageryLayers } = this.scene
    globe.enableLighting = at != null
    if (at != null) this.widget.clock.currentTime = Cz.JulianDate.fromDate(new Date(at))
    if (at != null && !this.night) {
      this.night = new Cz.ImageryLayer(
        new Cz.UrlTemplateImageryProvider({
          url: NIGHT_URL,
          maximumLevel: 8,
          credit: new Cz.Credit('Black Marble', false),
        }),
        {
          // only the lights: the dark land and sea of this picture are left out, so our own map stays readable
          colorToAlpha: Cz.Color.BLACK,
          colorToAlphaThreshold: 0.3,
          dayAlpha: 0,
          nightAlpha: 0.9,
          brightness: 3,
          maximumTerrainLevel: 6,
        },
      )
      imageryLayers.add(this.night)
    } else if (at == null && this.night) {
      imageryLayers.remove(this.night, true)
      this.night = null
    }
    this.scene.requestRender()
  }
  private routePts(c: W3Carrier) {
    const r = c.route || []
    const tot = r.length ? r[r.length - 1][2] || 1 : 1
    const pts = r.map(p => ({ lat: p[0], lon: p[1], f: p[2] / tot }))
    if (c.leg === 'B') {
      pts.reverse()
      pts.forEach(p => {
        p.f = 1 - p.f
      })
    }
    return pts
  }
  setRoute(c: W3Carrier | null) {
    if (!this.alive) return
    this.routeLines.removeAll()
    if (c && c.route && c.route.length > 1) {
      const pts = this.routePts(c)
      const f = c.state === 'UNDERWAY' && c.progress != null ? c.progress : 0
      const { done, rest } = partsAt(pts, f, c)
      const h = c.kind === 'FLIGHT' ? 3000 : 800
      if (done.length > 1) this.line(this.routeLines, done, '#0EA5E9', 4, h)
      if (rest.length > 1) this.line(this.routeLines, rest, '#E0F2FE', 3, h, true)
    }
    this.scene.requestRender()
  }
  /** the ports of the chosen shipment: loading, discharge and filing */
  setShipPorts(list: W3ShipPort[]) {
    if (!this.alive) return
    this.sMarks.forEach(m => m.el.remove())
    this.sMarks = list.map(p => {
      const el = document.createElement('div')
      el.title = shipPortTitle(p)
      el.style.cssText =
        'position:absolute;left:0;top:0;display:none;direction:ltr;align-items:center;gap:4px;pointer-events:auto;white-space:nowrap;will-change:transform;z-index:3'
      el.innerHTML = `${signsHtml(p)}<span style="font:700 11px/1.1 'Poppins',sans-serif;color:#fff;background:rgba(15,23,42,.72);padding:2px 6px;border-radius:5px"></span>`
      ;(el.lastChild as HTMLElement).textContent = shipPortLabel(p)
      this.layer.appendChild(el)
      return { el, pos: this.cart(p.lat, p.lon), on: false, w: 0 }
    })
    this.scene.requestRender()
  }
  setFlowsVisible(on: boolean) {
    this.flowsOn = on
    this.flowSig = ''
    this.drawFlows()
    this.scene.requestRender()
  }
  private drawFlows() {
    const list = this.flowsOn ? this.lastCarriers.filter(c => c.route && c.route.length > 1) : []
    const sig = list
      .map(c => c.key + ':' + (c.route || []).length + ':' + c.leg + ':' + (c.flowColor || c.color))
      .join('|')
    if (sig === this.flowSig) return
    this.flowSig = sig
    this.flowLines.removeAll()
    list.forEach(c =>
      this.line(
        this.flowLines,
        this.routePts(c).map(p => [p.lat, p.lon] as [number, number]),
        c.flowColor || c.color,
        1.6,
        600,
      ),
    )
  }
  setTrack(list: { lat: number; lon: number }[] | null) {
    if (!this.alive) return
    this.trackLines.removeAll()
    if (list && list.length > 1)
      this.line(
        this.trackLines,
        list.map(p => [p.lat, p.lon] as [number, number]),
        '#F59E0B',
        3,
        700,
      )
    this.scene.requestRender()
  }

  /** the places of the buttons and boxes on the map (data-over-map): no country name goes under them */
  private covered() {
    const now = Date.now()
    if (now - this.overAt < OVER_MS) return this.over
    this.overAt = now
    const me = this.el.getBoundingClientRect()
    const all = this.el.closest('.byk-mapwrap')?.querySelectorAll('[data-over-map]') || []
    this.over = Array.from(all, x => {
      const r = x.getBoundingClientRect()
      return [r.left - me.left, r.top - me.top, r.right - me.left, r.bottom - me.top]
    })
    return this.over
  }
  /** how much a place is turned to the viewer: 1 in the middle of the earth, 0 at its edge */
  private facing(lat: number, lon: number) {
    const c = this.scene.camera.positionCartographic
    const a = lat * D2R
    return Math.sin(a) * Math.sin(c.latitude) + Math.cos(a) * Math.cos(c.latitude) * Math.cos(lon * D2R - c.longitude)
  }

  // ---------- every rendered frame: move the HTML marks ----------
  private place = () => {
    if (!this.alive) return
    const Cz = this.Cz,
      scene = this.scene,
      cam = scene.camera
    const W = this.el.clientWidth,
      H = this.el.clientHeight
    this.occ.cameraPosition = cam.positionWC
    const h = cam.positionCartographic.height
    const d = h / K
    showGlobeLevel(this.range(this.center()))
    const comp = this.src.satInfo().compass()
    if (comp) comp.style.transform = `rotate(${(-cam.heading).toFixed(4)}rad)`
    const sc = this.sc
    const at = (pos: Cartesian3 | null) => {
      if (!pos || !this.occ.isPointVisible(pos)) return null
      const s = Cz.SceneTransforms.worldToWindowCoordinates(scene, pos, sc)
      if (!s || s.x < -40 || s.y < -40 || s.x > W + 40 || s.y > H + 40) return null
      return s
    }
    const taken: number[][] = []
    const hit = (r: number[]) => taken.some(t => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])
    const measure = (m: Mark) => {
      if (!m.w) {
        m.el.style.visibility = 'hidden'
        m.el.style.display = 'flex'
        m.w = m.el.offsetWidth
        if (!m.on) m.el.style.display = 'none'
        m.el.style.visibility = ''
      }
    }
    const show = (m: Mark, on: boolean, x = 0, y = 0) => {
      if (on !== m.on) {
        m.el.style.display = on ? 'flex' : 'none'
        m.on = on
      }
      if (on) m.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
    }
    // shipments first (always shown), then sites, then ports, then country names in the space left
    Object.keys(this.carriers).forEach(k => {
      const m = this.carriers[k],
        s = at(m.pos)
      showName(m, k === this.selKey || d < 40)
      if (!s) {
        show(m, false)
        return
      }
      measure(m)
      taken.push([s.x - 20, s.y - 20, s.x - 14 + m.w, s.y + 20])
      show(m, true, s.x - 14, s.y - 14)
    })
    Object.keys(this.places).forEach(k => {
      const m = this.places[k],
        s = at(m.pos)
      showName(m, k === this.selKey || d < 80)
      if (!s) {
        show(m, false)
        return
      }
      measure(m)
      taken.push([s.x - 16, s.y - 16, s.x - 13 + m.w, s.y + 16])
      show(m, true, s.x - 13, s.y - 13)
    })
    this.placeShipPorts({ at, hit, measure, show, taken, d, W })
    this.placePorts({ at, hit, measure, show, taken, d, W })
    this.placeNames({ at, hit, measure, show, taken, d, W })
  }
  /** the ports of the chosen shipment always show their sign, and their name where there is room */
  private placeShipPorts({ at, hit, measure, show, taken }: Room) {
    this.sMarks.forEach(m => {
      const s = at(m.pos)
      if (!s) {
        show(m, false)
        return
      }
      const [x, y] = [s.x - SIGN_PX / 2, s.y - SIGN_PX]
      showName(m, true)
      measure(m)
      if (hit([x + SIGN_PX, y + 8, x + m.w, y + 26])) {
        showName(m, false)
        measure(m)
      }
      taken.push([x, y, x + m.w, s.y])
      show(m, true, x, y)
    })
  }
  /** ports: the bigger ones first; far away only those, and without a name where there is no room for it */
  private placePorts({ at, hit, measure, show, taken, d }: Room) {
    const maxRank = d > 45 ? 4 : d > 25 ? 6 : 99
    this.pMarks.forEach(m => {
      const p = m.p,
        rank = p.rank || 9
      const s = rank <= maxRank && this.kindShown(p) ? at(m.pos) : null
      if (!s) {
        show(m, false)
        return
      }
      const room = () => {
        measure(m)
        return [s.x - 11, s.y - 11, s.x - 11 + m.w + 2, s.y + 11]
      }
      showName(m, d < 60 || rank <= 3 || !!p.nb)
      let r = room()
      if (hit(r)) {
        showName(m, false)
        r = room()
      }
      if (hit(r) && !this.isMarked(p)) {
        show(m, false)
        return
      }
      taken.push(r)
      show(m, true, s.x - 11, s.y - 11)
    })
  }
  private kindShown(p: W3Port) {
    return !this.kinds || this.kinds.has(p.kind)
  }
  private isMarked(p: W3Port) {
    return this.marked?.code === p.code && this.marked.kind === p.kind
  }
  /** country names: only when not too close, biggest first, never on top of anything else */
  private placeNames({ at, hit, measure, show, taken, d, W }: Room) {
    if (d <= 4 || d >= 700) {
      this.cMarks.forEach(c => show(c, false))
      return
    }
    const rule = W < PHONE ? PHONE_NAMES : WIDE_NAMES
    const far = d > rule.farFrom
    const most = far ? rule.far : rule.near
    taken.push(...this.covered())
    let n = 0
    this.cMarks.forEach(c => {
      const wanted = n < most && !(d > 260 && c.size < 6) && !(far && this.facing(c.lat, c.lon) < rule.facing)
      const s = wanted ? at(c.pos) : null
      if (!s) {
        show(c, false)
        return
      }
      measure(c)
      const hh = 14
      const half = c.w / 2 + 4 + rule.air
      const r = [s.x - half, s.y - hh / 2 - rule.air, s.x + half, s.y + hh / 2 + rule.air]
      if (hit(r) || r[0] < -rule.out || r[2] > W + rule.out) {
        show(c, false)
        return
      }
      taken.push(r)
      n++
      show(c, true, s.x - c.w / 2, s.y - hh / 2)
    })
  }
}
