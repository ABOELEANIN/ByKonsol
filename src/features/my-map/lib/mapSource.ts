// My MAP data source: holds what the satellite globe (globe.ts) shows (shipments, sites, routes, the user's
// country and its ports, country shapes and names) and passes every camera command on to the globe.
// Country shapes and positions come from Natural Earth (world-atlas countries-110m, public domain).
import { D2R, countryData, countryName, px, pz, type CountryLabel, type Topo } from './world3d-geo'
export { seedOf } from './world3d-geo'
import type { EarthGlobe } from './globe'
import type { W3Carrier, W3Pick, W3Place, W3Port, W3ShipPort } from './w3-types'

const COUNTRIES_JSON = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json'
const COUNTRIES_SRI = 'sha384-yOCJ+8ShBm8UDqtAVtAvxTDDf4gXo5edxl/YG0FmVC5OTmqVLl7utuVGBDEeZWHf'

export function webglOk(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}
/** Country shapes; borders and names are extra, so the map still opens (null) if they cannot be loaded. */
export function loadCountries(): Promise<Topo | null> {
  const w = window as Window & { __bykCountries?: Promise<Topo | null> }
  if (w.__bykCountries) return w.__bykCountries
  w.__bykCountries = fetch(COUNTRIES_JSON, { integrity: COUNTRIES_SRI, mode: 'cors' })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
  return w.__bykCountries
}

/** Miller y back to latitude */
const unMiller = (y: number) => (Math.atan(Math.exp(0.8 * y * D2R)) - Math.PI / 4) / 0.4 / D2R

export class MapSource {
  /** the satellite globe while it is shown (it gets the same data and camera commands) */
  sat: EarthGlobe | null = null
  onZoomIn: ((p: W3Pick) => void) | null = null
  onPortInfo: ((p: W3Port) => void) | null = null
  private onPick: (p: W3Pick) => void
  private carriers: W3Carrier[] = []
  private places: W3Place[] = []
  private selKey = ''
  private ports: W3Port[] = []
  private shipPorts: W3ShipPort[] = []
  private portKinds: string[] | null = null
  private homeFit: [number, number][] | null = null
  private homeCc = ''
  private cShapes: Record<string, [number, number][][]> = {}
  private cLabels: CountryLabel[] = []
  private lastRoute: W3Carrier | null = null
  private sun: number | null = null
  private lastTrack: { lat: number; lon: number }[] | null = null
  private flowsOn = true
  private compass: HTMLElement | null = null
  /** where the globe looked before it was closed; null: it was not opened yet */
  private last: { lat: number; lon: number; dist: number } | null = null

  constructor(countries: Topo | null, onPick: (p: W3Pick) => void) {
    this.onPick = onPick
    if (countries) {
      try {
        const { labels, shapes } = countryData(countries)
        this.cShapes = shapes
        this.cLabels = labels
      } catch {
        /* borders and names are extra */
      }
    }
  }

  satInfo() {
    return {
      carriers: this.carriers,
      places: this.places,
      selKey: this.selKey,
      ports: this.ports,
      shipPorts: this.shipPorts,
      kinds: this.portKinds,
      homeFit: this.homeFit,
      homeCc: this.homeCc,
      shapes: this.cShapes,
      labels: this.cLabels.map(c => ({ code: c.code, en: c.en, lon: c.x, lat: unMiller(-c.z), size: c.size })),
      route: this.lastRoute,
      flows: this.flowsOn,
      track: this.lastTrack,
      sun: this.sun,
      cname: countryName,
      view: this.last,
      pick: (p: W3Pick) => this.onPick(p),
      compass: () => this.compass,
    }
  }
  /** the globe is gone: remember where it looked */
  satDone(v: { lat: number; lon: number; dist: number } | null) {
    this.sat = null
    if (v) this.last = v
  }

  setData(carriers: W3Carrier[], places: W3Place[], selKey: string) {
    // close-up pictures around every shipment and place are fetched ahead, so zooming in on your own cargo shows at once
    import('@/infra/cache/mapcache').then(m => m.warmPoints([...carriers, ...places])).catch(() => {})
    this.carriers = carriers
    this.places = places
    this.selKey = selKey
    this.sat?.setData(carriers, places, selKey)
  }
  setRoute(c: W3Carrier | null) {
    this.lastRoute = c
    this.sat?.setRoute(c)
  }
  /** the ports of the chosen shipment */
  setShipPorts(list: W3ShipPort[]) {
    this.shipPorts = list
    this.sat?.setShipPorts(list)
  }
  /** day and night as at this moment, or null for daylight everywhere */
  setSun(at: number | null) {
    this.sun = at
    this.sat?.setSun(at)
  }
  setTrack(list: { lat: number; lon: number; f?: number | null }[] | null) {
    this.lastTrack = list
    this.sat?.setTrack(list)
  }
  setFlowsVisible(on: boolean) {
    this.flowsOn = on
    this.sat?.setFlowsVisible(on)
  }
  setPortKinds(k: string[] | null) {
    this.portKinds = k
    this.sat?.setPortKinds(k)
  }
  /** the names of the places came in, or the language changed */
  namePorts() {
    this.sat?.namePorts()
  }
  markPort(p: W3Port | null) {
    this.sat?.markPort(p)
  }
  setCompass(el: HTMLElement | null) {
    this.compass = el
  }

  /** Outline the user's country, show its ports and turn the whole earth to it. False when the country is not on the map. */
  focusCountry(code: string, ports: W3Port[]) {
    this.homeFit = null
    this.homeCc = ''
    this.ports = []
    const all = this.cShapes[code]
    if (!all || !all.length) return false
    // pieces with continuous longitudes, and their size on the map
    const pieces = all
      .map(r => {
        const pts: [number, number][] = []
        r.forEach((p, i) => {
          let x = p[0]
          if (i) {
            const prev = pts[i - 1][0]
            while (x - prev > 180) x -= 360
            while (prev - x > 180) x += 360
          }
          pts.push([x, p[1]])
        })
        let a = 0,
          cx = 0,
          cy = 0
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++)
          a += px(pts[j][0]) * pz(pts[i][1]) - px(pts[i][0]) * pz(pts[j][1])
        pts.forEach(p => {
          cx += p[0]
          cy += p[1]
        })
        return { pts, area: Math.abs(a / 2), cx: cx / pts.length, cy: cy / pts.length }
      })
      .sort((p, q) => q.area - p.area)
    this.ports = ports.slice().sort((p, q) => (p.rank || 9) - (q.rank || 9))
    // the biggest piece and the big pieces near it fill the view (no far islands or overseas parts)
    const big = pieces[0]
    const pts: [number, number][] = []
    pieces.forEach(pc => {
      if (pc !== big && (pc.area < big.area * 0.08 || Math.hypot(pc.cx - big.cx, pc.cy - big.cy) > 30)) return
      pc.pts.forEach(p => pts.push([p[1], p[0]]))
    })
    this.homeFit = pts
    this.homeCc = code
    this.sat?.setHome()
    import('@/infra/cache/mapcache').then(m => m.warmCountry(code, this.cShapes[code])).catch(() => {})
    this.sat?.showHome()
    return true
  }
  /** every country on the map, with its name in the given language, A to Z */
  countryList(lang: string) {
    const en: Record<string, string> = {}
    this.cLabels.forEach(c => {
      en[c.code] = c.en
    })
    const out = Object.keys(this.cShapes)
      .filter(c => /^[A-Z]{2}$/.test(c))
      .map(code => ({ code, name: countryName(code, en[code] || code, lang) }))
    let cmp: (a: string, b: string) => number
    try {
      cmp = new Intl.Collator(lang).compare
    } catch {
      cmp = (a, b) => a.localeCompare(b)
    }
    return out.sort((a, b) => cmp(a.name, b.name))
  }

  // camera commands go to the globe
  fitHome() {
    if (!this.homeFit || !this.sat) return false
    return this.sat.fitHome()
  }
  flyTo(lat: number, lon: number, dist?: number) {
    this.sat?.flyTo(lat, lon, dist)
  }
  fitPoints(pts: [number, number][], maxDist = 320, minDist = 22, pad = 1.2) {
    this.sat?.fitPoints(pts, maxDist, minDist, pad)
  }
  zoomBy(f: number) {
    this.sat?.zoomBy(f)
  }
  tiltBy(deg: number) {
    this.sat?.tiltBy(deg)
  }
  turnBy(deg: number) {
    this.sat?.turnBy(deg)
  }
  resetView() {
    this.sat?.resetView()
  }
}
