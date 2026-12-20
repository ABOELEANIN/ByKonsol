// My MAP 3D world: a stylised, game-like world map drawn with three.js (loaded from a CDN as window.THREE).
// Land shapes, country borders and country positions come from Natural Earth (world-atlas land-110m and countries-110m, public domain).
// Country names are shown in the page language by the browser (Intl.DisplayNames). All models are built here from simple shapes.
import { pinHtml, twinHtml } from './pins'

export type W3Kind = 'VESSEL' | 'FLIGHT' | 'TRUCK'
export type W3Carrier = {
  key: string
  kind: W3Kind
  name: string
  lat: number
  lon: number
  heading: number | null
  state: string | null
  leg: string | null
  progress: number | null
  route: [number, number, number][] | null
  count: number
  color: string
  active: boolean
  flow?: string
  flowColor?: string
  /** vessel type text (container, bulk, tanker, ro-ro), speed in km/h for smooth motion between updates */
  vtype?: string | null
  speed?: number | null
  /** status halo colour, ETA text for the tag, priority for stacking (delayed first) */
  ring?: string
  eta?: string
  pri?: number
}
/** S sea port, A airport (IATA code), D dry port, W inland waterway port, M multimodal terminal (UN/LOCODE) */
export type W3Port = {
  kind: 'S' | 'A' | 'D' | 'W' | 'M' | 'B'
  code: string
  name: string
  lat: number
  lon: number
  rank?: number
  nb?: { code?: string; cc: string; name?: string }
}
export type W3Place = {
  key: string
  kind: string
  name: string
  lat: number
  lon: number
  count: number
  color: string
  active: boolean
  ring?: string
  pri?: number
}
export type W3Pick = { type: 'carrier' | 'place'; key: string }
/** One shipment's cargo in the close-up: its colour, tag text and how many units (containers, ULDs, pallets) to draw. */
export type W3CargoItem = { ref: string; color: string; label: string; units: number; mode?: string }
/** What the close-up shows: one carrier or place and the cargo on it. Places use PORT, AIRPORT, CUSTOMS, FACTORY, OFFICE or WAREHOUSE. */
export type W3CloseUp = {
  type: 'carrier' | 'place'
  key: string
  kind: string
  name: string
  sub?: string
  state?: string | null
  cargo: W3CargoItem[]
  seed?: number
  vtype?: string | null
}
/** One item in a crowded spot, for the hover list. */
type W3Item = { type: 'carrier' | 'place'; key: string; kind: string; name: string; count: number; ring: string }

const THREE_JS = 'https://cdn.jsdelivr.net/npm/three@0.159.0/build/three.min.js'
const THREE_SRI = 'sha384-Lwojr+0fOVR25P8bdL6E0T2dv0q0ZT4Yy2Ia1dGOz6b5jLSzWZkdqlw0cKTQYKzT'
const LAND_JSON = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json'
const LAND_SRI = 'sha384-5oFOGoMd0tkagYW08lVco4uAi7XDEDBwBxOdeKx+SA1ihbsHiR/aFAJGretluTzG'
const COUNTRIES_JSON = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json'
const COUNTRIES_SRI = 'sha384-yOCJ+8ShBm8UDqtAVtAvxTDDf4gXo5edxl/YG0FmVC5OTmqVLl7utuVGBDEeZWHf'
/** ISO 3166 numeric id (as in world-atlas) + alpha-2 code, for the country names */
const ISO2 =
  '004AF 008AL 010AQ 012DZ 024AO 031AZ 032AR 036AU 040AT 044BS 050BD 051AM 056BE 064BT 068BO 070BA 072BW 076BR 084BZ 090SB 096BN 100BG 104MM 108BI 112BY 116KH 120CM 124CA 140CF 144LK 148TD 152CL 156CN 158TW 170CO 178CG 180CD 188CR 191HR 192CU 196CY 203CZ 204BJ 208DK 214DO 218EC 222SV 226GQ 231ET 232ER 233EE 238FK 242FJ 246FI 250FR 260TF 262DJ 266GA 268GE 270GM 275PS 276DE 288GH 300GR 304GL 320GT 324GN 328GY 332HT 340HN 348HU 352IS 356IN 360ID 364IR 368IQ 372IE 376IL 380IT 384CI 388JM 392JP 398KZ 400JO 404KE 408KP 410KR 414KW 417KG 418LA 422LB 426LS 428LV 430LR 434LY 440LT 442LU 450MG 454MW 458MY 466ML 478MR 484MX 496MN 498MD 499ME 504MA 508MZ 512OM 516NA 524NP 528NL 540NC 548VU 554NZ 558NI 562NE 566NG 578NO 586PK 591PA 598PG 600PY 604PE 608PH 616PL 620PT 624GW 626TL 630PR 634QA 642RO 643RU 646RW 682SA 686SN 688RS 694SL 703SK 704VN 705SI 706SO 710ZA 716ZW 724ES 728SS 729SD 732EH 740SR 748SZ 752SE 756CH 760SY 762TJ 764TH 768TG 780TT 784AE 788TN 792TR 795TM 800UG 804UA 807MK 818EG 826GB 834TZ 840US 854BF 858UY 860UZ 862VE 887YE 894ZM'

export function webglOk(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export function loadWorldLibs(): Promise<{ THREE: any; land: any; countries: any }> {
  const w = window as any
  if (w.__bykWorld) return w.__bykWorld
  const three: Promise<any> = w.THREE
    ? Promise.resolve(w.THREE)
    : true
      ? // @ts-ignore three ships no type file
        import(/* webpackChunkName: "three" */ 'three').then((m: any) => (w.THREE = m))
      : new Promise((resolve, reject) => {
          const s = document.createElement('script')
          s.src = THREE_JS
          s.integrity = THREE_SRI
          s.crossOrigin = 'anonymous'
          s.async = true
          s.onload = () => resolve(w.THREE)
          s.onerror = () => reject(new Error('3D library could not be loaded'))
          document.head.appendChild(s)
        })
  const land = fetch(LAND_JSON, { integrity: LAND_SRI, mode: 'cors' }).then(r => {
    if (!r.ok) throw new Error('World shapes could not be loaded')
    return r.json()
  })
  // borders and names are extra: the world still opens if they cannot be loaded
  const countries = fetch(COUNTRIES_JSON, { integrity: COUNTRIES_SRI, mode: 'cors' })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
  w.__bykWorld = Promise.all([three, land, countries]).then(a => ({ THREE: a[0], land: a[1], countries: a[2] }))
  w.__bykWorld.catch(() => {
    w.__bykWorld = null
  })
  return w.__bykWorld
}

// ---------- projection (Miller cylindrical, in degrees) ----------
const D2R = Math.PI / 180
const millerY = (lat: number) =>
  (1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * Math.max(-89.9, Math.min(89.9, lat)) * D2R))) / D2R
const YMAX = millerY(89.9)
/** world x/z for lon/lat (north is -z) */
const px = (lon: number) => lon
const pz = (lat: number) => -millerY(lat)

const LAND_TOP = 0.7
const FOV = 40
/** camera tilt limits: 15° is almost at the horizon, 86° looks straight down */
const PITCH_MIN = 15 * D2R
const PITCH_MAX = 86 * D2R
const PITCH_HOME = 52 * D2R

/** A stable small number for a key, so a carrier keeps the same look on the map and in its close-up. */
export function seedOf(key: string) {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0
  return Math.abs(h) % 997
}
function rnd(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// regions used to paint the land and to keep trees out of deserts and ice
const DESERTS: [number, number, number, number][] = [
  // lon, lat, radius lon, radius lat
  [8, 23, 22, 8],
  [28, 24, 10, 7],
  [45, 23, 12, 8],
  [58, 28, 8, 5],
  [65, 32, 6, 4],
  [103, 42, 13, 4],
  [84, 40, 8, 3],
  [132, -25, 12, 6],
  [20, -24, 5, 4],
  [-113, 33, 6, 4],
  [-70, -23, 2, 7],
  [-5, 19, 9, 5],
  [70, 27, 4, 3],
]

// ---------- small geometry helpers ----------
function part(T: any, g: any, color: string, m?: any) {
  const ng = g.index ? g.toNonIndexed() : g
  if (m) ng.applyMatrix4(m)
  const c = new T.Color(color)
  const n = ng.attributes.position.count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r
    col[i * 3 + 1] = c.g
    col[i * 3 + 2] = c.b
  }
  ng.setAttribute('color', new T.BufferAttribute(col, 3))
  ng.deleteAttribute('uv')
  return ng
}
function merge(T: any, parts: any[]) {
  let n = 0
  parts.forEach(p => {
    n += p.attributes.position.count
  })
  const pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    col = new Float32Array(n * 3)
  let o = 0
  parts.forEach(p => {
    pos.set(p.attributes.position.array, o * 3)
    if (p.attributes.normal) nor.set(p.attributes.normal.array, o * 3)
    col.set(p.attributes.color.array, o * 3)
    o += p.attributes.position.count
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.BufferAttribute(nor, 3))
  g.setAttribute('color', new T.BufferAttribute(col, 3))
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}
function M(T: any, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new T.Matrix4()
  m.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz))
  return m
}

// ---------- country landmarks (decoration): one small low-poly monument per country, sized with the zoom ----------
/** cc lon lat kind (one per country, at the landmark's place) */
const MONU = (
  'AF 64.52 34.40 minaret|AL 19.79 41.51 castle|AQ 166.67 -77.85 igloo|DZ 3.07 36.75 obelisk|AO 13.23 -8.82 spire|AZ 49.83 40.36 burj|AR -58.38 -34.60 obelisk|AU 151.21 -33.86 opera|AT 16.37 48.21 cathedral|BS -77.34 25.06 lighthouse|' +
  'BD 90.39 23.76 mosque|AM 44.51 40.18 statue|BE 4.34 50.89 atomium|BT 89.64 27.48 castle|BO -68.68 -16.55 gate|BA 17.81 43.34 bridge|BW 25.91 -24.65 statue|BR -43.21 -22.95 christ|BZ -89.14 17.09 step|SB 159.95 -9.43 hut|' +
  'BN 114.94 4.89 mosque|BG 23.33 42.70 onion|MM 96.15 16.80 stupa|BI 29.36 -3.38 obelisk|BY 26.47 53.45 castle|KH 103.87 13.41 step|CM 11.50 3.87 spire|CA -79.39 43.64 spire|CF 18.56 4.37 obelisk|LK 80.40 8.35 stupa|' +
  'TD 15.04 12.11 obelisk|CL -70.65 -33.45 moai|CN 116.57 40.43 wall|TW 121.56 25.03 burj|CO -77.58 0.80 cathedral|CG 15.28 -4.27 spire|CD 15.31 -4.32 statue|CR -84.08 9.93 cathedral|HR 18.11 42.64 castle|CU -82.36 23.14 capitol|' +
  'CY 32.93 34.67 castle|CZ 14.40 50.09 castle|BJ 2.10 6.36 statue|DK 12.59 55.69 statue|DO -69.88 18.47 lighthouse|EC -78.46 -0.00 obelisk|SV -89.19 13.70 statue|GQ 8.78 3.75 cathedral|ET 38.72 14.13 obelisk|ER 38.93 15.33 cathedral|' +
  'EE 24.75 59.44 castle|FK -57.86 -51.69 lighthouse|FJ 178.44 -18.14 hut|FI 24.95 60.17 cathedral|FR 2.29 48.86 eiffel|TF 70.22 -49.35 lighthouse|DJ 43.15 11.59 mosque|GA 9.45 0.39 cathedral|GE 44.62 42.66 cathedral|GM -16.58 13.45 arch|' +
  'PS 35.24 31.78 mosque|DE 13.38 52.52 gate|GH -0.19 5.55 arch|GR 23.73 37.97 temple|GL -51.72 64.18 lighthouse|GT -89.62 17.22 step|GN -13.70 9.51 mosque|GY -58.16 6.80 cathedral|HT -72.24 19.57 castle|HN -89.14 14.84 step|' +
  'HU 19.05 47.51 capitol|IS -21.93 64.14 cathedral|IN 78.04 27.18 taj|ID 110.20 -7.61 step|IR 51.34 35.70 arch|IQ 46.10 30.96 step|IE -7.89 52.52 castle|IL 35.23 31.77 castle|IT 12.49 41.89 colos|CI -5.29 6.81 capitol|' +
  'JM -76.79 18.00 lighthouse|JP 135.78 34.99 pagoda|KZ 71.43 51.13 spire|JO 35.44 30.32 temple|KE 36.82 -1.29 hut|KP 125.75 39.04 obelisk|KR 126.98 37.58 pagoda|KW 47.99 29.39 spire|KG 74.60 42.87 hut|LA 102.63 17.98 stupa|' +
  'LB 36.20 34.01 temple|LS 27.48 -29.31 hut|LV 24.11 56.95 obelisk|LR -10.80 6.30 obelisk|LY 14.29 32.64 temple|LT 25.29 54.69 castle|LU 6.13 49.61 castle|MG 44.42 -20.25 baobab|MW 33.79 -13.96 obelisk|MY 101.71 3.16 twin|' +
  'ML -4.56 13.91 mud|MR -15.98 18.09 mosque|MX -98.84 19.69 step|MN 107.53 47.81 statue|MD 28.83 47.02 arch|ME 18.77 42.42 castle|MA -7.63 33.61 minaret|MZ 32.57 -25.97 cathedral|OM 58.39 23.58 mosque|NA 15.29 -24.73 baobab|' +
  'NP 85.36 27.72 stupa|NL 4.64 51.88 windmill|NC 166.44 -22.27 hut|VU 168.32 -17.73 hut|NZ 174.76 -36.85 spire|NI -86.27 12.13 cathedral|NE 7.99 16.97 mud|NG 7.49 9.06 mosque|NO 10.75 59.91 cathedral|PK 73.04 33.73 mosque4|' +
  'PA -79.92 9.08 bridge|PG 147.18 -9.44 hut|PY -57.63 -25.28 capitol|PE -72.55 -13.16 step|PH 120.98 14.59 cathedral|PL 19.94 50.05 castle|PT -9.22 38.69 castle|GW -15.60 11.86 obelisk|TL 125.61 -8.52 statue|PR -66.12 18.47 castle|' +
  'QA 51.53 25.29 burj|RO 25.37 45.52 castle|RU 37.62 55.75 onion|RW 30.06 -1.95 hut|SA 39.83 21.42 clock|SN -17.49 14.72 statue|RS 20.47 44.80 capitol|SL -13.23 8.48 baobab|SK 17.10 48.14 castle|VN 105.83 21.04 pagoda|' +
  'SI 14.09 46.36 castle|SO 45.34 2.04 mosque|ZA 18.47 -34.35 lighthouse|ZW 30.93 -20.27 castle|ES 2.17 41.40 cathedral|SS 31.58 4.85 obelisk|SD 33.75 16.94 pyr|EH -13.20 27.15 castle|SR -55.17 5.83 cathedral|SZ 31.13 -26.32 hut|' +
  'SE 18.07 59.33 clock|CH 7.45 46.95 clock|SY 36.29 34.76 castle|TJ 68.79 38.58 statue|TH 100.49 13.74 stupa|TG 1.22 6.13 obelisk|TT -61.51 10.65 cathedral|AE 55.27 25.20 burj|TN 10.71 35.30 colos|TR 28.98 41.01 mosque4|' +
  'TM 58.38 37.95 spire|UG 32.58 0.32 hut|UA 30.56 50.43 statue|MK 21.43 42.00 arch|EG 31.13 29.98 pyr|GB -0.12 51.50 clock|TZ 37.35 -3.07 baobab|US -74.04 40.69 liberty|BF -4.29 11.18 mud|UY -56.16 -34.91 clock|' +
  'UZ 66.98 39.65 mosque|VE -66.90 10.50 capitol|YE 44.21 15.35 mud|ZM 28.28 -15.42 statue|XK 21.16 42.66 cathedral'
)
  .split('|')
  .map(s => s.split(' '))
  .map(a => ({ cc: a[0], lon: +a[1], lat: +a[2], kind: a[3] }))
/** One monument kind as a coloured geometry, about 1 unit tall, standing on y = 0. */
function monuKit(T: any, kind: string) {
  const P: any[] = []
  const B = (w: number, h: number, d: number, c: string, x = 0, y = 0, z = 0, ry = 0) =>
    P.push(part(T, new T.BoxGeometry(w, h, d), c, M(T, x, y + h / 2, z, 0, ry)))
  const Cy = (rt: number, rb: number, h: number, c: string, x = 0, y = 0, z = 0, seg = 12) =>
    P.push(part(T, new T.CylinderGeometry(rt, rb, h, seg), c, M(T, x, y + h / 2, z)))
  const Co = (r: number, h: number, c: string, x = 0, y = 0, z = 0, seg = 12, ry = 0) =>
    P.push(part(T, new T.ConeGeometry(r, h, seg), c, M(T, x, y + h / 2, z, 0, ry)))
  const Sp = (r: number, c: string, x = 0, y = 0, z = 0, sy = 1) =>
    P.push(part(T, new T.SphereGeometry(r, 12, 8), c, M(T, x, y, z, 0, 0, 0, 1, sy, 1)))
  const Dm = (r: number, c: string, x = 0, y = 0, z = 0, sy = 1) =>
    P.push(part(T, new T.SphereGeometry(r, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), c, M(T, x, y, z, 0, 0, 0, 1, sy, 1)))
  const Q = Math.PI / 4
  switch (kind) {
    case 'pyr':
      Co(0.5, 0.6, '#E9C46A', 0, 0, 0, 4, Q)
      Co(0.38, 0.46, '#E0B957', 0.62, 0, 0.32, 4, Q)
      Co(0.24, 0.3, '#D9AE4A', 1.0, 0, 0.6, 4, Q)
      break
    case 'step':
      ;[0.8, 0.64, 0.48, 0.32].forEach((w, i) => B(w, 0.13, w, i % 2 ? '#BFA37A' : '#C9B28A', 0, i * 0.13))
      B(0.18, 0.16, 0.18, '#8B6B4A', 0, 0.52)
      break
    case 'eiffel':
      Co(0.34, 1.0, '#8B5E3C', 0, 0, 0, 4, Q)
      B(0.4, 0.04, 0.4, '#6B4A2E', 0, 0.2)
      B(0.24, 0.03, 0.24, '#6B4A2E', 0, 0.5)
      Cy(0.008, 0.008, 0.12, '#6B4A2E', 0, 0.98)
      break
    case 'spire':
      B(0.3, 0.06, 0.3, '#94A3B8')
      Cy(0.03, 0.07, 1.0, '#CBD5E1', 0, 0.06)
      Sp(0.09, '#E2E8F0', 0, 0.72)
      Cy(0.008, 0.02, 0.25, '#94A3B8', 0, 1.0)
      break
    case 'twin':
      ;[-0.13, 0.13].forEach(x => {
        Cy(0.06, 0.09, 0.9, '#CBD5E1', x, 0, 0, 8)
        Co(0.05, 0.12, '#E2E8F0', x, 0.9, 0, 8)
        Cy(0.006, 0.006, 0.12, '#94A3B8', x, 1.0)
      })
      B(0.2, 0.03, 0.05, '#94A3B8', 0, 0.42)
      break
    case 'burj':
      Cy(0.13, 0.15, 0.35, '#CBD5E1', 0, 0, 0, 6)
      Cy(0.09, 0.12, 0.3, '#D9E2EC', 0, 0.35, 0, 6)
      Cy(0.05, 0.08, 0.25, '#E2E8F0', 0, 0.65, 0, 6)
      Cy(0.008, 0.04, 0.3, '#CBD5E1', 0, 0.9, 0, 6)
      break
    case 'taj':
    case 'mosque4': {
      const w = kind === 'taj' ? '#F8FAFC' : '#E7E5E4',
        d = kind === 'taj' ? '#F1F5F9' : '#94A3B8'
      B(0.8, 0.06, 0.8, '#E2E8F0')
      B(0.42, 0.3, 0.42, w, 0, 0.06)
      Cy(0.12, 0.12, 0.06, w, 0, 0.36)
      Dm(0.17, d, 0, 0.42, 0, 1.4)
      Co(0.02, 0.1, '#EAB308', 0, 0.64)
      ;[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].forEach(([a, b]) => {
        Cy(0.025, 0.032, 0.55, w, a * 0.33, 0.06, b * 0.33, 8)
        Co(0.035, 0.08, d, a * 0.33, 0.61, b * 0.33, 8)
      })
      break
    }
    case 'mosque':
      B(0.48, 0.22, 0.48, '#E7E5E4')
      Cy(0.16, 0.16, 0.04, '#E7E5E4', 0, 0.22)
      Dm(0.19, '#0F766E', 0, 0.26, 0, 1.2)
      Co(0.015, 0.1, '#EAB308', 0, 0.48)
      ;[-0.32, 0.32].forEach(x => {
        Cy(0.03, 0.036, 0.62, '#F5F5F4', x, 0, 0.2, 8)
        Co(0.04, 0.12, '#0F766E', x, 0.62, 0.2, 8)
      })
      break
    case 'minaret':
      B(0.6, 0.14, 0.4, '#E7D7B9', 0.12, 0, 0)
      B(0.17, 0.85, 0.17, '#E7D7B9', -0.2, 0, 0)
      B(0.12, 0.1, 0.12, '#D6C7A1', -0.2, 0.85)
      Co(0.05, 0.1, '#15803D', -0.2, 0.95, 0, 8)
      break
    case 'onion':
      B(0.62, 0.1, 0.62, '#B45309')
      Cy(0.09, 0.1, 0.55, '#B91C1C', 0, 0.1)
      Sp(0.11, '#16A34A', 0, 0.72, 0, 1.25)
      Co(0.03, 0.14, '#EAB308', 0, 0.82)
      ;[
        ['#F59E0B', -1, -1],
        ['#0EA5E9', 1, -1],
        ['#16A34A', -1, 1],
        ['#DC2626', 1, 1],
      ].forEach(([c, a, b]) => {
        Cy(0.06, 0.065, 0.32, a === b ? '#DC2626' : '#F8FAFC', (a as number) * 0.2, 0.1, (b as number) * 0.2)
        Sp(0.075, c as string, (a as number) * 0.2, 0.47, (b as number) * 0.2, 1.3)
      })
      break
    case 'liberty':
      B(0.34, 0.3, 0.34, '#D6C7A1')
      B(0.22, 0.14, 0.22, '#C8B68E', 0, 0.3)
      Cy(0.06, 0.1, 0.36, '#5EAD9B', 0, 0.44)
      Sp(0.05, '#5EAD9B', 0, 0.85)
      Cy(0.015, 0.015, 0.18, '#5EAD9B', 0.07, 0.8)
      Co(0.03, 0.06, '#EAB308', 0.07, 0.98, 0, 8)
      break
    case 'christ':
      B(0.22, 0.28, 0.22, '#CBD5E1')
      Cy(0.05, 0.09, 0.45, '#F1F5F9', 0, 0.28)
      B(0.56, 0.05, 0.06, '#F1F5F9', 0, 0.62)
      Sp(0.045, '#F1F5F9', 0, 0.79)
      break
    case 'statue':
      B(0.26, 0.3, 0.26, '#94A3B8')
      Cy(0.05, 0.08, 0.4, '#A16207', 0, 0.3)
      Sp(0.045, '#A16207', 0, 0.75)
      P.push(part(T, new T.CylinderGeometry(0.014, 0.014, 0.22, 6), '#A16207', M(T, 0.08, 0.72, 0, 0, 0, -0.5)))
      break
    case 'gate':
      B(0.82, 0.05, 0.24, '#D6C7A1')
      for (let i = 0; i < 6; i++) Cy(0.028, 0.028, 0.42, '#E7D7B9', -0.32 + i * 0.128, 0.05, 0, 8)
      B(0.8, 0.12, 0.22, '#E7D7B9', 0, 0.47)
      B(0.16, 0.1, 0.08, '#5EAD9B', 0, 0.59)
      break
    case 'colos':
      P.push(
        part(
          T,
          new T.CylinderGeometry(0.46, 0.46, 0.34, 28, 1, true),
          '#D6B98C',
          M(T, 0, 0.17, 0, 0, 0, 0, 1, 1, 0.78),
        ),
      )
      P.push(
        part(
          T,
          new T.CylinderGeometry(0.36, 0.36, 0.28, 28, 1, true),
          '#C9A877',
          M(T, 0, 0.14, 0, 0, 0, 0, 1, 1, 0.74),
        ),
      )
      P.push(part(T, new T.RingGeometry(0.36, 0.46, 28), '#BFA071', M(T, 0, 0.34, 0, -Math.PI / 2, 0, 0, 1, 1, 1)))
      Cy(0.36, 0.36, 0.02, '#E9D5A6', 0, 0, 0, 28)
      break
    case 'temple':
      B(0.84, 0.08, 0.48, '#E7E0D0')
      for (let i = 0; i < 7; i++)
        for (const z of [-0.18, 0.18]) Cy(0.026, 0.026, 0.32, '#F5F0E6', -0.36 + i * 0.12, 0.08, z, 8)
      B(0.82, 0.06, 0.46, '#F5F0E6', 0, 0.4)
      P.push(
        part(T, new T.CylinderGeometry(0.27, 0.27, 0.82, 3), '#E7E0D0', M(T, 0, 0.53, 0, 0, 0, Math.PI / 2, 1, 0.4, 1)),
      )
      break
    case 'pagoda':
      for (let i = 0; i < 5; i++) {
        const w = 0.34 - i * 0.05,
          y = i * 0.17
        B(w, 0.12, w, '#B91C1C', 0, y)
        Co(w * 0.95 + 0.08, 0.07, '#334155', 0, y + 0.12, 0, 4, Q)
      }
      Cy(0.01, 0.01, 0.18, '#EAB308', 0, 0.9)
      break
    case 'stupa':
      B(0.62, 0.1, 0.62, '#F5F0E6')
      B(0.46, 0.08, 0.46, '#F5F0E6', 0, 0.1)
      Dm(0.22, '#EAB308', 0, 0.18, 0, 1.1)
      Co(0.11, 0.6, '#EAB308', 0, 0.38)
      break
    case 'clock':
      B(0.5, 0.26, 0.26, '#C8A96A', 0.28, 0)
      B(0.2, 0.68, 0.2, '#C8A96A')
      B(0.23, 0.16, 0.23, '#E8D7A8', 0, 0.68)
      Co(0.15, 0.3, '#334155', 0, 0.84, 0, 4, Q)
      break
    case 'castle':
      B(0.56, 0.24, 0.56, '#A8A29E')
      ;[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].forEach(([a, b]) => {
        Cy(0.08, 0.08, 0.38, '#A8A29E', a * 0.28, 0, b * 0.28, 10)
        Co(0.1, 0.16, '#B91C1C', a * 0.28, 0.38, b * 0.28, 10)
      })
      B(0.2, 0.5, 0.2, '#D6D3D1')
      Co(0.15, 0.22, '#1E3A8A', 0, 0.5, 0, 4, Q)
      break
    case 'wall': {
      const pts = [
        [-0.7, 0.12],
        [-0.3, -0.1],
        [0.08, 0.12],
        [0.45, -0.06],
        [0.75, 0.16],
      ]
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, z1] = pts[i],
          [x2, z2] = pts[i + 1]
        B(
          Math.hypot(x2 - x1, z2 - z1),
          0.13,
          0.08,
          '#A8A29E',
          (x1 + x2) / 2,
          0,
          (z1 + z2) / 2,
          -Math.atan2(z2 - z1, x2 - x1),
        )
      }
      pts.forEach(([x, z]) => {
        B(0.13, 0.24, 0.13, '#8F8A84', x, 0, z)
        Co(0.11, 0.08, '#57534E', x, 0.24, z, 4, Q)
      })
      break
    }
    case 'opera':
      B(0.86, 0.06, 0.42, '#E7D7B9')
      ;[
        [0.3, 0.3],
        [0.08, 0.26],
        [-0.14, 0.21],
        [-0.32, 0.15],
      ].forEach(([x, r]) =>
        P.push(
          part(
            T,
            new T.SphereGeometry(r, 12, 6, 0, Math.PI, 0, Math.PI / 2),
            '#F8FAFC',
            M(T, x, 0.06, 0, 0, Math.PI / 2, 0, 0.55, 1.7, 1),
          ),
        ),
      )
      break
    case 'windmill':
      Cy(0.1, 0.16, 0.46, '#7C2D12', 0, 0, 0, 8)
      Co(0.13, 0.14, '#334155', 0, 0.46, 0, 8)
      for (let i = 0; i < 4; i++)
        P.push(
          part(
            T,
            new T.BoxGeometry(0.06, 0.4, 0.01),
            '#F8FAFC',
            M(
              T,
              Math.sin((i * Math.PI) / 2 + 0.4) * 0.2,
              0.5 + Math.cos((i * Math.PI) / 2 + 0.4) * 0.2,
              0.15,
              0,
              0,
              -((i * Math.PI) / 2 + 0.4),
            ),
          ),
        )
      break
    case 'cathedral':
      B(0.5, 0.26, 0.26, '#D6C7A1', 0.06)
      P.push(
        part(
          T,
          new T.CylinderGeometry(0.15, 0.15, 0.5, 3),
          '#7C6A55',
          M(T, 0.06, 0.3, 0, 0, 0, Math.PI / 2, 1, 0.5, 1),
        ),
      )
      ;[-0.07, 0.07].forEach(z => {
        B(0.1, 0.46, 0.1, '#D6C7A1', -0.24, 0, z)
        Co(0.075, 0.28, '#7C6A55', -0.24, 0.46, z, 4, Q)
      })
      Co(0.04, 0.24, '#7C6A55', 0.12, 0.3, 0, 4, Q)
      break
    case 'moai':
      B(0.7, 0.06, 0.2, '#78716C')
      ;[-0.22, 0, 0.22].forEach(x => {
        B(0.12, 0.38, 0.1, '#57534E', x, 0.06)
        B(0.13, 0.06, 0.12, '#9A3412', x, 0.44)
      })
      break
    case 'obelisk':
      B(0.32, 0.06, 0.32, '#A8A29E')
      B(0.12, 0.72, 0.12, '#E7E5E4', 0, 0.06)
      Co(0.085, 0.12, '#D6D3D1', 0, 0.78, 0, 4, Q)
      break
    case 'arch':
      ;[-0.2, 0.2].forEach(x => B(0.18, 0.5, 0.24, '#E7D7B9', x))
      B(0.6, 0.2, 0.26, '#E7D7B9', 0, 0.5)
      break
    case 'capitol':
      B(0.72, 0.26, 0.36, '#F1F5F9')
      Cy(0.13, 0.13, 0.14, '#E2E8F0', 0, 0.26)
      Dm(0.15, '#94A3B8', 0, 0.4, 0, 1.25)
      Cy(0.01, 0.01, 0.1, '#EAB308', 0, 0.58)
      break
    case 'lighthouse':
      B(0.3, 0.06, 0.3, '#94A3B8')
      ;['#F8FAFC', '#B91C1C', '#F8FAFC'].forEach((c, i) =>
        Cy(0.1 - i * 0.012 - 0.012, 0.11 - i * 0.012, 0.2, c, 0, 0.06 + i * 0.2),
      )
      Cy(0.07, 0.07, 0.08, '#FDE68A', 0, 0.66)
      Co(0.09, 0.1, '#B91C1C', 0, 0.74)
      break
    case 'hut':
      Cy(0.2, 0.2, 0.18, '#B45309', 0, 0, 0, 10)
      Co(0.28, 0.28, '#A16207', 0, 0.18, 0, 10)
      Cy(0.13, 0.13, 0.12, '#B45309', 0.34, 0, 0.12, 10)
      Co(0.19, 0.2, '#A16207', 0.34, 0.12, 0.12, 10)
      break
    case 'igloo':
      Dm(0.3, '#F8FAFC')
      P.push(
        part(
          T,
          new T.CylinderGeometry(0.1, 0.1, 0.16, 10, 1, false, 0, Math.PI),
          '#E2E8F0',
          M(T, 0, 0, 0.3, Math.PI / 2, 0, 0),
        ),
      )
      break
    case 'atomium':
      Cy(0.02, 0.02, 0.4, '#94A3B8')
      Sp(0.075, '#CBD5E1', 0, 0.58)
      for (const a of [-1, 1])
        for (const b of [-1, 1]) for (const c of [-1, 1]) Sp(0.065, '#CBD5E1', a * 0.17, 0.58 + b * 0.24, c * 0.17)
      break
    case 'bridge':
      P.push(part(T, new T.TorusGeometry(0.32, 0.045, 6, 18, Math.PI), '#D6D3D1', M(T, 0, 0.02, 0)))
      ;[-0.42, 0.42].forEach(x => B(0.16, 0.42, 0.16, '#A8A29E', x))
      break
    case 'baobab':
      ;[
        [0, 0, 1],
        [0.34, 0.14, 0.75],
      ].forEach(([x, z, s]) => {
        Cy(0.09 * s, 0.15 * s, 0.55 * s, '#8B6B4A', x, 0, z, 8)
        for (let i = 0; i < 5; i++)
          Sp(0.08 * s, '#4D7C0F', x + Math.cos(i * 1.26) * 0.12 * s, 0.6 * s, z + Math.sin(i * 1.26) * 0.12 * s, 0.6)
      })
      break
    case 'mud':
      B(0.58, 0.28, 0.4, '#B07A4A')
      ;[-0.2, 0, 0.2].forEach(x => {
        B(0.1, 0.46, 0.1, '#A26B3C', x, 0, 0.2)
        Co(0.05, 0.08, '#A26B3C', x, 0.46, 0.2, 4, Q)
      })
      break
    default:
      return null
  }
  return merge(T, P)
}

// ---------- models (forward is -z, ground / waterline at y = 0) ----------
// Each model is built from parts sorted by material: painted surfaces, metal, glass and rubber.
// Parts keep their own normals, so round parts shade smoothly and flat parts keep crisp edges.
type MK = 'paint' | 'metal' | 'glass' | 'dark' | 'shell'
const MKS: MK[] = ['paint', 'metal', 'glass', 'dark', 'shell']
class Kit {
  T: any
  parts: Record<string, any[]> = {}
  constructor(T: any) {
    this.T = T
  }
  add(g: any, color: string, m?: any, k: MK = 'paint') {
    if (!this.parts[k]) this.parts[k] = []
    this.parts[k].push(part(this.T, g, color, m))
    return this
  }
  /** Same as add, with each vertex coloured by fn(x, y, z) after placing it. */
  paint(g: any, m: any, fn: (x: number, y: number, z: number) => string, k: MK = 'paint') {
    const p = part(this.T, g, '#FFFFFF', m)
    const pos = p.attributes.position,
      col = p.attributes.color
    const cache: Record<string, any> = {}
    for (let i = 0; i < pos.count; i++) {
      const s = fn(pos.getX(i), pos.getY(i), pos.getZ(i))
      const c = cache[s] || (cache[s] = new this.T.Color(s))
      col.setXYZ(i, c.r, c.g, c.b)
    }
    if (!this.parts[k]) this.parts[k] = []
    this.parts[k].push(p)
    return this
  }
  build() {
    const out: Record<string, any> = {}
    MKS.forEach(k => {
      if (this.parts[k] && this.parts[k].length) out[k] = mergeKeep(this.T, this.parts[k])
    })
    return out
  }
}
function mergeKeep(T: any, parts: any[]) {
  let n = 0
  parts.forEach(p => {
    n += p.attributes.position.count
  })
  const pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    col = new Float32Array(n * 3)
  let o = 0
  parts.forEach(p => {
    if (!p.attributes.normal) p.computeVertexNormals()
    pos.set(p.attributes.position.array, o * 3)
    nor.set(p.attributes.normal.array, o * 3)
    col.set(p.attributes.color.array, o * 3)
    o += p.attributes.position.count
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.BufferAttribute(nor, 3))
  g.setAttribute('color', new T.BufferAttribute(col, 3))
  g.computeBoundingSphere()
  return g
}
/** A flat outline (x, -z) lifted into a solid of height h whose base is at y = y0. */
function slab(T: any, pts: [number, number][], h: number, bevel = 0, curve = 8) {
  const s = new T.Shape()
  pts.forEach((p, i) => {
    if (i === 0) s.moveTo(p[0], p[1])
    else s.lineTo(p[0], p[1])
  })
  const g = new T.ExtrudeGeometry(s, {
    depth: h,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: curve,
  })
  g.rotateX(-Math.PI / 2)
  return g
}
/** A profile (z, y) pushed sideways into a thin plate of thickness t centred on x = 0. */
function plate(T: any, pts: [number, number][], t: number, bevel = 0) {
  const s = new T.Shape()
  pts.forEach((p, i) => {
    if (i === 0) s.moveTo(-p[0], p[1])
    else s.lineTo(-p[0], p[1])
  })
  const g = new T.ExtrudeGeometry(s, {
    depth: t,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  })
  g.translate(0, 0, -t / 2)
  g.rotateY(Math.PI / 2)
  return g
}
function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)))
  const r = ch(n >> 16),
    g = ch((n >> 8) & 255),
    b = ch(n & 255)
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)
}

const BOX_COLORS = [
  '#2F5F8A',
  '#A63A2B',
  '#2E6B4F',
  '#C29A2E',
  '#7D848C',
  '#D8D3C4',
  '#C8682A',
  '#4F4A7A',
  '#3F7FA6',
  '#8C2F39',
]
const HULLS = [
  ['#1F2F46', '#7A2A22'],
  ['#22262B', '#8A2E24'],
  ['#2B3B2E', '#6E2B26'],
  ['#5A1F1F', '#3A3F45'],
]
/** Vessel type from AIS-style text: container, bulk / general cargo, tanker or ro-ro. */
function vesselType(t?: string | null): 'CONTAINER' | 'BULK' | 'TANKER' | 'RORO' {
  const x = (t || '').toLowerCase()
  if (/tank|lng|lpg|oil|chemical/.test(x)) return 'TANKER'
  if (/ro-?ro|vehicle|car carrier|pctc/.test(x)) return 'RORO'
  if (/bulk|general|cargo ship|multi/.test(x) && !/container/.test(x)) return 'BULK'
  return 'CONTAINER'
}
function shipKit(T: any, seed: number, type: string = 'CONTAINER') {
  const k = new Kit(T),
    r = rnd(seed)
  const hull = HULLS[seed % HULLS.length]
  // hull outline: flat transom aft (+z), parallel midbody, fine bow (-z)
  const w = 0.42
  const outline = (sc: number): [number, number][] => {
    const o: [number, number][] = [
      [-w * sc * 0.86, -1.24],
      [w * sc * 0.86, -1.24],
      [w * sc, -1.0],
      [w * sc, 0.45],
    ]
    for (let i = 1; i <= 8; i++) {
      const t = i / 8
      o.push([w * sc * Math.cos((t * Math.PI) / 2) ** 0.9, 0.45 + (1.38 - 0.45) * Math.sin((t * Math.PI) / 2)])
    }
    for (let i = 7; i >= 1; i--) {
      const t = i / 8
      o.push([-w * sc * Math.cos((t * Math.PI) / 2) ** 0.9, 0.45 + (1.38 - 0.45) * Math.sin((t * Math.PI) / 2)])
    }
    o.push([-w * sc, 0.45], [-w * sc, -1.0])
    return o
  }
  const tankerHull = type === 'TANKER' ? ['#1E2A36', '#8E2B22'] : type === 'RORO' ? ['#E9ECEF', '#26425F'] : hull
  k.add(slab(T, outline(0.9), 0.13, 0.02), tankerHull[1], M(T, 0, -0.07, 0))
  k.add(slab(T, outline(0.985), 0.015), '#F1F1EE', M(T, 0, 0.075, 0))
  k.add(slab(T, outline(1), 0.25, 0.015), tankerHull[0], M(T, 0, 0.09, 0))
  k.add(
    slab(T, outline(0.95), 0.012),
    type === 'TANKER' ? '#7C4A3A' : type === 'BULK' ? '#6F7A6A' : '#8E9499',
    M(T, 0, 0.35, 0),
  )
  // forecastle and bulwark at the bow
  k.add(
    slab(
      T,
      [
        [-0.38, 0.75],
        [0.38, 0.75],
        [0.3, 1.15],
        [0, 1.37],
        [-0.3, 1.15],
      ],
      0.06,
    ),
    tankerHull[0],
    M(T, 0, 0.35, 0),
  )
  k.add(new T.CylinderGeometry(0.01, 0.012, 0.26, 6), '#E8E8E8', M(T, 0, 0.54, -1.1), 'metal')
  // anchors and hawse pipes on both bows
  ;[-1, 1].forEach(sd =>
    k.add(new T.BoxGeometry(0.01, 0.05, 0.04), '#2A2E33', M(T, sd * 0.31, 0.26, -1.08, 0, sd * 0.35, 0), 'metal'),
  )
  const slots: number[][] = []
  if (type === 'BULK') {
    // five big hatch covers with coamings, deck cranes between them
    const hc = seed % 2 ? '#2E6B4F' : '#7A2A22'
    for (let i = 0; i < 5; i++) {
      const z = -0.86 + i * 0.36
      k.add(new T.BoxGeometry(0.64, 0.07, 0.28), '#5F676E', M(T, 0, 0.395, z))
      k.add(new T.BoxGeometry(0.6, 0.06, 0.26), hc, M(T, 0, 0.455, z))
      k.add(new T.BoxGeometry(0.006, 0.06, 0.26), shade(hc, 0.7), M(T, 0, 0.456, z))
      ;[-0.2, 0, 0.2].forEach((x, j) => slots.push([x, 0.54, z, i, j]))
      if (i < 4) {
        const cz = z + 0.18
        k.add(new T.CylinderGeometry(0.035, 0.04, 0.22, 12), '#E3C04A', M(T, 0.24, 0.47, cz), 'metal')
        k.add(new T.BoxGeometry(0.06, 0.06, 0.07), '#E3C04A', M(T, 0.24, 0.6, cz), 'metal')
        k.add(new T.BoxGeometry(0.025, 0.025, 0.46), '#E3C04A', M(T, 0.22, 0.7, cz - 0.17, -0.45, 0, 0), 'metal')
        k.add(new T.CylinderGeometry(0.004, 0.004, 0.2, 4), '#2A2E33', M(T, 0.22, 0.7, cz - 0.38), 'metal')
      }
    }
  } else if (type === 'TANKER') {
    // flat deck with a pipe rack along the centre line, catwalk, manifold and hose crane midships
    k.add(new T.BoxGeometry(0.06, 0.02, 2.0), '#C9CDD1', M(T, 0, 0.42, -0.08), 'metal')
    for (let i = 0; i < 4; i++)
      k.add(
        new T.CylinderGeometry(0.012, 0.012, 2.0, 8),
        i % 2 ? '#B7BCC2' : '#D7DADD',
        M(T, -0.09 + i * 0.06, 0.39, -0.08, Math.PI / 2),
        'metal',
      )
    for (let i = 0; i < 9; i++)
      k.add(new T.BoxGeometry(0.24, 0.05, 0.01), '#9AA3AB', M(T, 0, 0.385, -1.0 + i * 0.23), 'metal')
    k.add(new T.BoxGeometry(0.7, 0.05, 0.08), '#C9CDD1', M(T, 0, 0.395, -0.05), 'metal')
    ;[-1, 1].forEach(sd => {
      for (let i = 0; i < 3; i++)
        k.add(
          new T.CylinderGeometry(0.014, 0.014, 0.1, 8),
          '#E07A1F',
          M(T, sd * (0.18 + i * 0.05), 0.43, -0.05),
          'metal',
        )
      // tank domes and vents on both sides of the rack
      for (let i = 0; i < 6; i++) {
        k.add(
          new T.CylinderGeometry(0.03, 0.03, 0.03, 10),
          '#B7BCC2',
          M(T, sd * 0.22, 0.375, -0.92 + i * 0.32),
          'metal',
        )
        slots.push([sd * 0.24, 0.43, -0.82 + i * 0.3, i, sd < 0 ? 0 : 1])
      }
    })
    k.add(new T.CylinderGeometry(0.02, 0.025, 0.3, 8), '#E3C04A', M(T, 0.3, 0.52, 0.12), 'metal')
    k.add(new T.BoxGeometry(0.02, 0.02, 0.36), '#E3C04A', M(T, 0.18, 0.66, 0.05, 0.3, 0.6, 0), 'metal')
  } else if (type === 'RORO') {
    // tall box hull for vehicle decks, rounded bow, stern ramp; bridge forward
    k.add(new T.BoxGeometry(0.8, 0.5, 1.9), '#F2F4F5', M(T, 0, 0.6, 0.22))
    k.add(
      new T.CylinderGeometry(0.4, 0.4, 0.5, 20, 1, false, Math.PI / 2, Math.PI),
      '#F2F4F5',
      M(T, 0, 0.6, -0.73, 0, 0, 0, 1, 1, 0.6),
    )
    k.add(new T.BoxGeometry(0.805, 0.04, 1.905), '#26425F', M(T, 0, 0.4, 0.22))
    for (let d = 0; d < 3; d++)
      [-1, 1].forEach(sd =>
        k.add(new T.BoxGeometry(0.004, 0.025, 1.6), '#1C2733', M(T, sd * 0.402, 0.52 + d * 0.12, 0.25), 'glass'),
      )
    k.add(new T.BoxGeometry(0.62, 0.025, 0.02), '#5F676E', M(T, 0, 0.62, 1.18), 'metal')
    k.add(new T.BoxGeometry(0.6, 0.012, 0.3), '#5F676E', M(T, 0, 0.5, 1.3, 0.9, 0, 0), 'metal')
    k.add(new T.BoxGeometry(0.66, 0.12, 0.26), '#F2F4F5', M(T, 0, 0.91, -0.55))
    k.add(new T.BoxGeometry(0.64, 0.05, 0.005), '#16212C', M(T, 0, 0.93, -0.683), 'glass')
    k.add(new T.BoxGeometry(0.86, 0.015, 0.22), '#D9DCDD', M(T, 0, 0.975, -0.55))
    k.add(new T.CylinderGeometry(0.008, 0.01, 0.2, 6), '#D0D3D6', M(T, 0, 1.08, -0.5), 'metal')
    ;[-0.12, 0.12].forEach(x => {
      k.add(new T.BoxGeometry(0.08, 0.22, 0.14), '#F2F4F5', M(T, x, 0.96, 0.85))
      k.add(new T.BoxGeometry(0.082, 0.05, 0.142), seed % 2 ? '#1F5FA8' : '#C0392B', M(T, x, 1.03, 0.85))
    })
    for (let i = 0; i < 6; i++) [-0.18, 0, 0.18].forEach((x, j) => slots.push([x, 0.89, -0.25 + i * 0.2, i, j]))
    ;[-1, 1].forEach(sd =>
      k.add(new T.CapsuleGeometry(0.035, 0.12, 4, 10), '#F26B1D', M(T, sd * 0.42, 0.78, 0.6, Math.PI / 2)),
    )
    k.add(new T.BoxGeometry(0.7, 0.04, 0.1), '#5F676E', M(T, 0, 0.37, 1.2))
    const ro = k.build()
    ro.slots = slots.map(s => [s[0], s[1], s[2]])
    return ro
  } else {
    // hatch covers and containers
    const bays = 6,
      cols = 6
    for (let i = 0; i < bays; i++) {
      const z = -0.82 + i * 0.27
      k.add(new T.BoxGeometry(0.8, 0.035, 0.25), '#5F676E', M(T, 0, 0.375, z))
      const maxT = i === 0 ? 2 : 2 + Math.floor(r() * 3)
      for (let j = 0; j < cols; j++) {
        const x = -0.335 + j * 0.134
        const tiers = Math.max(1, maxT - (j === 0 || j === cols - 1 ? Math.floor(r() * 2) : 0))
        slots.push([x, 0.445 + (tiers - 1) * 0.104, z, i, j])
        for (let t = 0; t < tiers; t++) {
          const base = BOX_COLORS[Math.floor(r() * BOX_COLORS.length)]
          const c = shade(base, 0.88 + r() * 0.2)
          k.add(new T.BoxGeometry(0.126, 0.1, 0.244), c, M(T, x, 0.445 + t * 0.104, z))
          // corrugated doors / end frames give each box an edge
          k.add(new T.BoxGeometry(0.128, 0.102, 0.012), shade(c, 0.72), M(T, x, 0.445 + t * 0.104, z + 0.118))
        }
      }
      // lashing bridge between bays
      if (i > 0) k.add(new T.BoxGeometry(0.82, 0.16, 0.02), '#C9CDD1', M(T, 0, 0.47, z - 0.135), 'metal')
    }
  }
  // accommodation block aft with stacked decks and window bands
  const az = 0.98
  const decks = 5
  for (let d = 0; d < decks; d++) {
    const y = 0.36 + d * 0.105
    const ww = d === decks - 1 ? 0.62 : 0.5 - d * 0.01
    k.add(new T.BoxGeometry(ww, 0.1, 0.26), '#F3F4F2', M(T, 0, y + 0.05, az))
    k.add(new T.BoxGeometry(ww * 0.9, 0.032, 0.005), '#1C2733', M(T, 0, y + 0.06, az - 0.1325), 'glass')
    k.add(new T.BoxGeometry(0.005, 0.032, 0.2), '#1C2733', M(T, ww / 2 + 0.002, y + 0.06, az), 'glass')
    k.add(new T.BoxGeometry(0.005, 0.032, 0.2), '#1C2733', M(T, -ww / 2 - 0.002, y + 0.06, az), 'glass')
  }
  // bridge with wings across the full beam
  const by = 0.36 + decks * 0.105
  k.add(new T.BoxGeometry(0.86, 0.09, 0.2), '#F3F4F2', M(T, 0, by + 0.045, az - 0.02))
  k.add(new T.BoxGeometry(0.84, 0.045, 0.005), '#16212C', M(T, 0, by + 0.055, az - 0.1225), 'glass')
  k.add(new T.BoxGeometry(0.9, 0.012, 0.23), '#D9DCDD', M(T, 0, by + 0.096, az - 0.02))
  // mast and radar on top of the bridge
  k.add(new T.CylinderGeometry(0.008, 0.01, 0.22, 6), '#D0D3D6', M(T, 0, by + 0.21, az + 0.02), 'metal')
  k.add(new T.BoxGeometry(0.16, 0.008, 0.02), '#2B2F33', M(T, 0, by + 0.26, az + 0.02), 'metal')
  // funnel behind the bridge
  k.add(new T.CylinderGeometry(0.085, 0.1, 0.6, 16), '#F3F4F2', M(T, 0, 0.75, az + 0.1, 0, 0, 0, 1, 1, 1.25))
  k.add(
    new T.CylinderGeometry(0.087, 0.087, 0.06, 16),
    seed % 2 ? '#1F5FA8' : '#C0392B',
    M(T, 0, 0.92, az + 0.1, 0, 0, 0, 1, 1, 1.25),
  )
  k.add(new T.CylinderGeometry(0.083, 0.085, 0.05, 16), '#15181B', M(T, 0, 1.03, az + 0.1, 0, 0, 0, 1, 1, 1.25))
  // lifeboats on both sides
  ;[-1, 1].forEach(sd => {
    k.add(new T.CapsuleGeometry(0.035, 0.12, 4, 10), '#F26B1D', M(T, sd * 0.34, 0.52, az + 0.04, Math.PI / 2))
    k.add(new T.BoxGeometry(0.01, 0.06, 0.01), '#C9CDD1', M(T, sd * 0.3, 0.57, az + 0.04), 'metal')
  })
  // mooring deck aft
  k.add(new T.BoxGeometry(0.7, 0.04, 0.1), '#5F676E', M(T, 0, 0.37, 1.2))
  const out = k.build()
  // top container of each row, middle bays first, so cargo can be marked in the close-up
  const order = type === 'CONTAINER' ? [2, 3, 1, 4, 0, 5] : [2, 1, 3, 0, 4, 5]
  out.slots = slots
    .sort((a, b) => order.indexOf(a[3]) - order.indexOf(b[3]) || a[4] - b[4])
    .map(s => [s[0], s[1], s[2]])
  return out
}

function planeKit(T: any) {
  const k = new Kit(T)
  // fuselage: a lathe profile (radius, length) with the nose at +y, turned so the nose points to -z
  const prof: [number, number][] = [
    [0, 1.33],
    [0.05, 1.31],
    [0.1, 1.27],
    [0.145, 1.2],
    [0.152, 1.185],
    [0.17, 1.12],
    [0.178, 1.095],
    [0.18, 1.08],
    [0.2, 0.92],
    [0.21, 0.7],
    [0.21, -0.55],
    [0.2, -0.75],
    [0.17, -0.98],
    [0.12, -1.18],
    [0.07, -1.3],
    [0.03, -1.36],
    [0, -1.37],
  ]
  const fus = new T.LatheGeometry(
    prof.map(p => new T.Vector2(p[0], p[1])),
    28,
  )
  fus.rotateX(-Math.PI / 2)
  // livery: white top, light grey belly, dark cockpit windscreen band on the nose
  k.paint(
    fus,
    M(T, 0, 0, 0, 0, 0, 0, 1, 1.05, 1),
    (x, y, z) => {
      if (z > -1.19 && z < -1.1 && y > 0.04) return '#18222D'
      if (y < -0.1) return '#C9CED4'
      return '#F7F8F9'
    },
    'shell',
  )
  // cockpit windscreen and cabin windows
  ;[-1, 1].forEach(sd => {
    for (let i = 0; i < 22; i++)
      k.add(new T.BoxGeometry(0.01, 0.028, 0.026), '#1A2530', M(T, sd * 0.203, 0.065, -0.92 + i * 0.085), 'glass')
  })
  // swept wings with dihedral and winglets
  const wing: [number, number][] = [
    [0.15, 0.2],
    [1.38, -0.42],
    [1.38, -0.56],
    [0.95, -0.5],
    [0.15, -0.42],
  ]
  ;[-1, 1].forEach(sd => {
    const pts = wing.map(p => [p[0] * sd, p[1]] as [number, number])
    if (sd < 0) pts.reverse()
    k.add(slab(T, pts, 0.03, 0.008), '#E3E6EA', M(T, 0, -0.12, 0, 0, 0, sd * 0.09))
    k.add(
      plate(
        T,
        [
          [0.42, 0],
          [0.5, 0.22],
          [0.58, 0.22],
          [0.58, 0],
        ],
        0.014,
      ),
      '#1D4E89',
      M(T, sd * 1.39, -0.01, 0),
    )
    // engine under the wing: nacelle, dark intake, pylon, exhaust cone
    const ex = sd * 0.55,
      ey = -0.25,
      ez = -0.18
    const nac = new T.LatheGeometry(
      [
        [0.07, 0.24],
        [0.092, 0.2],
        [0.098, 0.08],
        [0.092, -0.12],
        [0.07, -0.22],
      ].map(p => new T.Vector2(p[0], p[1])),
      24,
    )
    nac.rotateX(-Math.PI / 2)
    k.add(nac, '#E8EAED', M(T, ex, ey, ez), 'metal')
    k.add(new T.CylinderGeometry(0.072, 0.072, 0.01, 24), '#1A1D21', M(T, ex, ey, ez - 0.235, Math.PI / 2), 'dark')
    k.add(new T.ConeGeometry(0.03, 0.08, 12), '#9BA3AB', M(T, ex, ey, ez - 0.24, -Math.PI / 2), 'metal')
    k.add(new T.ConeGeometry(0.055, 0.1, 16), '#6E767E', M(T, ex, ey, ez + 0.27, Math.PI / 2), 'metal')
    k.add(new T.BoxGeometry(0.02, 0.12, 0.3), '#D5D9DE', M(T, ex, -0.15, ez + 0.08))
  })
  // tail: horizontal stabilisers and the vertical fin
  ;[-1, 1].forEach(sd => {
    const pts: [number, number][] = [
      [0.05 * sd, -0.98],
      [0.56 * sd, -1.24],
      [0.56 * sd, -1.33],
      [0.05 * sd, -1.3],
    ]
    k.add(slab(T, sd < 0 ? pts.reverse() : pts, 0.02, 0.006), '#E3E6EA', M(T, 0, 0.03, 0, 0, 0, sd * 0.1))
  })
  k.add(
    plate(
      T,
      [
        [0.85, 0.12],
        [1.2, 0.72],
        [1.34, 0.72],
        [1.37, 0.1],
      ],
      0.03,
      0.006,
    ),
    '#1D4E89',
    M(T, 0, 0, 0),
  )
  k.add(
    plate(
      T,
      [
        [1.12, 0.56],
        [1.18, 0.66],
        [1.3, 0.66],
        [1.3, 0.56],
      ],
      0.034,
    ),
    '#F2B134',
    M(T, 0, 0, 0),
  )
  // landing gear doors (closed) and a beacon
  k.add(new T.SphereGeometry(0.018, 8, 6), '#E23B3B', M(T, 0, 0.215, -0.1))
  return k.build()
}

function truckKit(T: any) {
  const k = new Kit(T)
  // tractor cab with sleeper, hood and windscreen
  k.add(new T.BoxGeometry(0.6, 0.5, 0.42), '#D7262C', M(T, 0, 0.47, -0.82))
  k.add(new T.BoxGeometry(0.6, 0.12, 0.14), '#D7262C', M(T, 0, 0.73, -0.7))
  k.add(new T.BoxGeometry(0.56, 0.2, 0.008), '#16202A', M(T, 0, 0.6, -1.035, -0.08, 0, 0), 'glass')
  ;[-1, 1].forEach(sd => {
    k.add(new T.BoxGeometry(0.008, 0.15, 0.2), '#16202A', M(T, sd * 0.302, 0.6, -0.88), 'glass')
    k.add(new T.BoxGeometry(0.03, 0.12, 0.02), '#22272D', M(T, sd * 0.34, 0.58, -1.0), 'metal')
  })
  k.add(new T.BoxGeometry(0.42, 0.2, 0.012), '#C9CDD2', M(T, 0, 0.34, -1.035), 'metal')
  k.add(new T.BoxGeometry(0.62, 0.08, 0.06), '#3A3F46', M(T, 0, 0.2, -1.04), 'metal')
  ;[-1, 1].forEach(sd => k.add(new T.BoxGeometry(0.09, 0.05, 0.01), '#FFF5CC', M(T, sd * 0.22, 0.27, -1.045), 'glass'))
  k.add(new T.CylinderGeometry(0.02, 0.02, 0.3, 8), '#C9CDD2', M(T, 0.27, 0.85, -0.62), 'metal')
  // chassis and fuel tanks
  k.add(new T.BoxGeometry(0.42, 0.08, 2.1), '#2A2E33', M(T, 0, 0.17, -0.1), 'dark')
  ;[-1, 1].forEach(sd =>
    k.add(new T.CylinderGeometry(0.07, 0.07, 0.24, 14), '#C9CDD2', M(T, sd * 0.25, 0.2, -0.48, Math.PI / 2), 'metal'),
  )
  // box trailer with ribs and a stripe
  k.add(new T.BoxGeometry(0.66, 0.64, 1.55), '#F4F5F6', M(T, 0, 0.6, 0.24), 'shell')
  k.add(new T.BoxGeometry(0.665, 0.06, 1.552), '#1D4E89', M(T, 0, 0.36, 0.24))
  for (let i = 0; i < 11; i++) {
    const z = -0.5 + i * 0.148
    ;[-1, 1].forEach(sd => k.add(new T.BoxGeometry(0.012, 0.62, 0.018), '#D4D8DC', M(T, sd * 0.333, 0.6, z), 'shell'))
  }
  k.add(new T.BoxGeometry(0.64, 0.6, 0.012), '#C8CCD0', M(T, 0, 0.6, 1.02), 'shell')
  // wheels with hubs
  ;[-0.86, -0.36, -0.2, 0.62, 0.82].forEach(z => {
    ;[-1, 1].forEach(sd => {
      k.add(new T.CylinderGeometry(0.12, 0.12, 0.1, 20), '#16181B', M(T, sd * 0.27, 0.12, z, 0, 0, Math.PI / 2), 'dark')
      k.add(
        new T.CylinderGeometry(0.06, 0.06, 0.104, 12),
        '#B9BEC4',
        M(T, sd * 0.27, 0.12, z, 0, 0, Math.PI / 2),
        'metal',
      )
    })
  })
  return k.build()
}

function placeKit(T: any, kind: string) {
  const k = new Kit(T)
  if (kind === 'CUSTOMS' || kind === 'CUSTOMS_X') {
    // government building: podium, stone block, colonnade, pediment, flag
    k.add(new T.BoxGeometry(1.6, 0.08, 1.2), '#BDB5A4', M(T, 0, 0.04, 0))
    for (let i = 0; i < 3; i++)
      k.add(new T.BoxGeometry(0.7, 0.03, 0.06), '#D3CCBC', M(T, 0, 0.095 + i * 0.03, -0.66 + i * 0.05))
    k.add(new T.BoxGeometry(1.2, 0.62, 0.78), '#E6DAC0', M(T, 0, 0.39, 0.05))
    k.add(new T.BoxGeometry(1.3, 0.05, 1.0), '#D3C6A8', M(T, 0, 0.12, -0.03))
    for (let i = 0; i < 6; i++)
      k.add(new T.CylinderGeometry(0.035, 0.04, 0.5, 14), '#F3EEE2', M(T, -0.5 + i * 0.2, 0.395, -0.48))
    k.add(new T.BoxGeometry(1.26, 0.08, 0.24), '#E9E0CC', M(T, 0, 0.69, -0.4))
    const ped = new T.Shape()
    ped.moveTo(-0.64, 0)
    ped.lineTo(0.64, 0)
    ped.lineTo(0, 0.2)
    ped.lineTo(-0.64, 0)
    const pg = new T.ExtrudeGeometry(ped, { depth: 1.0, bevelEnabled: false })
    k.add(pg, '#8E5E45', M(T, 0, 0.73, -0.54))
    k.add(new T.ShapeGeometry(ped), '#E9E0CC', M(T, 0, 0.73, -0.545, 0, Math.PI, 0, 0.93, 0.85, 1))
    // windows along the sides and front
    for (let i = 0; i < 4; i++) {
      ;[-1, 1].forEach(sd =>
        k.add(new T.BoxGeometry(0.005, 0.2, 0.1), '#1C2733', M(T, sd * 0.601, 0.42, -0.22 + i * 0.17), 'glass'),
      )
    }
    k.add(new T.BoxGeometry(0.2, 0.3, 0.005), '#5A3A26', M(T, 0, 0.27, -0.351))
    // flagpole with the Egyptian flag
    if (kind === 'CUSTOMS')
      k.add(new T.CylinderGeometry(0.012, 0.016, 1.5, 8), '#D8DCE0', M(T, 0.72, 0.75, -0.62), 'metal')
    if (kind === 'CUSTOMS')
      ['#CE1126', '#FFFFFF', '#111111'].forEach((c, i) =>
        k.add(new T.BoxGeometry(0.36, 0.07, 0.008), c, M(T, 0.91, 1.42 - i * 0.07, -0.62)),
      )
  } else if (kind === 'PORT') {
    // quay with a yellow edge line, ship-to-shore crane and container stacks
    k.add(new T.BoxGeometry(2.0, 0.16, 1.4), '#9CA1A6', M(T, 0, 0.08, 0.15))
    k.add(new T.BoxGeometry(2.0, 0.005, 0.03), '#E8B92F', M(T, 0, 0.162, -0.5))
    for (let i = 0; i < 5; i++)
      k.add(new T.CylinderGeometry(0.025, 0.03, 0.04, 10), '#2A2E33', M(T, -0.8 + i * 0.4, 0.18, -0.53), 'dark')
    const crane = '#2F6DA8'
    ;[-0.38, 0.38].forEach(x => {
      ;[-0.42, 0.18].forEach(z => k.add(new T.BoxGeometry(0.06, 1.3, 0.06), crane, M(T, x, 0.81, z), 'metal'))
      k.add(new T.BoxGeometry(0.05, 0.05, 0.66), crane, M(T, x, 0.5, -0.12), 'metal')
      k.add(new T.BoxGeometry(0.05, 0.05, 0.66), crane, M(T, x, 1.18, -0.12), 'metal')
      k.add(new T.BoxGeometry(0.04, 0.04, 0.85), crane, M(T, x, 0.84, -0.12, 0.79), 'metal')
      ;[-0.42, 0.18].forEach(z => k.add(new T.BoxGeometry(0.1, 0.06, 0.12), '#3A3F46', M(T, x, 0.19, z), 'dark'))
    })
    k.add(new T.BoxGeometry(0.82, 0.05, 0.05), crane, M(T, 0, 1.18, -0.42), 'metal')
    k.add(new T.BoxGeometry(0.82, 0.05, 0.05), crane, M(T, 0, 1.18, 0.18), 'metal')
    // boom over the water and back reach
    ;[-0.12, 0.12].forEach(x => k.add(new T.BoxGeometry(0.05, 0.07, 2.05), crane, M(T, x, 1.47, -0.42), 'metal'))
    for (let i = 0; i < 9; i++)
      k.add(new T.BoxGeometry(0.28, 0.02, 0.02), crane, M(T, 0, 1.47, -1.38 + i * 0.24), 'metal')
    k.add(new T.BoxGeometry(0.34, 0.2, 0.3), '#E9ECEE', M(T, 0, 1.6, 0.4))
    k.add(new T.BoxGeometry(0.2, 0.1, 0.16), '#E9ECEE', M(T, 0, 1.39, -0.85))
    k.add(new T.BoxGeometry(0.1, 0.06, 0.1), '#1C2733', M(T, 0, 1.33, -0.85), 'glass')
    // apex frame and stays
    ;[-0.12, 0.12].forEach(x => {
      k.add(new T.BoxGeometry(0.04, 0.5, 0.04), crane, M(T, x, 1.72, 0.18), 'metal')
      k.add(new T.BoxGeometry(0.015, 0.015, 1.4), '#C9CDD1', M(T, x, 1.68, -0.45, -0.25), 'metal')
    })
    k.add(new T.CylinderGeometry(0.006, 0.006, 0.6, 4), '#2A2E33', M(T, 0, 1.15, -0.85), 'metal')
    k.add(new T.BoxGeometry(0.26, 0.1, 0.1), '#C29A2E', M(T, 0, 0.82, -0.85))
    // container stacks behind the crane
    const r = rnd(7)
    for (let i = 0; i < 12; i++)
      for (let j = 0; j < 2; j++) {
        const h = 1 + Math.floor(r() * 3)
        for (let t = 0; t < h; t++) {
          const c = shade(BOX_COLORS[Math.floor(r() * BOX_COLORS.length)], 0.9 + r() * 0.15)
          const x = -0.85 + i * 0.15,
            z = 0.36 + j * 0.3
          k.add(new T.BoxGeometry(0.13, 0.11, 0.3), c, M(T, x, 0.215 + t * 0.112, z))
          k.add(new T.BoxGeometry(0.132, 0.112, 0.012), shade(c, 0.72), M(T, x, 0.215 + t * 0.112, z - 0.146))
        }
      }
    // floodlight mast
    k.add(new T.CylinderGeometry(0.015, 0.02, 1.4, 8), '#D0D3D6', M(T, 0.9, 0.86, 0.6), 'metal')
    k.add(new T.BoxGeometry(0.16, 0.06, 0.05), '#F5F0D8', M(T, 0.9, 1.56, 0.6), 'glass')
  } else if (kind === 'AIRPORT') {
    // apron, runway with markings, terminal with curved roof, control tower
    k.add(new T.BoxGeometry(2.2, 0.04, 1.6), '#A7ACB2', M(T, 0, 0.02, 0.1))
    k.add(new T.BoxGeometry(2.6, 0.02, 0.34), '#3B4046', M(T, 0, 0.05, 0.75), 'dark')
    for (let i = 0; i < 9; i++)
      k.add(new T.BoxGeometry(0.12, 0.003, 0.02), '#F4F4F4', M(T, -1.1 + i * 0.27, 0.062, 0.75))
    ;[-1, 1].forEach(sd => {
      for (let i = 0; i < 4; i++)
        k.add(new T.BoxGeometry(0.1, 0.003, 0.025), '#F4F4F4', M(T, sd * 1.22, 0.062, 0.66 + i * 0.06))
    })
    k.add(new T.BoxGeometry(2.0, 0.003, 0.012), '#E8B92F', M(T, 0, 0.042, 0.38))
    k.add(new T.BoxGeometry(1.3, 0.3, 0.5), '#E5E8EC', M(T, 0.25, 0.19, -0.35))
    k.add(new T.BoxGeometry(1.28, 0.2, 0.005), '#1A2834', M(T, 0.25, 0.2, -0.1), 'glass')
    const roof = new T.CylinderGeometry(0.3, 0.3, 1.4, 28, 1, false, 0, Math.PI)
    k.add(roof, '#CDD3D9', M(T, 0.25, 0.34, -0.35, 0, 0, Math.PI / 2, 0.45, 1, 0.9), 'metal')
    k.add(new T.BoxGeometry(1.4, 0.01, 0.58), '#CDD3D9', M(T, 0.25, 0.34, -0.35), 'metal')
    // jet bridges
    ;[-0.2, 0.25, 0.7].forEach(x => k.add(new T.BoxGeometry(0.05, 0.05, 0.3), '#D5D9DE', M(T, x, 0.16, 0.05), 'metal'))
    // tower: tapered shaft, glass cab, roof and antenna
    const tx = -0.72,
      tz = -0.38
    k.add(new T.CylinderGeometry(0.07, 0.11, 1.25, 16), '#E9ECEF', M(T, tx, 0.65, tz))
    k.add(new T.CylinderGeometry(0.16, 0.11, 0.08, 8), '#D5D9DE', M(T, tx, 1.31, tz))
    k.add(new T.CylinderGeometry(0.19, 0.16, 0.16, 8), '#1A2834', M(T, tx, 1.43, tz), 'glass')
    k.add(new T.CylinderGeometry(0.2, 0.2, 0.03, 8), '#BFC5CC', M(T, tx, 1.525, tz), 'metal')
    k.add(new T.CylinderGeometry(0.006, 0.006, 0.25, 4), '#BFC5CC', M(T, tx, 1.66, tz), 'metal')
  } else if (kind === 'FACTORY') {
    // production hall with a sawtooth roof, office annex, chimneys, silos and loading docks
    k.add(new T.BoxGeometry(1.9, 0.04, 1.5), '#A7ACB2', M(T, 0, 0.02, 0))
    k.add(new T.BoxGeometry(1.3, 0.42, 0.9), '#E4E1DA', M(T, 0.1, 0.25, 0.05))
    k.add(new T.BoxGeometry(1.305, 0.05, 0.905), '#2F6DA8', M(T, 0.1, 0.07, 0.05))
    for (let i = 0; i < 5; i++) {
      const z0 = -0.4 + i * 0.18
      k.add(
        plate(
          T,
          [
            [z0, 0],
            [z0, 0.15],
            [z0 + 0.18, 0],
          ],
          1.3,
        ),
        '#8B97A3',
        M(T, 0.1, 0.46, 0),
        'metal',
      )
      k.add(new T.BoxGeometry(1.26, 0.12, 0.006), '#1C2733', M(T, 0.1, 0.53, z0 - 0.004), 'glass')
    }
    for (let i = 0; i < 4; i++) {
      const x = -0.35 + i * 0.3
      k.add(new T.BoxGeometry(0.18, 0.22, 0.01), '#3A4048', M(T, x, 0.15, -0.406), 'dark')
      k.add(new T.BoxGeometry(0.2, 0.03, 0.05), '#E8B92F', M(T, x, 0.055, -0.42))
    }
    // office annex with window bands
    k.add(new T.BoxGeometry(0.4, 0.5, 0.5), '#F3F4F2', M(T, -0.75, 0.29, -0.12))
    for (let f = 0; f < 3; f++) {
      k.add(new T.BoxGeometry(0.36, 0.07, 0.005), '#1C2733', M(T, -0.75, 0.16 + f * 0.14, -0.373), 'glass')
      k.add(new T.BoxGeometry(0.005, 0.07, 0.44), '#1C2733', M(T, -0.952, 0.16 + f * 0.14, -0.12), 'glass')
    }
    k.add(new T.BoxGeometry(0.44, 0.03, 0.54), '#C9CDD1', M(T, -0.75, 0.555, -0.12), 'metal')
    // chimneys with red and white bands
    ;[
      [0.55, 0.38],
      [0.72, 0.38],
    ].forEach(([x, z], n) => {
      const h = n ? 1.05 : 1.25
      k.add(new T.CylinderGeometry(0.045, 0.065, h, 16), '#E9E5DD', M(T, x, h / 2, z))
      ;[0.75, 0.9].forEach(f =>
        k.add(new T.CylinderGeometry(0.05 - f * 0.012, 0.052 - f * 0.012, 0.06, 16), '#C0392B', M(T, x, h * f, z)),
      )
    })
    // silos
    ;[-0.2, 0.05].forEach(x => {
      k.add(new T.CylinderGeometry(0.1, 0.1, 0.6, 20), '#D5D9DE', M(T, x, 0.34, 0.66), 'metal')
      k.add(new T.ConeGeometry(0.1, 0.08, 20), '#BFC5CC', M(T, x, 0.68, 0.66), 'metal')
    })
    k.add(new T.BoxGeometry(0.3, 0.02, 0.02), '#BFC5CC', M(T, -0.08, 0.66, 0.66), 'metal')
    // pipe rack
    k.add(new T.BoxGeometry(0.02, 0.02, 0.5), '#9AA3AB', M(T, 0.62, 0.3, 0.1), 'metal')
  } else if (kind === 'OFFICE') {
    // glass office tower on a podium, canopy, parking and trees
    k.add(new T.BoxGeometry(1.8, 0.04, 1.5), '#B7BCC2', M(T, 0, 0.02, 0))
    k.add(new T.BoxGeometry(1.1, 0.24, 0.8), '#E9ECEF', M(T, 0, 0.16, 0.1))
    k.add(new T.BoxGeometry(1.06, 0.14, 0.005), '#1C2733', M(T, 0, 0.16, -0.303), 'glass')
    k.add(new T.BoxGeometry(0.66, 1.45, 0.52), '#203246', M(T, 0, 1.0, 0.12), 'glass')
    for (let f = 0; f < 8; f++) k.add(new T.BoxGeometry(0.68, 0.025, 0.54), '#EEF1F4', M(T, 0, 0.3 + f * 0.18, 0.12))
    for (let i = 0; i < 6; i++) {
      const x = -0.3 + i * 0.12
      k.add(new T.BoxGeometry(0.012, 1.45, 0.006), '#C9CDD1', M(T, x, 1.0, -0.142), 'metal')
    }
    k.add(new T.BoxGeometry(0.7, 0.06, 0.56), '#DDE1E5', M(T, 0, 1.75, 0.12))
    k.add(new T.BoxGeometry(0.22, 0.08, 0.18), '#9AA3AB', M(T, 0.12, 1.82, 0.2), 'metal')
    // entrance canopy on two posts
    k.add(new T.BoxGeometry(0.42, 0.025, 0.22), '#F3F4F2', M(T, 0, 0.3, -0.4))
    ;[-0.18, 0.18].forEach(x =>
      k.add(new T.CylinderGeometry(0.01, 0.01, 0.26, 8), '#C9CDD1', M(T, x, 0.17, -0.48), 'metal'),
    )
    // parking with cars
    k.add(new T.BoxGeometry(0.5, 0.005, 1.1), '#3B4046', M(T, 0.75, 0.045, 0.05), 'dark')
    const cc = ['#E5E7EB', '#1F2937', '#B91C1C', '#2563EB', '#9CA3AF', '#F3F4F6']
    for (let i = 0; i < 6; i++) {
      const z = -0.38 + i * 0.17,
        c = cc[i]
      k.add(new T.BoxGeometry(0.2, 0.05, 0.1), c, M(T, 0.72, 0.075, z))
      k.add(new T.BoxGeometry(0.11, 0.04, 0.09), '#1C2733', M(T, 0.71, 0.115, z), 'glass')
    }
    // trees
    ;[
      [-0.75, -0.5],
      [-0.75, 0.0],
      [-0.75, 0.5],
      [0.35, -0.6],
    ].forEach(([x, z]) => {
      k.add(new T.CylinderGeometry(0.015, 0.02, 0.14, 6), '#7A5A3A', M(T, x, 0.11, z))
      k.add(new T.IcosahedronGeometry(0.11, 1), '#4E8F3A', M(T, x, 0.26, z, 0, 0, 0, 1, 1.15, 1))
    })
  } else {
    // logistics warehouse: ribbed cladding, low gable roof, loading docks, glass office
    k.add(new T.BoxGeometry(1.7, 0.04, 1.3), '#A7ACB2', M(T, 0, 0.02, 0))
    k.add(new T.BoxGeometry(1.3, 0.48, 0.86), '#DCE0E4', M(T, 0.08, 0.28, 0.08))
    for (let i = 0; i < 18; i++) {
      const x = -0.55 + i * 0.075
      k.add(new T.BoxGeometry(0.012, 0.46, 0.005), '#C3C9CF', M(T, x, 0.28, -0.352), 'metal')
      k.add(new T.BoxGeometry(0.012, 0.46, 0.005), '#C3C9CF', M(T, x, 0.28, 0.512), 'metal')
    }
    const gable = new T.Shape()
    gable.moveTo(-0.45, 0)
    gable.lineTo(0.45, 0)
    gable.lineTo(0, 0.1)
    gable.lineTo(-0.45, 0)
    const gg = new T.ExtrudeGeometry(gable, { depth: 1.34, bevelEnabled: false })
    gg.rotateY(Math.PI / 2)
    k.add(gg, '#6E7C8A', M(T, -0.59, 0.52, 0.08), 'metal')
    for (let i = 0; i < 5; i++) {
      const x = -0.45 + i * 0.22
      k.add(new T.BoxGeometry(0.15, 0.2, 0.01), '#3A4048', M(T, x, 0.14, -0.356), 'dark')
      k.add(new T.BoxGeometry(0.17, 0.03, 0.04), '#E8B92F', M(T, x, 0.055, -0.37))
    }
    k.add(new T.BoxGeometry(0.4, 0.62, 0.42), '#1A2834', M(T, -0.62, 0.35, 0.3), 'glass')
    for (let f = 0; f < 4; f++) k.add(new T.BoxGeometry(0.42, 0.02, 0.44), '#F1F2F3', M(T, -0.62, 0.05 + f * 0.2, 0.3))
  }
  return k.build()
}

// ---------- topojson land ----------
function landRings(topo: any): [number, number][][][] {
  const tr = topo.transform
  const arcs: [number, number][][] = topo.arcs.map((arc: number[][]) => {
    let x = 0,
      y = 0
    return arc.map(p => {
      x += p[0]
      y += p[1]
      return [x * tr.scale[0] + tr.translate[0], y * tr.scale[1] + tr.translate[1]] as [number, number]
    })
  })
  const ring = (idx: number[]) => {
    const out: [number, number][] = []
    idx.forEach((i, n) => {
      const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]
      a.forEach((p, k) => {
        if (n === 0 || k > 0) out.push(p)
      })
    })
    return out
  }
  // rings cut at the date line: make longitudes continuous, close the polar ring through the pole and repeat what spills over 180
  const fix = (r: [number, number][]) => {
    const o: [number, number][] = [r[0]]
    for (let i = 1; i < r.length; i++) {
      let x = r[i][0]
      const prev = o[o.length - 1][0]
      while (x - prev > 180) x -= 360
      while (prev - x > 180) x += 360
      o.push([x, r[i][1]])
    }
    return o
  }
  const polys: [number, number][][][] = []
  const add = (rings: [number, number][][]) => {
    const fr = rings.map(fix)
    // put every ring where most of it lies inside -180..180 (holes next to their outer ring)
    const mid = (r: [number, number][]) => {
      let a = 1e9,
        b = -1e9
      r.forEach(p => {
        a = Math.min(a, p[0])
        b = Math.max(b, p[0])
      })
      return (a + b) / 2
    }
    const shiftTo = (r: [number, number][], c: number) => {
      let k = 0
      const m0 = mid(r)
      while (m0 + k - c > 180) k -= 360
      while (c - (m0 + k) > 180) k += 360
      return k ? r.map(p => [p[0] + k, p[1]] as [number, number]) : r
    }
    fr[0] = shiftTo(fr[0], 0)
    const c0 = mid(fr[0])
    for (let i = 1; i < fr.length; i++) fr[i] = shiftTo(fr[i], c0)
    const outer = fr[0]
    const shift = outer[outer.length - 1][0] - outer[0][0]
    if (Math.abs(shift) > 300) {
      const lat = outer[0][1] < 0 ? -89.9 : 89.9
      outer.push([outer[outer.length - 1][0], lat], [outer[0][0], lat])
      polys.push([outer])
      return
    }
    let mn = 1e9,
      mx = -1e9
    outer.forEach(p => {
      mn = Math.min(mn, p[0])
      mx = Math.max(mx, p[0])
    })
    polys.push(fr)
    if (mx > 180) polys.push(fr.map(r => r.map(p => [p[0] - 360, p[1]] as [number, number])))
    if (mn < -180) polys.push(fr.map(r => r.map(p => [p[0] + 360, p[1]] as [number, number])))
  }
  topo.objects.land.geometries.forEach((g: any) => {
    if (g.type === 'Polygon') add(g.arcs.map(ring))
    else if (g.type === 'MultiPolygon') g.arcs.forEach((pa: number[][]) => add(pa.map(ring)))
  })
  return polys
}

// ---------- topojson countries: border lines and one name anchor per country ----------
type CountryLabel = { code: string; en: string; x: number; z: number; size: number }
function countryData(topo: any): {
  borders: [number, number][][]
  labels: CountryLabel[]
  shapes: Record<string, [number, number][][]>
} {
  const tr = topo.transform
  const arcs: [number, number][][] = topo.arcs.map((arc: number[][]) => {
    let x = 0,
      y = 0
    return arc.map(p => {
      x += p[0]
      y += p[1]
      return [x * tr.scale[0] + tr.translate[0], y * tr.scale[1] + tr.translate[1]] as [number, number]
    })
  })
  const iso: Record<string, string> = {}
  ISO2.split(' ').forEach(t => {
    iso[t.slice(0, 3)] = t.slice(3)
  })
  // areas with no ISO code of their own are drawn as part of their ISO country (no border line, no name of their own)
  const NOID: Record<string, string> = { 'N. Cyprus': '196', Somaliland: '706', Kosovo: 'XK' }
  const owners: Record<number, Set<string>> = {}
  const groups: Record<string, { en: string; polys: [number, number][][] }> = {}
  const ring = (idx: number[]) => {
    const out: [number, number][] = []
    idx.forEach((i, n) => {
      const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]
      a.forEach((p, k) => {
        if (n === 0 || k > 0) out.push(p)
      })
    })
    return out
  }
  topo.objects.countries.geometries.forEach((g: any) => {
    const name = (g.properties && g.properties.name) || ''
    const key = g.id != null && g.id !== '' ? String(g.id) : NOID[name]
    if (!key) return
    const grp = (groups[key] = groups[key] || { en: name, polys: [] })
    const polys: number[][][] = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : []
    polys.forEach(pa => {
      pa.forEach(r =>
        r.forEach(i => {
          const a = i < 0 ? ~i : i
          ;(owners[a] = owners[a] || new Set()).add(key)
        }),
      )
      grp.polys.push(ring(pa[0]))
    })
  })
  // a border is an arc shared by two countries; coasts belong to one
  const borders: [number, number][][] = []
  Object.keys(owners).forEach(k => {
    if (owners[+k].size > 1) borders.push(arcs[+k])
  })
  // name anchor: centre of the country's biggest piece (on the map projection), moved inside the shape when the centre falls outside
  const labels: CountryLabel[] = []
  Object.keys(groups).forEach(key => {
    const code = key.length === 2 ? key : iso[key]
    if (!code) return
    let best: [number, number][] | null = null,
      bestA = 0
    groups[key].polys.forEach(r => {
      // pieces cut at the date line (Fiji, Russia's far east): make the longitudes continuous first
      const pts: [number, number][] = []
      r.forEach((p, i) => {
        let x = p[0]
        if (i) {
          const prev = pts[i - 1][0]
          while (x - prev > 180) x -= 360
          while (prev - x > 180) x += 360
        }
        pts.push([x, pz(p[1])])
      })
      let mid = 0
      pts.forEach(p => {
        mid += p[0]
      })
      mid /= Math.max(1, pts.length)
      if (mid > 180)
        pts.forEach(p => {
          p[0] -= 360
        })
      else if (mid < -180)
        pts.forEach(p => {
          p[0] += 360
        })
      let a = 0
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]
      if (Math.abs(a / 2) > bestA) {
        bestA = Math.abs(a / 2)
        best = pts
      }
    })
    if (!best) return
    const pts: [number, number][] = best
    let cx = 0,
      cz = 0,
      a2 = 0
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]
      a2 += f
      cx += (pts[j][0] + pts[i][0]) * f
      cz += (pts[j][1] + pts[i][1]) * f
    }
    if (Math.abs(a2) < 1e-9) return
    cx /= 3 * a2
    cz /= 3 * a2
    // the widest stretch of land on the centre's row: its middle is inside the shape
    const xs: number[] = []
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [x1, z1] = pts[j],
        [x2, z2] = pts[i]
      if (z1 > cz !== z2 > cz) xs.push(x1 + ((cz - z1) / (z2 - z1)) * (x2 - x1))
    }
    xs.sort((p, q) => p - q)
    let inside = false
    for (let i = 0; i + 1 < xs.length; i += 2) if (cx >= xs[i] && cx <= xs[i + 1]) inside = true
    if (!inside && xs.length >= 2) {
      let w = -1
      for (let i = 0; i + 1 < xs.length; i += 2)
        if (xs[i + 1] - xs[i] > w) {
          w = xs[i + 1] - xs[i]
          cx = (xs[i] + xs[i + 1]) / 2
        }
    }
    labels.push({ code, en: groups[key].en, x: cx, z: cz, size: Math.sqrt(bestA) })
  })
  labels.sort((p, q) => q.size - p.size)
  // every piece of every country (outer rings, lon/lat), by ISO code: outline and zoom of the user's own country
  const shapes: Record<string, [number, number][][]> = {}
  Object.keys(groups).forEach(key => {
    const code = key.length === 2 ? key : iso[key]
    if (code) shapes[code] = (shapes[code] || []).concat(groups[key].polys)
  })
  return { borders, labels, shapes }
}
/** A country's name in the page language, from the browser; the map's English name when the browser has none. */
const PORT_PIN: Record<string, { bg: string; tx: string; svg: string }> = {
  S: {
    bg: '#1D4ED8',
    tx: '#1E40AF',
    svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.5"/><path d="M12 7.5V21M5 12H3a9 9 0 0 0 18 0h-2M8 11h8"/></svg>',
  },
  A: {
    bg: '#16A34A',
    tx: '#166534',
    svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="#fff"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>',
  },
  D: {
    bg: '#FFFFFF',
    tx: '#334155',
    svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="2.6" stroke-linejoin="round"><rect x="3" y="7" width="18" height="11" rx="1"/><path d="M8 7v11M13 7v11M18 7v11"/></svg>',
  },
  W: {
    bg: '#0891B2',
    tx: '#0E7490',
    svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"><path d="M2 9c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0M2 16c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0"/></svg>',
  },
  B: {
    bg: '#B91C1C',
    tx: '#991B1B',
    svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  },
  M: {
    bg: '#7C3AED',
    tx: '#6D28D9',
    svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-3-3M20 16H6l3 3"/></svg>',
  },
}
function countryName(code: string, en: string, lang: string) {
  try {
    const n = new (Intl as any).DisplayNames([lang, 'en'], { type: 'region' }).of(code)
    if (n && n !== code) return n as string
  } catch {
    /* old browser */
  }
  return en
}

type Stage = {
  spec: W3CloseUp
  scene: any
  cam: any
  root: any
  carry: any
  yaw: number
  pitch: number
  dist: number
  minD: number
  maxD: number
  tgt: any
  want: any
  auto: boolean
  ov: HTMLDivElement
  tags: { ref: string; el: HTMLDivElement; pos: any }[]
  units: { ref: string; mesh: any; edge: any }[]
  mats: Record<string, any>
  focus: string | null
  home: number
  anim: ((t: number, dt: number) => void)[]
  out: number
}
/** A profile (x, y) pushed along z into a solid of length d centred on z = 0. */
function prism(T: any, pts: [number, number][], d: number) {
  const s = new T.Shape()
  pts.forEach((p, i) => {
    if (i === 0) s.moveTo(p[0], p[1])
    else s.lineTo(p[0], p[1])
  })
  const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false })
  g.translate(0, 0, -d / 2)
  return g
}

type Obj = {
  key: string
  group: any
  model: any
  label: HTMLDivElement
  kind: string
  data: any
  pos: any
  bob: number
  ring: any
  vt: string
  disp: any
  dyaw: number
  faded: boolean
  rkey: any
  hub: { x: number; z: number; i: number; n: number; place: string } | null
  pts: { lat: number; lon: number; f: number }[] | null
}

export class World3D {
  private T: any
  private el: HTMLElement
  private renderer: any
  private scene: any
  private camera: any
  private overlay: HTMLDivElement
  private sun: any
  private water: any
  private geos: Record<string, any> = {}
  private mats: Record<string, any> = {}
  private env: any = null
  private carriers: Record<string, Obj> = {}
  private places: Record<string, Obj> = {}
  private routeGroup: any
  private flowGroup: any
  private flowSig = ''
  private flowsOn = true
  private flowLine: { mesh: any; list: { p: any; s: number; k: string }[] } | null = null
  private flowArrows: {
    mesh: any
    list: { pts: any[]; seg: number[]; len: number; off: number; k: string }[]
    n: number
  } | null = null
  private routeDots: { pts: any[]; mesh: any; len: number } | null = null
  private routeDone: { pts: any[]; mesh: any; len: number } | null = null
  private selRing: any
  private selKey = ''
  private onPick: (p: W3Pick) => void
  private raf = 0
  private alive = true
  private t0 = performance.now()
  private last = 0
  // camera state
  private tx = 30
  private tz = -35
  private dist = 230
  private yaw = 0
  private pitch = PITCH_HOME
  /** tilt / turn the buttons asked for, reached smoothly */
  private aim: { yaw: number; pitch: number } | null = null
  private compass: HTMLElement | null = null
  // country borders (two ribbons: light casing under a dark line) and names
  private borderMats: any[] = []
  private cLayer: HTMLDivElement | null = null
  private cLabels: (CountryLabel & { el: HTMLDivElement; w: number; h: number; on: boolean })[] = []
  private langMo: MutationObserver | null = null
  private cShapes: Record<string, [number, number][][]> = {}
  private homeGroup: any = null
  private homeFit: [number, number][] | null = null
  private portLayer: HTMLDivElement | null = null
  private ports: (W3Port & { el: HTMLDivElement; w: number; on: boolean })[] = []
  private fly: { from: number[]; to: number[]; t: number; d: number } | null = null
  private ro: any
  private mask: { data: Uint8ClampedArray; w: number; h: number } | null = null

  constructor(el: HTMLElement, libs: { THREE: any; land: any; countries?: any }, onPick: (p: W3Pick) => void) {
    const T = (this.T = libs.THREE)
    this.el = el
    this.onPick = onPick
    const r = (this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }))
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    r.shadowMap.enabled = true
    r.shadowMap.type = T.PCFSoftShadowMap
    r.domElement.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none'
    el.appendChild(r.domElement)
    this.overlay = document.createElement('div')
    this.overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'
    el.appendChild(this.overlay)

    const sky = new T.Color('#9BDCF5')
    this.scene = new T.Scene()
    this.scene.background = sky
    this.scene.fog = new T.Fog(sky, 300, 900)
    this.camera = new T.PerspectiveCamera(FOV, 1, 0.05, 3000)

    this.scene.add(new T.HemisphereLight('#FFFFFF', '#5B8DB8', 1.15))
    const sun = (this.sun = new T.DirectionalLight('#FFF4E0', 1.6))
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0008
    sun.shadow.normalBias = 0.02
    this.scene.add(sun)
    this.scene.add(sun.target)

    this.buildEnv()
    this.buildWater()
    this.buildLand(libs.land)
    if (libs.countries) {
      try {
        this.buildCountries(libs.countries)
      } catch {
        /* borders and names are extra */
      }
    }
    try {
      this.buildMonuments()
    } catch {
      /* landmarks are decoration only */
    }
    this.routeGroup = new T.Group()
    this.scene.add(this.routeGroup)
    this.flowGroup = new T.Group()
    this.scene.add(this.flowGroup)
    const ring = new T.Mesh(
      new T.RingGeometry(1.1, 1.45, 40),
      new T.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.visible = false
    ring.renderOrder = 2
    this.selRing = ring
    this.scene.add(ring)

    this.bindInput()
    this.resize()
    this.ro = new (window as any).ResizeObserver(() => this.resize())
    this.ro.observe(el)
    const loop = (now: number) => {
      if (!this.alive) return
      this.raf = requestAnimationFrame(loop)
      if (!document.hidden) this.frame(now)
    }
    this.raf = requestAnimationFrame(loop)
  }

  dispose() {
    this.alive = false
    cancelAnimationFrame(this.raf)
    try {
      this.ro.disconnect()
    } catch {
      /* ignore */
    }
    this.unbind()
    if (this.langMo) this.langMo.disconnect()
    this.closeCloseUp()
    this.scene.traverse((o: any) => {
      if (o.geometry) o.geometry.dispose()
      if (o.material)
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
          if (m.map) m.map.dispose()
          m.dispose()
        })
    })
    this.renderer.dispose()
    try {
      this.renderer.forceContextLoss()
    } catch {
      /* ignore */
    }
    this.renderer.domElement.remove()
    this.overlay.remove()
  }

  // ---------- world ----------
  private monu: any[] = []
  private buildMonuments() {
    const T = this.T
    const mat = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, metalness: 0.05 })
    const kits: Record<string, any> = {}
    MONU.forEach(m => {
      if (!(m.kind in kits)) kits[m.kind] = monuKit(T, m.kind)
      const g = kits[m.kind]
      if (!g || !isFinite(m.lon) || !isFinite(m.lat)) return
      const o = new T.Mesh(g, mat)
      o.position.set(px(m.lon), LAND_TOP, pz(m.lat))
      o.rotation.y = Math.PI * 0.15
      o.castShadow = true
      o.receiveShadow = true
      this.scene.add(o)
      this.monu.push(o)
    })
  }
  private buildWater() {
    const T = this.T
    const uniforms = T.UniformsUtils.merge([T.UniformsLib.fog, { uTime: { value: 0 } }])
    const mat = new T.ShaderMaterial({
      uniforms,
      fog: true,
      vertexShader: `varying vec2 vP;
        #include <fog_pars_vertex>
        void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vP = wp.xz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uTime; varying vec2 vP;
        #include <fog_pars_fragment>
        void main(){
          float t = uTime;
          vec3 deep = vec3(0.12,0.56,0.86); vec3 mid = vec3(0.22,0.70,0.94);
          float n = sin(vP.x*0.21 + t*0.35)*sin(vP.y*0.18 - t*0.3) + 0.6*sin((vP.x - vP.y)*0.07 + t*0.2);
          vec3 c = mix(deep, mid, 0.55 + 0.25*n);
          float w = sin(vP.x*1.3 + sin(vP.y*0.8 + t*0.9)*1.6 + t*1.1) * sin(vP.y*1.1 - t*0.6 + sin(vP.x*0.5));
          c += smoothstep(0.86, 1.0, w) * 0.22;
          gl_FragColor = vec4(c, 1.0);
          #include <fog_fragment>
        }`,
    })
    const water = (this.water = new T.Mesh(new T.PlaneGeometry(4000, 4000), mat))
    water.rotation.x = -Math.PI / 2
    this.scene.add(water)
  }

  private buildLand(topo: any) {
    const T = this.T
    const polys = landRings(topo)
    const shapes: any[] = []
    polys.forEach(rings => {
      const outer = rings[0].map(p => new T.Vector2(px(p[0]), millerY(p[1])))
      if (outer.length < 4) return
      const s = new T.Shape(outer)
      for (let i = 1; i < rings.length; i++)
        s.holes.push(new T.Path(rings[i].map(p => new T.Vector2(px(p[0]), millerY(p[1])))))
      shapes.push(s)
    })
    // painted top texture
    const W = 2048,
      H = Math.round((W * (2 * YMAX)) / 360)
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = H
    const g = cv.getContext('2d') as CanvasRenderingContext2D
    const cx = (lon: number) => ((lon + 180) / 360) * W,
      cy = (lat: number) => ((YMAX - millerY(lat)) / (2 * YMAX)) * H
    g.fillStyle = '#7CCB4E'
    g.fillRect(0, 0, W, H)
    const r = rnd(7)
    for (let i = 0; i < 900; i++) {
      const lon = r() * 360 - 180,
        lat = r() * 150 - 60
      const rad = 6 + r() * 22
      g.fillStyle = r() < 0.6 ? 'rgba(78,160,58,0.35)' : 'rgba(160,220,110,0.3)'
      g.beginPath()
      g.arc(cx(lon), cy(lat), rad, 0, Math.PI * 2)
      g.fill()
    }
    // tundra band
    const tg = g.createLinearGradient(0, cy(72), 0, cy(55))
    tg.addColorStop(0, 'rgba(176,196,160,1)')
    tg.addColorStop(1, 'rgba(176,196,160,0)')
    g.fillStyle = tg
    g.fillRect(0, cy(72), W, cy(55) - cy(72))
    DESERTS.forEach(e => {
      const x = cx(e[0]),
        y = cy(e[1]),
        rx = (e[2] / 360) * W * 1.15,
        ry = (Math.abs(cy(e[1] + e[3]) - cy(e[1] - e[3])) / 2) * 1.15
      g.save()
      g.translate(x, y)
      g.scale(1, ry / rx)
      const rg = g.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx)
      rg.addColorStop(0, 'rgba(240,210,140,1)')
      rg.addColorStop(0.7, 'rgba(236,206,138,0.9)')
      rg.addColorStop(1, 'rgba(236,206,138,0)')
      g.fillStyle = rg
      g.beginPath()
      g.arc(0, 0, rx, 0, Math.PI * 2)
      g.fill()
      g.restore()
    })
    // snow: high arctic, Greenland, Antarctica
    const sn1 = g.createLinearGradient(0, cy(77), 0, cy(70))
    sn1.addColorStop(0, '#F4FAFF')
    sn1.addColorStop(1, 'rgba(244,250,255,0)')
    g.fillStyle = sn1
    g.fillRect(0, 0, W, cy(70))
    const sn2 = g.createLinearGradient(0, cy(-58), 0, cy(-64))
    sn2.addColorStop(0, 'rgba(244,250,255,0)')
    sn2.addColorStop(1, '#F4FAFF')
    g.fillStyle = sn2
    g.fillRect(0, cy(-58), W, H - cy(-58))
    g.fillStyle = '#F4FAFF'
    g.save()
    g.translate(cx(-41), cy(73))
    g.scale(1, 1.2)
    g.beginPath()
    g.arc(0, 0, (14 / 360) * W, 0, Math.PI * 2)
    g.fill()
    g.restore()
    const tex = new T.CanvasTexture(cv)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4

    // land mask for placing trees and checking land
    const mw = 1440,
      mh = Math.round((mw * (2 * YMAX)) / 360)
    const mc = document.createElement('canvas')
    mc.width = mw
    mc.height = mh
    const mg = mc.getContext('2d') as CanvasRenderingContext2D
    mg.fillStyle = '#000'
    mg.fillRect(0, 0, mw, mh)
    mg.fillStyle = '#fff'
    polys.forEach(rings => {
      mg.beginPath()
      rings.forEach(ring =>
        ring.forEach((p, i) => {
          const x = ((p[0] + 180) / 360) * mw,
            y = ((YMAX - millerY(p[1])) / (2 * YMAX)) * mh
          if (i === 0) mg.moveTo(x, y)
          else mg.lineTo(x, y)
        }),
      )
      mg.fill('evenodd')
    })
    this.mask = { data: mg.getImageData(0, 0, mw, mh).data, w: mw, h: mh }

    const geo = new T.ExtrudeGeometry(shapes, {
      depth: 0.8,
      bevelEnabled: true,
      bevelThickness: 0.25,
      bevelSize: 0.35,
      bevelSegments: 1,
      curveSegments: 1,
    })
    const pos = geo.attributes.position,
      uv = geo.attributes.uv
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 180) / 360, (pos.getY(i) + YMAX) / (2 * YMAX))
    uv.needsUpdate = true
    geo.rotateX(-Math.PI / 2)
    const land = new T.Mesh(geo, [
      new T.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 }),
      new T.MeshStandardMaterial({ color: '#EBCB8B', roughness: 1, metalness: 0 }),
    ])
    land.position.y = LAND_TOP - 1.05
    land.receiveShadow = true
    this.scene.add(land)
    // light shallow-water ring around every coast
    const shelf = new T.ExtrudeGeometry(shapes, {
      depth: 0.02,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 1.1,
      bevelSegments: 1,
      curveSegments: 1,
    })
    shelf.rotateX(-Math.PI / 2)
    const sm = new T.Mesh(
      shelf,
      new T.MeshBasicMaterial({ color: '#8EE4F6', transparent: true, opacity: 0.75, depthWrite: false }),
    )
    sm.position.y = 0.03
    sm.renderOrder = 1
    this.scene.add(sm)
  }

  // ---------- country borders and names ----------
  private buildCountries(topo: any) {
    const { borders, labels, shapes } = countryData(topo)
    this.cShapes = shapes
    // each border segment is a flat ribbon; its width is set every frame so it stays the same number of pixels at any zoom
    const geo = this.ribbonGeo(borders, LAND_TOP + 0.02)
    if (geo) {
      this.scene.add(this.ribbonMesh(geo, '#FFFFFF', 2.6, 3))
      this.scene.add(this.ribbonMesh(geo, '#57534E', 1.2, 4))
    }
    // names: one layer under the shipment tags
    const layer = (this.cLayer = document.createElement('div'))
    layer.style.cssText = 'position:absolute;inset:0;pointer-events:none'
    layer.setAttribute('translate', 'no')
    this.overlay.insertBefore(layer, this.overlay.firstChild)
    const big = labels.length ? labels[Math.min(14, labels.length - 1)].size : 0
    this.cLabels = labels.map(c => {
      const el = document.createElement('div')
      const major = c.size >= big
      el.style.cssText =
        `position:absolute;left:0;top:0;white-space:nowrap;display:none;will-change:transform;font:${major ? '700 12px' : '600 10.5px'}/1.15 'Poppins',sans-serif;` +
        `letter-spacing:${major ? '0.12em' : '0.06em'};text-transform:uppercase;color:${major ? '#1E293B' : '#334155'};` +
        'text-shadow:0 0 2px #fff,0 0 3px #fff,0 0 5px rgba(255,255,255,.9)'
      layer.appendChild(el)
      return { ...c, el, w: 0, h: 0, on: false }
    })
    this.nameCountries()
    // the language can change while the map is open
    this.langMo = new MutationObserver(() => this.nameCountries())
    this.langMo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  }
  /** flat ribbons along lon/lat lines; their width in pixels is set every frame (see ribbonMesh) */
  private ribbonGeo(lines: [number, number][][], y: number) {
    const T = this.T
    const pos: number[] = [],
      side: number[] = [],
      tang: number[] = [],
      idx: number[] = []
    let n = 0
    lines.forEach(l => {
      for (let i = 0; i + 1 < l.length; i++) {
        const ax = px(l[i][0]),
          az = pz(l[i][1]),
          bx = px(l[i + 1][0]),
          bz = pz(l[i + 1][1])
        const dx = bx - ax,
          dz = bz - az,
          len = Math.hypot(dx, dz)
        if (len < 1e-6 || Math.abs(dx) > 180) continue
        const tx = dx / len,
          tz = dz / len,
          nx = -tz,
          nz = tx
        pos.push(ax, y, az, ax, y, az, bx, y, bz, bx, y, bz)
        side.push(nx, nz, -nx, -nz, nx, nz, -nx, -nz)
        tang.push(-tx, -tz, -tx, -tz, tx, tz, tx, tz)
        idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2)
        n += 4
      }
    })
    if (!n) return null
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('aSide', new T.Float32BufferAttribute(side, 2))
    geo.setAttribute('aTang', new T.Float32BufferAttribute(tang, 2))
    geo.setIndex(idx)
    return geo
  }
  private ribbonMesh(geo: any, color: string, px0: number, order: number) {
    const T = this.T
    const mat = new T.ShaderMaterial({
      uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, { uW: { value: 0.1 }, uC: { value: new T.Color(color) } }]),
      fog: true,
      depthWrite: false,
      side: T.DoubleSide,
      // uW = world units per pixel at distance 1 times the width in pixels: the ribbon is as wide near the camera as far away
      vertexShader: `attribute vec2 aSide; attribute vec2 aTang; uniform float uW;
        #include <fog_pars_vertex>
        void main(){ vec3 p = position; vec4 wp = modelMatrix * vec4(p, 1.0); p.xz += (aSide + aTang * 0.5) * uW * distance(wp.xyz, cameraPosition); vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 uC;
        #include <fog_pars_fragment>
        void main(){ gl_FragColor = vec4(uC, 1.0);
        #include <fog_fragment>
        }`,
    })
    mat.userData.px = px0
    const m = new T.Mesh(geo, mat)
    m.renderOrder = order
    m.frustumCulled = false
    this.borderMats.push(mat)
    return m
  }

  // ---------- the user's own country: outline, light fill, sea ports and airports, zoom to fit ----------
  /** Outline the country, show its ports and fly so the country fills the view. Returns false when the country is not on the map. */
  focusCountry(code: string, ports: W3Port[]) {
    const T = this.T
    this.clearHome()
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
    const g = (this.homeGroup = new T.Group())
    this.scene.add(g)
    // light fill over the land, then a strong outline (white casing under a deep blue line)
    const fill = new T.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: T.DoubleSide,
    })
    pieces.forEach(pc => {
      if (pc.pts.length < 4) return
      try {
        const sh = new T.Shape(pc.pts.map(p => new T.Vector2(px(p[0]), pz(p[1]))))
        const sg = new T.ShapeGeometry(sh)
        sg.rotateX(Math.PI / 2)
        const m = new T.Mesh(sg, fill)
        m.position.y = LAND_TOP + 0.015
        m.renderOrder = 2
        g.add(m)
      } catch {
        /* odd shape: outline only */
      }
    })
    const geo = this.ribbonGeo(
      pieces.map(p => p.pts),
      LAND_TOP + 0.03,
    )
    if (geo) {
      g.add(this.ribbonMesh(geo, '#FFFFFF', 5.2, 5))
      g.add(this.ribbonMesh(geo, '#0369A1', 2.6, 6))
    }
    // ports
    const layer = (this.portLayer = document.createElement('div'))
    layer.style.cssText = 'position:absolute;inset:0;pointer-events:none'
    layer.setAttribute('translate', 'no')
    // above the country names, under the shipment tags
    this.overlay.insertBefore(layer, this.cLayer ? this.cLayer.nextSibling : this.overlay.firstChild)
    this.ports = ports
      .slice()
      .sort((p, q) => (p.rank || 9) - (q.rank || 9))
      .map(p => {
        const el = document.createElement('div')
        const st = PORT_PIN[p.kind] || PORT_PIN.M
        el.title =
          p.name +
          (p.code ? ' (' + p.code + ')' : '') +
          (p.nb ? ' ⇄ ' + (p.nb.name || p.nb.cc) + (p.nb.code ? ' (' + p.nb.code + ')' : '') : '')
        el.style.cssText =
          'position:absolute;left:0;top:0;display:none;align-items:center;gap:4px;pointer-events:auto;cursor:pointer;user-select:none;-webkit-user-select:none;white-space:nowrap;will-change:transform;'
        el.innerHTML =
          (p.nb
            ? twinHtml(st, p.rank, '0 1px 3px rgba(15,23,42,.35)')
            : pinHtml(st, p.kind, p.rank, '0 1px 3px rgba(15,23,42,.35)')) +
          `<span style="font:600 10.5px/1.1 'Poppins',sans-serif;color:${st.tx};text-shadow:0 0 2px #fff,0 0 3px #fff,0 0 4px #fff"></span>`
        // airports by IATA code, every other place by its full UN/LOCODE
        ;(el.lastChild as HTMLElement).textContent = p.nb ? p.code + ' ⇄ ' + (p.nb.code || p.nb.cc) : p.code || p.name
        layer.appendChild(el)
        let last = 0
        el.addEventListener('click', e => {
          e.stopPropagation()
          const t = Date.now()
          if (t - last < 450) {
            last = 0
            this.markPort(p)
            if (this.onPortInfo) this.onPortInfo(p)
          } else last = t
        })
        el.addEventListener('dblclick', e => {
          e.stopPropagation()
          e.preventDefault()
        })
        return { ...p, el, w: 0, on: false }
      })
    // fly: the biggest piece and the big pieces near it fill the view (no far islands or overseas parts)
    const big = pieces[0]
    const pts: [number, number][] = []
    pieces.forEach(pc => {
      if (pc !== big && (pc.area < big.area * 0.08 || Math.hypot(pc.cx - big.cx, pc.cy - big.cy) > 30)) return
      pc.pts.forEach(p => pts.push([p[1], p[0]]))
    })
    this.homeFit = pts
    this.homeCc = code
    if (this.sat) this.sat.setHome()
    import('@/lib/mapcache').then(m => m.warmCountry(code, this.cShapes[code])).catch(() => {})
    this.fitHome()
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
  /** fly back so the user's country fills the view, looking straight north */
  fitHome() {
    if (!this.homeFit) return false
    if (this.sat) return this.sat.fitHome()
    this.aim = { yaw: Math.round(this.yaw / (2 * Math.PI)) * 2 * Math.PI, pitch: PITCH_HOME }
    this.fitPoints(this.homeFit, 320, 10, 1.04)
    return true
  }
  private clearHome() {
    if (this.homeGroup) {
      this.scene.remove(this.homeGroup)
      this.homeGroup.traverse((o: any) => {
        if (o.geometry) o.geometry.dispose()
        if (o.material) {
          this.borderMats = this.borderMats.filter(m => m !== o.material)
          o.material.dispose()
        }
      })
      this.homeGroup = null
    }
    if (this.portLayer) {
      this.portLayer.remove()
      this.portLayer = null
    }
    this.ports = []
    this.homeFit = null
    this.homeCc = ''
  }
  /** port pins that are on screen, important ones first, never on top of each other; codes only when close enough */
  portKinds: Set<string> | null = null
  setPortKinds(k: string[] | null) {
    this.portKinds = k ? new Set(k) : null
    if (this.sat) this.sat.setPortKinds(k)
  }
  private placePorts() {
    if (!this.portLayer || !this.ports.length) return
    const W = this.el.clientWidth,
      H = this.el.clientHeight
    const cam = this.camera,
      v = new this.T.Vector3()
    const taken: number[][] = []
    const near = this.dist < 60
    // far away only the main ports and airports, all of them when close
    const maxRank = this.dist > 45 ? 4 : this.dist > 25 ? 6 : 99
    this.ports.forEach(p => {
      v.set(px(p.lon), LAND_TOP, pz(p.lat))
      const d = v.distanceTo(cam.position)
      v.project(cam)
      let show =
        (p.rank || 9) <= maxRank &&
        (!this.portKinds || this.portKinds.has(p.kind)) &&
        v.z < 1 &&
        Math.abs(v.x) < 1.02 &&
        Math.abs(v.y) < 1.02 &&
        d < this.dist * 3
      const sx = ((v.x + 1) / 2) * W,
        sy = ((1 - v.y) / 2) * H
      const lab = p.el.lastChild as HTMLElement
      if (show) {
        const wantLab = near || (p.rank || 9) <= 3 || !!p.nb
        if (lab.style.display !== (wantLab ? '' : 'none')) {
          lab.style.display = wantLab ? '' : 'none'
          p.w = 0
        }
        if (!p.w) {
          p.el.style.visibility = 'hidden'
          p.el.style.display = 'flex'
          p.w = p.el.offsetWidth
          p.el.style.visibility = ''
          p.on = true
        }
        const hit = (r: number[]) => taken.some(t => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])
        let r = [sx - 11, sy - 11, sx - 11 + p.w + 2, sy + 11]
        if (hit(r) && lab.style.display !== 'none') {
          // crowded: keep the pin, drop only its label
          lab.style.display = 'none'
          p.w = 0
          p.el.style.visibility = 'hidden'
          p.el.style.display = 'flex'
          p.w = p.el.offsetWidth
          p.el.style.visibility = ''
          p.on = true
          r = [sx - 11, sy - 11, sx - 11 + p.w + 2, sy + 11]
        }
        if (hit(r)) show = false
        else taken.push(r)
      }
      if (show !== p.on) {
        p.el.style.display = show ? 'flex' : 'none'
        p.on = show
      }
      if (show) p.el.style.transform = `translate(${(sx - 11).toFixed(1)}px,${(sy - 11).toFixed(1)}px)`
    })
  }
  private nameCountries() {
    const lang = document.documentElement.lang || 'en'
    this.cLabels.forEach(c => {
      c.el.lang = lang
      c.el.textContent = countryName(c.code, c.en, lang)
      c.w = 0
    })
  }
  /** show the names that fit, biggest countries first, never on top of each other */
  private placeCountryLabels() {
    if (!this.cLayer) return
    const W = this.el.clientWidth,
      H = this.el.clientHeight
    const cam = this.camera,
      v = new this.T.Vector3()
    const k = H / (2 * Math.tan((FOV / 2) * D2R))
    const taken: number[][] = []
    this.cLabels.forEach(c => {
      v.set(c.x, LAND_TOP, c.z)
      const d = v.distanceTo(cam.position)
      v.project(cam)
      let show = v.z < 1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02 && d < this.dist * 4
      let sx = 0,
        sy = 0
      if (show) {
        if (!c.w) {
          c.el.style.visibility = 'hidden'
          c.el.style.display = ''
          c.w = c.el.offsetWidth
          c.h = c.el.offsetHeight
          c.el.style.visibility = ''
          c.on = true
        }
        show = (c.size * k) / d > Math.max(30, c.w * 0.75)
        sx = ((v.x + 1) / 2) * W
        sy = ((1 - v.y) / 2) * H
      }
      if (show) {
        const r = [sx - c.w / 2 - 6, sy - c.h / 2 - 3, sx + c.w / 2 + 6, sy + c.h / 2 + 3]
        if (taken.some(t => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])) show = false
        else taken.push(r)
      }
      if (show !== c.on) {
        c.el.style.display = show ? '' : 'none'
        c.on = show
      }
      if (show) c.el.style.transform = `translate(${(sx - c.w / 2).toFixed(1)}px,${(sy - c.h / 2).toFixed(1)}px)`
    })
  }

  /** true when lon/lat is on land */
  isLand(lon: number, lat: number) {
    const m = this.mask
    if (!m) return false
    const x = Math.floor(((lon + 180) / 360) * m.w),
      y = Math.floor(((YMAX - millerY(lat)) / (2 * YMAX)) * m.h)
    if (x < 0 || y < 0 || x >= m.w || y >= m.h) return false
    return m.data[(y * m.w + x) * 4] > 127
  }

  // ---------- data ----------
  /** A detailed model: one mesh per material, geometry shared between copies; every mesh can be picked. */
  private makeModel(kind: string, seed: number, pick: W3Pick, receive: boolean, vtype?: string | null) {
    const T = this.T
    const parts = this.kitFor(kind, seed, vtype)
    const g = new T.Group()
    MKS.forEach(m => {
      if (!parts[m]) return
      const mesh = new T.Mesh(parts[m], this.modelMat(m))
      mesh.castShadow = m !== 'glass'
      mesh.receiveShadow = receive
      mesh.userData.pick = pick
      mesh.userData.mk = m
      g.add(mesh)
    })
    // buildings are drawn facing -z: turn them so their fronts face the default camera
    if (kind !== 'VESSEL' && kind !== 'FLIGHT' && kind !== 'TRUCK') g.rotation.y = Math.PI
    return g
  }
  private modelMat(m: MK, faded = false) {
    const T = this.T,
      key = 'm_' + m + (faded ? '_f' : '')
    if (!this.mats[key]) {
      const o: any = { vertexColors: true, envMap: this.env, roughness: 0.55, metalness: 0.08, envMapIntensity: 0.7 }
      if (m === 'metal') {
        o.roughness = 0.32
        o.metalness = 0.7
        o.envMapIntensity = 1.0
      }
      if (m === 'glass') {
        o.roughness = 0.06
        o.metalness = 0.85
        o.envMapIntensity = 1.5
      }
      if (m === 'dark') {
        o.roughness = 0.85
        o.metalness = 0
        o.envMapIntensity = 0.3
      }
      if (faded) {
        o.transparent = true
        o.opacity = 0.3
        o.depthWrite = false
      }
      this.mats[key] = new T.MeshStandardMaterial(o)
    }
    return this.mats[key]
  }
  /** Small studio sky (blue top, bright horizon, warm sun) baked into a reflection map for the models. */
  private buildEnv() {
    const T = this.T
    const es = new T.Scene()
    const sg = new T.SphereGeometry(50, 32, 16)
    const cols = new Float32Array(sg.attributes.position.count * 3)
    const top = new T.Color('#5E9BD6'),
      hor = new T.Color('#F4F8FB'),
      bot = new T.Color('#5B6670'),
      c = new T.Color()
    for (let i = 0; i < sg.attributes.position.count; i++) {
      const y = sg.attributes.position.getY(i) / 50
      if (y > 0) c.copy(hor).lerp(top, Math.pow(y, 0.6))
      else c.copy(hor).lerp(bot, Math.pow(-y, 0.5))
      cols[i * 3] = c.r
      cols[i * 3 + 1] = c.g
      cols[i * 3 + 2] = c.b
    }
    sg.setAttribute('color', new T.BufferAttribute(cols, 3))
    es.add(new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })))
    const sunM = new T.Mesh(new T.SphereGeometry(4, 16, 8), new T.MeshBasicMaterial({ color: new T.Color(8, 7.2, 6) }))
    sunM.position.set(-25, 30, 20)
    es.add(sunM)
    const pm = new T.PMREMGenerator(this.renderer)
    this.env = pm.fromScene(es, 0.02).texture
    pm.dispose()
  }
  private makeLabel(onClick: () => void) {
    const d = document.createElement('div')
    d.style.cssText =
      'position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;white-space:nowrap;display:flex;align-items:center;will-change:transform'
    d.addEventListener('click', e => {
      e.stopPropagation()
      const f = (d as any).__click
      if (f) f()
      else onClick()
    })
    d.addEventListener('mouseenter', () => this.hoverOpen(d))
    d.addEventListener('mouseleave', () => this.hoverCloseSoon())
    this.overlay.appendChild(d)
    return d
  }
  /** Tag over a model: status dot, name, ETA and the shipment count; 'badge' is the count alone. */
  private labelHtml(
    name: string,
    count: number,
    color: string,
    ring: string,
    active: boolean,
    mode: 'full' | 'name' | 'badge',
    eta?: string,
  ) {
    const esc = (s: string) =>
      s.replace(/[&<>"']/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as any)[c])
    const dot = `<span style="width:9px;height:9px;border-radius:50%;background:${ring};box-shadow:0 0 0 2px ${ring}44;flex:none"></span>`
    const badge =
      count > 0
        ? `<span translate="no" style="min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:${color};color:#fff;font:800 10px/18px 'Poppins',sans-serif;text-align:center;flex:none">${count}</span>`
        : ''
    if (mode === 'badge')
      return `<span style="display:inline-flex;align-items:center;padding:2px;border-radius:12px;background:rgba(255,255,255,.95);box-shadow:0 2px 6px rgba(0,0,0,.28);border:2px solid ${ring}">${badge || dot}</span>`
    return (
      `<span style="display:inline-flex;align-items:center;gap:6px;padding:3px ${badge ? 3 : 9}px 3px 8px;border-radius:999px;background:rgba(255,255,255,.95);box-shadow:0 2px 8px rgba(0,0,0,.25);outline:${active ? `2px solid ${color}` : 'none'};font:700 11px/1.25 'Poppins',sans-serif;color:#0F172A">${dot}<span translate="no">${esc(name)}</span>` +
      (mode === 'full' && eta
        ? `<span style="font-weight:500;color:#475569;font-size:10px"><span>ETA</span> <span translate="no">${esc(eta)}</span></span>`
        : '') +
      `${badge}</span>`
    )
  }
  /** Numbered badge for items drawn on top of each other, its ring split by their status colours. */
  private clusterHtml(ms: { ring: string }[]) {
    const n = ms.length,
      cols = ms.map(m => m.ring).sort()
    const segs = cols
      .map((c, i) => `${c} ${((i / n) * 360).toFixed(1)}deg ${(((i + 1) / n) * 360).toFixed(1)}deg`)
      .join(',')
    return `<span style="width:36px;height:36px;border-radius:50%;background:conic-gradient(${segs});display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,.35)"><span translate="no" style="width:27px;height:27px;border-radius:50%;background:#0F172A;color:#fff;font:800 12px/27px 'Poppins',sans-serif;text-align:center">${n}</span></span>`
  }

  // ---------- hover list: everything in a crowded spot ----------
  private hoverEl: HTMLDivElement | null = null
  private hoverT: any = 0
  private hoverOpen(lb: HTMLDivElement) {
    const items: W3Item[] | undefined = (lb as any).__items
    clearTimeout(this.hoverT)
    if (!items || items.length < 2 || this.stage) {
      this.hoverClose()
      return
    }
    let el = this.hoverEl
    if (!el) {
      el = this.hoverEl = document.createElement('div')
      el.style.cssText =
        "position:absolute;z-index:950;pointer-events:auto;background:rgba(255,255,255,.97);border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.3);padding:6px;min-width:190px;max-width:260px;max-height:260px;overflow:auto;font:12px/1.3 'Poppins',sans-serif;color:#0F172A"
      el.addEventListener('mouseenter', () => clearTimeout(this.hoverT))
      el.addEventListener('mouseleave', () => this.hoverCloseSoon())
      this.overlay.appendChild(el)
    }
    const esc = (s: string) =>
      s.replace(/[&<>"']/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as any)[c])
    const ico: Record<string, string> = {
      VESSEL: '⛴',
      FLIGHT: '✈',
      TRUCK: '🚚',
      PORT: '⚓',
      AIRPORT: '🛫',
      CUSTOMS: '🛡',
    }
    el.innerHTML =
      `<div style="font-size:10px;font-weight:700;letter-spacing:.08em;color:#0EA5E9;padding:2px 6px 5px"><span translate="no">${items.length}</span> <span>HERE</span></div>` +
      items
        .map(
          (it, i) =>
            `<div data-i="${i}" style="display:flex;align-items:center;gap:7px;padding:5px 6px;border-radius:6px;cursor:pointer" onmouseover="this.style.background='#E0F2FE'" onmouseout="this.style.background=''">` +
            `<span style="width:9px;height:9px;border-radius:50%;background:${it.ring};flex:none"></span><span style="width:16px;text-align:center;flex:none">${ico[it.kind] || '⌂'}</span>` +
            `<span translate="no" style="flex:1;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.name)}</span>` +
            (it.count ? `<span translate="no" style="font-weight:800;color:#475569">${it.count}</span>` : '') +
            '</div>',
        )
        .join('')
    el.querySelectorAll('[data-i]').forEach(row =>
      row.addEventListener('click', ev => {
        ev.stopPropagation()
        const it = items[+(row as HTMLElement).dataset.i!]
        this.hoverClose()
        this.closeFan()
        this.onPick({ type: it.type, key: it.key })
      }),
    )
    const x = (lb as any).__x || 0,
      y = (lb as any).__y || 0,
      lw = (lb as any).__w || 30,
      lh = (lb as any).__h2 || 24
    const W = this.el.clientWidth,
      H = this.el.clientHeight
    el.style.display = 'block'
    const ew = el.offsetWidth,
      eh = el.offsetHeight
    let ex = x + lw + 6,
      ey = y - 4
    if (ex + ew > W - 6) ex = Math.max(6, x - ew - 6)
    if (ey + eh > H - 6) ey = Math.max(6, H - eh - 6)
    el.style.left = ex + 'px'
    el.style.top = ey + 'px'
    void lh
  }
  private hoverCloseSoon() {
    clearTimeout(this.hoverT)
    this.hoverT = setTimeout(() => this.hoverClose(), 280)
  }
  private hoverClose() {
    clearTimeout(this.hoverT)
    if (this.hoverEl) this.hoverEl.style.display = 'none'
  }

  // ---------- fan: spread a crowded spot out around its centre ----------
  private fan: { keys: string[]; x: number; z: number; d0: number } | null = null
  private fanLines: any = null
  closeFan() {
    this.fan = null
    if (this.fanLines) this.fanLines.visible = false
  }
  private clusterClick(objs: Obj[]) {
    this.hoverClose()
    if (objs.length <= 10) {
      let x = 0,
        z = 0
      objs.forEach(o => {
        x += o.disp.x
        z += o.disp.z
      })
      this.fan = { keys: objs.map(o => o.key), x: x / objs.length, z: z / objs.length, d0: this.dist }
      return
    }
    this.fitPoints(
      objs.map(o => [o.data.lat, o.data.lon] as [number, number]),
      320,
      12,
    )
  }

  private ringGeo: any = null
  private live = true
  private recvT = performance.now()
  /** Live: carriers keep moving along their routes between updates. Off for the replay, which gives every position. */
  setLive(on: boolean) {
    this.live = on
    this.recvT = performance.now()
  }

  setData(carriers: W3Carrier[], places: W3Place[], selKey: string) {
    const T = this.T
    if (selKey !== this.selKey && this.fan && selKey && this.fan.keys.indexOf(selKey) < 0) this.closeFan()
    this.selKey = selKey
    this.recvT = performance.now()
    if (!this.ringGeo) this.ringGeo = new T.RingGeometry(0.92, 1.18, 48)
    const mkRing = () => {
      const r = new T.Mesh(
        this.ringGeo,
        new T.MeshBasicMaterial({
          color: '#22C55E',
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      )
      r.rotation.x = -Math.PI / 2
      r.renderOrder = 2
      this.scene.add(r)
      return r
    }
    const seenC: Record<string, boolean> = {}
    carriers.forEach((c, i) => {
      seenC[c.key] = true
      let o = this.carriers[c.key]
      const vt = c.kind === 'VESSEL' ? vesselType(c.vtype) : ''
      if (o && o.vt !== vt) {
        this.removeObj(this.carriers, c.key)
        o = undefined as any
      }
      if (!o) {
        const group = new T.Group()
        const model = this.makeModel(c.kind, seedOf(c.key), { type: 'carrier', key: c.key }, false, c.vtype)
        group.add(model)
        if (c.kind === 'FLIGHT') {
          const sh = new T.Mesh(
            new T.CircleGeometry(0.9, 16),
            new T.MeshBasicMaterial({ color: '#0F172A', transparent: true, opacity: 0.18, depthWrite: false }),
          )
          sh.rotation.x = -Math.PI / 2
          sh.renderOrder = 1
          sh.userData.shadow = true
          this.scene.add(sh)
          group.userData.shadow = sh
        }
        this.scene.add(group)
        o = this.carriers[c.key] = {
          key: c.key,
          group,
          model,
          label: this.makeLabel(() => this.onPick({ type: 'carrier', key: c.key })),
          kind: c.kind,
          data: c,
          pos: new T.Vector3(),
          bob: i * 1.7,
          ring: mkRing(),
          vt,
          disp: null,
          dyaw: 0,
          faded: false,
          hub: null,
          pts: null,
          rkey: null,
        }
      }
      if (o.rkey !== c.route) {
        o.rkey = c.route
        o.pts = c.route && c.route.length > 1 ? this.orient(c.route, c.leg) : null
      } else if (o.data.leg !== c.leg && c.route && c.route.length > 1) o.pts = this.orient(c.route, c.leg)
      o.data = c
      const p = this.carrierPos(c)
      o.pos.set(p.x, p.y, p.z)
    })
    Object.keys(this.carriers).forEach(k => {
      if (!seenC[k]) this.removeObj(this.carriers, k)
    })
    const seenP: Record<string, boolean> = {}
    places.forEach((p, i) => {
      seenP[p.key] = true
      let o = this.places[p.key]
      if (o && o.kind !== p.kind) {
        this.removeObj(this.places, p.key)
        o = undefined as any
      }
      if (!o) {
        const group = new T.Group()
        const model = this.makeModel(p.kind, 0, { type: 'place', key: p.key }, true)
        group.add(model)
        const gem = new T.Mesh(
          new T.OctahedronGeometry(0.45, 0),
          new T.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: 0.35, flatShading: true }),
        )
        gem.position.y = 2.4
        gem.userData.pick = { type: 'place', key: p.key }
        group.add(gem)
        group.userData.gem = gem
        this.scene.add(group)
        o = this.places[p.key] = {
          key: p.key,
          group,
          model,
          label: this.makeLabel(() => this.onPick({ type: 'place', key: p.key })),
          kind: p.kind,
          data: p,
          pos: new T.Vector3(),
          bob: i * 0.9,
          ring: mkRing(),
          vt: '',
          disp: null,
          dyaw: 0,
          faded: false,
          hub: null,
          pts: null,
          rkey: null,
        }
      }
      if (o.data.color !== p.color) {
        const gm = o.group.userData.gem.material
        gm.color.set(p.color)
        gm.emissive.set(p.color)
      }
      o.data = p
      o.pos.set(px(p.lon), LAND_TOP, pz(p.lat))
    })
    Object.keys(this.places).forEach(k => {
      if (!seenP[k]) this.removeObj(this.places, k)
    })
    // carriers waiting at the same port or airport stand in a tidy ring around it instead of a pile
    const groups: Record<string, W3Carrier[]> = {}
    carriers.forEach(c => {
      this.carriers[c.key].hub = null
      if (c.state !== 'UNDERWAY') {
        const g = Math.round(c.lat / 0.6) + ':' + Math.round(c.lon / 0.6)
        ;(groups[g] = groups[g] || []).push(c)
      }
    })
    Object.keys(groups).forEach(g => {
      const list = groups[g].sort((a, b) => a.key.localeCompare(b.key))
      let la = 0,
        lo = 0
      list.forEach(c => {
        la += c.lat
        lo += c.lon
      })
      la /= list.length
      lo /= list.length
      let near: W3Place | null = null,
        nd = 0.9
      places.forEach(p => {
        const d = Math.hypot(p.lat - la, p.lon - lo)
        if (d < nd) {
          nd = d
          near = p
        }
      })
      const np = near as W3Place | null
      if (!np && list.length < 2) return
      const cx = np ? np.lon : lo,
        cz = np ? np.lat : la
      list.forEach((c, i) => {
        this.carriers[c.key].hub = { x: px(cx), z: pz(cz), i, n: list.length, place: np ? np.key : '' }
      })
    })
    this.setFlows(carriers)
    if (this.sat) this.sat.setData(carriers, places, selKey)
  }

  private removeObj(map: Record<string, Obj>, k: string) {
    const o = map[k]
    this.scene.remove(o.group)
    if (o.group.userData.shadow) this.scene.remove(o.group.userData.shadow)
    if (o.ring) {
      this.scene.remove(o.ring)
      o.ring.material.dispose()
    }
    o.label.remove()
    if (this.fan) {
      this.fan.keys = this.fan.keys.filter(x => x !== k)
      if (this.fan.keys.length < 2) this.closeFan()
    }
    delete map[k]
  }

  /** Point on a route (in the direction of travel) at fraction f, and the heading there. */
  private routeAt(pts: { lat: number; lon: number; f: number }[], f: number) {
    let i = 1
    while (i < pts.length - 1 && pts[i].f < f) i++
    const a = pts[i - 1],
      b = pts[i]
    const g = Math.max(0, Math.min(1, (f - a.f) / Math.max(1e-9, b.f - a.f)))
    const ax = px(a.lon)
    let bx = px(b.lon)
    if (bx - ax > 180) bx -= 360
    if (ax - bx > 180) bx += 360
    const az = pz(a.lat),
      bz = pz(b.lat)
    return { x: ax + (bx - ax) * g, z: az + (bz - az) * g, yaw: Math.atan2(-(bx - ax), -(bz - az)) }
  }
  /** Where a carrier should be drawn now: its last position, moved on along its route since then, or its slot in a port ring or a fan. */
  private carrierTarget(o: Obj, now: number, s: number, wpp: number) {
    const c: W3Carrier = o.data
    const b = this.carrierPos(c)
    let x = b.x,
      y = b.y,
      z = b.z,
      yaw = b.yaw
    if (this.live && c.state === 'UNDERWAY' && o.pts && c.progress != null && c.speed && c.route) {
      const tot = c.route[c.route.length - 1][2]
      if (tot > 0) {
        const f = Math.min(1, c.progress + (((now - this.recvT) / 3.6e6) * c.speed) / tot)
        const a = this.routeAt(o.pts, c.progress),
          r = this.routeAt(o.pts, f)
        let dx = r.x - a.x
        if (dx > 180) dx -= 360
        if (dx < -180) dx += 360
        x += dx
        z += r.z - a.z
        yaw = r.yaw
        if (c.kind === 'FLIGHT') y = this.flightY(f)
      }
    }
    if (o.hub) {
      const hb = o.hub,
        a = -Math.PI / 2 + ((hb.i + 0.5) / hb.n) * Math.PI * 2
      const rad = s * (hb.place ? 2.3 : 1.25) * (1 + Math.max(0, hb.n - 6) * 0.12)
      x = hb.x + Math.cos(a) * rad
      z = hb.z + Math.sin(a) * rad
      // ships lie along the ring, planes and trucks face the middle
      yaw = c.kind === 'VESSEL' ? Math.atan2(Math.sin(a), -Math.cos(a)) : Math.atan2(Math.cos(a), Math.sin(a))
    }
    this.fanPos(o, wpp, (fx, fz) => {
      x = fx
      z = fz
    })
    return { x, y, z, yaw }
  }
  private fanPos(o: Obj, wpp: number, set: (x: number, z: number) => void) {
    const f = this.fan
    if (!f) return
    const i = f.keys.indexOf(o.key)
    if (i < 0) return
    const n = f.keys.length,
      a = -Math.PI / 2 + (i / n) * Math.PI * 2,
      r = wpp * (52 + n * 8)
    set(f.x + Math.cos(a) * r, f.z + Math.sin(a) * r)
  }
  private setFade(o: Obj, f: boolean) {
    if (o.faded === f) return
    o.faded = f
    o.model.traverse((m: any) => {
      if (m.userData.mk) m.material = this.modelMat(m.userData.mk, f)
    })
  }

  /** Points of a route in the direction of travel, with the travelled fraction of each point. */
  private orient(route: [number, number, number][], leg: string | null) {
    const tot = route[route.length - 1][2] || 1
    const pts = route.map(p => ({ lat: p[0], lon: p[1], f: p[2] / tot }))
    if (leg === 'B') {
      pts.reverse()
      pts.forEach(p => {
        p.f = 1 - p.f
      })
    }
    return pts
  }
  private flightY(f: number) {
    return LAND_TOP + 0.6 + Math.sin(Math.PI * Math.max(0, Math.min(1, f))) * 9
  }

  private carrierPos(c: W3Carrier) {
    let x = px(c.lon),
      z = pz(c.lat),
      y = c.kind === 'VESSEL' ? 0 : c.kind === 'TRUCK' ? LAND_TOP : LAND_TOP
    let yaw = -(c.heading || 0) * D2R
    const moving = c.state === 'UNDERWAY'
    if (c.route && c.route.length > 1) {
      const pts = this.orient(c.route, c.leg)
      const f = moving && c.progress != null ? c.progress : 0
      let i = 1
      while (i < pts.length - 1 && pts[i].f < f) i++
      const a = pts[i - 1],
        b = pts[i]
      let dx = px(b.lon) - px(a.lon)
      if (dx > 180) dx -= 360
      if (dx < -180) dx += 360
      const dz = pz(b.lat) - pz(a.lat)
      if (Math.abs(dx) + Math.abs(dz) > 1e-6) yaw = Math.atan2(-dx, -dz)
      if (c.kind === 'FLIGHT' && moving) y = this.flightY(f)
    }
    if (c.kind === 'FLIGHT' && !moving) y = LAND_TOP + 0.3
    return { x, y, z, yaw }
  }

  /** Route of the selected carrier: travelled part solid, the rest as moving dots. */
  setRoute(c: W3Carrier | null) {
    this.lastRoute = c
    if (this.sat) this.sat.setRoute(c)
    const T = this.T
    while (this.routeGroup.children.length) {
      const o = this.routeGroup.children.pop()
      o.geometry && o.geometry.dispose()
    }
    this.routeDots = null
    this.routeDone = null
    if (!c || !c.route || c.route.length < 2) return
    const pts = this.orient(c.route, c.leg)
    const moving = c.state === 'UNDERWAY'
    const prog = moving && c.progress != null ? c.progress : 0
    const yOf = (f: number) => (c.kind === 'FLIGHT' ? this.flightY(f) : c.kind === 'VESSEL' ? 0.12 : LAND_TOP + 0.08)
    // densify so flight arcs are smooth
    const dense: { x: number; z: number; f: number }[] = []
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      if (i > 0) {
        const a = pts[i - 1]
        let ax = px(a.lon),
          bx = px(p.lon)
        if (bx - ax > 180) bx -= 360
        if (ax - bx > 180) bx += 360
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, pz(p.lat) - pz(a.lat)) / 1.5))
        for (let s = 1; s <= steps; s++) {
          const g = s / steps
          let x = ax + (bx - ax) * g
          if (x > 180) x -= 360
          if (x < -180) x += 360
          dense.push({ x, z: pz(a.lat) + (pz(p.lat) - pz(a.lat)) * g, f: a.f + (p.f - a.f) * g })
        }
      } else dense.push({ x: px(p.lon), z: pz(p.lat), f: p.f })
    }
    const color = new T.Color(c.color)
    const dotGeo = new T.SphereGeometry(0.2, 8, 6)
    const mk = (list: { x: number; z: number; f: number }[], every: number) => {
      const pts: any[] = []
      list.forEach((d, i) => {
        if (i % every === 0) pts.push(new T.Vector3(d.x, yOf(d.f), d.z))
      })
      const mesh = new T.InstancedMesh(dotGeo, new T.MeshBasicMaterial({ color }), Math.max(1, pts.length))
      mesh.count = pts.length
      this.routeGroup.add(mesh)
      return { pts, mesh, len: pts.length }
    }
    // fine dots for the travelled part, marching dots for the part still to go
    const fine: { x: number; z: number; f: number }[] = []
    dense.forEach((d, i) => {
      if (i > 0) {
        const a = dense[i - 1]
        if (Math.abs(d.x - a.x) < 180)
          for (let k = 1; k < 3; k++)
            fine.push({
              x: a.x + ((d.x - a.x) * k) / 3,
              z: a.z + ((d.z - a.z) * k) / 3,
              f: a.f + ((d.f - a.f) * k) / 3,
            })
      }
      fine.push(d)
    })
    this.routeDone = mk(
      fine.filter(d => d.f <= prog + 1e-6),
      1,
    )
    this.routeDots = mk(
      dense.filter(d => d.f >= prog - 1e-6),
      1,
    )
    // end marker
    const end = dense[dense.length - 1]
    const pin = new T.Mesh(
      new T.CylinderGeometry(0.6, 0.6, 0.12, 24),
      new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.6 }),
    )
    pin.position.set(end.x, yOf(1) + 0.05, end.z)
    this.routeGroup.add(pin)
  }

  /** Route points in the direction of travel, every ~1.5 units, longitudes kept in -180..180. */
  private densePath(c: W3Carrier) {
    const pts = this.orient(c.route as [number, number, number][], c.leg)
    const dense: { x: number; z: number; f: number }[] = []
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      if (i > 0) {
        const a = pts[i - 1]
        const ax = px(a.lon)
        let bx = px(p.lon)
        if (bx - ax > 180) bx -= 360
        if (ax - bx > 180) bx += 360
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, pz(p.lat) - pz(a.lat)) / 1.5))
        for (let s = 1; s <= steps; s++) {
          const g = s / steps
          let x = ax + (bx - ax) * g
          if (x > 180) x -= 360
          if (x < -180) x += 360
          dense.push({ x, z: pz(a.lat) + (pz(p.lat) - pz(a.lat)) * g, f: a.f + (p.f - a.f) * g })
        }
      } else dense.push({ x: px(p.lon), z: pz(p.lat), f: p.f })
    }
    return dense
  }

  /** Show or hide the flow lines of all shipments. */
  setFlowsVisible(on: boolean) {
    if (this.sat) this.sat.setFlowsVisible(on)
    this.flowsOn = on
    this.flowGroup.visible = on
  }

  /** Every carrier's route as a dotted line in its flow colour (import, export...) with arrows moving in the direction of travel. */
  private setFlows(carriers: W3Carrier[]) {
    const T = this.T
    const list = carriers.filter(c => c.route && c.route.length > 1 && c.flowColor)
    const sig = list.map(c => c.key + ':' + c.flowColor + ':' + c.leg + ':' + (c.route as any[]).length).join('|')
    if (sig === this.flowSig) return
    this.flowSig = sig
    while (this.flowGroup.children.length) {
      const o = this.flowGroup.children.pop()
      o.geometry && o.geometry.dispose()
      o.material && o.material.dispose()
    }
    this.flowLine = null
    this.flowArrows = null
    if (!list.length) return
    const dots: { p: any; s: number; k: string; c: any }[] = []
    const pieces: { pts: any[]; seg: number[]; len: number; off: number; k: string; c: any }[] = []
    list.forEach((c, ci) => {
      const col = new T.Color(c.flowColor)
      const yOf = (f: number) => (c.kind === 'FLIGHT' ? this.flightY(f) : c.kind === 'VESSEL' ? 0.1 : LAND_TOP + 0.06)
      const d = this.densePath(c)
      let cur: any[] = []
      const flush = () => {
        if (cur.length > 1) {
          const seg = [0]
          for (let i = 1; i < cur.length; i++) seg.push(seg[i - 1] + cur[i].distanceTo(cur[i - 1]))
          pieces.push({ pts: cur, seg, len: seg[seg.length - 1], off: ci * 2.3, k: c.key, c: col })
        }
        cur = []
      }
      let acc = 0
      d.forEach((q, i) => {
        const v = new T.Vector3(q.x, yOf(q.f), q.z)
        if (i > 0 && Math.abs(q.x - d[i - 1].x) > 180) flush()
        if (cur.length) acc += v.distanceTo(cur[cur.length - 1])
        cur.push(v)
        if (acc >= 1.1 || i === 0) {
          acc = 0
          dots.push({ p: v, s: 1, k: c.key, c: col })
        }
      })
      flush()
    })
    const dm = new T.InstancedMesh(
      new T.SphereGeometry(0.16, 6, 4),
      new T.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.85 }),
      dots.length,
    )
    const m4 = new T.Matrix4()
    dots.forEach((d, i) => {
      m4.makeTranslation(d.p.x, d.p.y, d.p.z)
      dm.setMatrixAt(i, m4)
      dm.setColorAt(i, d.c)
    })
    dm.renderOrder = 2
    this.flowGroup.add(dm)
    this.flowLine = { mesh: dm, list: dots }
    // arrows: a flat chevron pointing to -z
    const sh = new T.Shape()
    sh.moveTo(0, -0.75)
    sh.lineTo(0.55, 0.35)
    sh.lineTo(0, 0.05)
    sh.lineTo(-0.55, 0.35)
    sh.lineTo(0, -0.75)
    const ag = new T.ShapeGeometry(sh)
    ag.rotateX(-Math.PI / 2)
    ag.rotateY(Math.PI)
    let n = 0
    pieces.forEach(pc => {
      n += Math.max(1, Math.floor(pc.len / 7))
    })
    const am = new T.InstancedMesh(ag, new T.MeshBasicMaterial({ color: '#FFFFFF', side: T.DoubleSide }), n)
    let j = 0
    pieces.forEach(pc => {
      const k = Math.max(1, Math.floor(pc.len / 7))
      for (let i = 0; i < k; i++) am.setColorAt(j++, pc.c)
    })
    am.renderOrder = 3
    this.flowGroup.add(am)
    this.flowArrows = { mesh: am, list: pieces, n }
    this.flowGroup.visible = this.flowsOn
    this.flowDs = -1
  }
  private flowDs = -1
  private flowSel = ''

  // ---------- close-up stage: one carrier or place on its own, with its cargo ----------
  /** Called when the user asks to look closer at the selected item (double-click, or zooming in past the limit). */
  onZoomIn: ((p: W3Pick) => void) | null = null
  /** Called when the user zooms out of the close-up. */
  onZoomOut: (() => void) | null = null
  /** Called when a cargo item is clicked in the close-up (null: clicked elsewhere). */
  onCargo: ((ref: string | null) => void) | null = null
  /** Called when a port or airport pin is double-clicked (or double-tapped). */
  onPortInfo: ((p: W3Port) => void) | null = null
  /** Ring the pin whose details are open (null: none). */
  /** the satellite globe while it is shown (it gets the same data and camera commands) */
  sat: any = null
  private homeCc = ''
  private lastRoute: W3Carrier | null = null
  private lastTrack: { lat: number; lon: number }[] | null = null
  satInfo() {
    const um = (y: number) => (Math.atan(Math.exp(0.8 * y * D2R)) - Math.PI / 4) / 0.4 / D2R
    return {
      carriers: Object.keys(this.carriers).map(k => this.carriers[k].data as W3Carrier),
      places: Object.keys(this.places).map(k => this.places[k].data as W3Place),
      selKey: this.selKey,
      ports: this.ports as W3Port[],
      kinds: this.portKinds ? Array.from(this.portKinds) : null,
      homeFit: this.homeFit,
      homeCc: this.homeCc,
      shapes: this.cShapes,
      labels: this.cLabels.map(c => ({ code: c.code, en: c.en, lon: c.x, lat: um(-c.z), size: c.size })),
      route: this.lastRoute,
      flows: this.flowsOn,
      track: this.lastTrack,
      pins: PORT_PIN,
      cname: countryName,
      view: { lat: um(-this.tz), lon: this.tx, dist: this.dist },
      pick: (p: W3Pick) => this.onPick(p),
      compass: () => this.compass,
    }
  }
  /** back from the satellite globe: look at the same place */
  satDone(v: { lat: number; lon: number; dist: number } | null) {
    this.sat = null
    this.overlay.style.visibility = ''
    if (v) {
      this.tx = v.lon
      this.tz = pz(v.lat)
      this.dist = Math.max(3, Math.min(320, v.dist))
      this.fly = null
      this.clamp()
    }
  }
  markPort(p: W3Port | null) {
    if (this.sat) this.sat.markPort(p)
    this.ports.forEach(q => {
      const d = q.el.firstChild as HTMLElement
      d.style.boxShadow =
        p && q.kind === p.kind && q.code === p.code
          ? '0 0 0 3px #F59E0B,0 1px 3px rgba(15,23,42,.35)'
          : '0 1px 3px rgba(15,23,42,.35)'
    })
  }
  private stage: Stage | null = null
  private inPush = 0
  private lastPick = { key: '', t: 0 }

  get closeUpOpen() {
    return !!this.stage
  }
  private stagePad = 0
  private stagePadY = 0
  /** Width in px covered by a panel on the right (negative: on the left), and height covered by a sheet at the bottom, so the close-up centres in the free part. */
  setStagePad(px: number, py = 0) {
    this.stagePad = px
    this.stagePadY = py
  }

  openCloseUp(spec: W3CloseUp) {
    const T = this.T
    const prev = this.stage
    const keep =
      prev && prev.spec.key === spec.key && prev.spec.kind === spec.kind
        ? { yaw: prev.yaw, pitch: prev.pitch, dist: prev.dist, auto: prev.auto }
        : null
    const focus = prev && keep ? prev.focus : null
    this.closeCloseUp()
    const kind = spec.kind
    const underway = spec.state === 'UNDERWAY'
    const air = kind === 'FLIGHT' && underway
    const sc = new T.Scene()
    const top = air ? '#2F7FD0' : '#6FA8DC',
      hor = air ? '#D6ECFA' : '#EAF3F8'
    sc.background = this.gradientTex(top, hor)
    sc.fog = new T.Fog(hor, 12, 34)
    sc.add(new T.HemisphereLight('#FFFFFF', kind === 'VESSEL' ? '#2D6A8F' : '#8C8270', 1.05))
    const sun = new T.DirectionalLight('#FFF3DE', 1.9)
    sun.position.set(-3.5, 7, 4.5)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.01
    const scam = sun.shadow.camera
    scam.left = -3.2
    scam.right = 3.2
    scam.top = 3.2
    scam.bottom = -3.2
    scam.near = 1
    scam.far = 20
    sc.add(sun)
    const fill = new T.DirectionalLight('#DDEBFF', 0.45)
    fill.position.set(4, 3, -4)
    sc.add(fill)
    const root = new T.Group()
    sc.add(root)
    const st: Stage = {
      spec,
      scene: sc,
      cam: new T.PerspectiveCamera(34, 1, 0.03, 120),
      root,
      yaw: 2.35,
      pitch: 0.4,
      dist: 4.4,
      minD: 1.1,
      maxD: 12,
      tgt: new T.Vector3(0, 0.4, 0),
      want: new T.Vector3(0, 0.4, 0),
      auto: true,
      carry: root,
      ov: document.createElement('div'),
      tags: [],
      units: [],
      mats: {},
      focus: null,
      home: 4.4,
      anim: [],
      out: 0,
    }
    st.ov.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'
    this.el.appendChild(st.ov)
    this.overlay.style.display = 'none'

    // the model itself
    const twin =
      kind === 'CUSTOMS' && spec.type === 'place' && spec.sub && spec.sub.indexOf('TWIN|') === 0
        ? spec.sub.split('|')
        : null
    const model = this.stageModel(twin ? 'CUSTOMS_X' : kind, spec.seed || 0, spec.vtype)
    root.add(model)
    // cargo and names move with ships and planes
    if (kind === 'VESSEL' || kind === 'FLIGHT') st.carry = model
    const carry = st.carry
    const slots: { p: number[]; type: string }[] = []
    const ground = (color: string, y = 0) => {
      const g = new T.Mesh(
        new T.CircleGeometry(40, 64),
        new T.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 }),
      )
      g.rotation.x = -Math.PI / 2
      g.position.y = y
      g.receiveShadow = true
      sc.add(g)
      return g
    }
    if (kind === 'VESSEL') {
      this.stageSea(st, underway, 0.05)
      model.userData.bob = true
      const s: number[][] = this.kitFor('VESSEL', spec.seed || 0, spec.vtype).slots || []
      s.forEach(p => slots.push({ p: [p[0], p[1], p[2]], type: 'BOX' }))
      this.decal(carry, spec.name.toUpperCase(), 0.9, 0.1, '#FFFFFF', null, [0.437, 0.23, -0.1], Math.PI / 2)
      this.decal(carry, spec.name.toUpperCase(), 0.9, 0.1, '#FFFFFF', null, [-0.437, 0.23, -0.1], -Math.PI / 2)
      this.decal(carry, spec.name.toUpperCase(), 0.56, 0.075, '#FFFFFF', null, [0, 0.25, 1.257], 0)
      st.yaw = 2.3
      st.dist = 4.6
      st.want.set(0, 0.45, 0)
    } else if (kind === 'FLIGHT') {
      // floor of the cargo deck, seen through the fuselage
      const floor = new T.Mesh(
        new T.BoxGeometry(0.34, 0.012, 1.52),
        new T.MeshStandardMaterial({ color: '#59616A', roughness: 0.7, metalness: 0.3 }),
      )
      floor.position.set(0, -0.036, -0.2)
      carry.add(floor)
      const lfloor = floor.clone()
      lfloor.scale.set(0.8, 1, 0.9)
      lfloor.position.set(0, -0.142, -0.17)
      carry.add(lfloor)
      for (let i = 0; i < 7; i++) slots.push({ p: [0, -0.03, -0.85 + i * 0.215], type: 'PMC' })
      for (let i = 0; i < 10; i++)
        [-1, 1].forEach(sd => slots.push({ p: [sd * 0.066, -0.136, -0.78 + i * 0.13], type: sd < 0 ? 'AKEL' : 'AKER' }))
      this.decal(carry, spec.name.toUpperCase(), 0.3, 0.055, '#1D4E89', null, [0.2145, -0.035, -0.95], Math.PI / 2)
      this.decal(carry, spec.name.toUpperCase(), 0.3, 0.055, '#1D4E89', null, [-0.2145, -0.035, -0.95], -Math.PI / 2)
      if (air) {
        this.stageClouds(st)
        model.userData.fly = true
      } else {
        root.position.y = 0.55
        this.gear(root)
        ground('#9CA3AB')
        this.apronLines(sc)
      }
      st.yaw = 2.0
      st.pitch = 0.32
      st.dist = 4.0
      st.want.set(0, root.position.y, -0.1)
    } else if (kind === 'TRUCK') {
      for (let i = 0; i < 7; i++)
        [-1, 1].forEach(sd => slots.push({ p: [sd * 0.15, 0.29, -0.42 + i * 0.205], type: 'PAL' }))
      const txt = (spec.sub || spec.name).toUpperCase()
      this.decal(root, txt, 1.2, 0.12, '#1D4E89', null, [0.343, 0.72, 0.24], Math.PI / 2)
      this.decal(root, txt, 1.2, 0.12, '#1D4E89', null, [-0.343, 0.72, 0.24], -Math.PI / 2)
      ground('#D8C9A6')
      this.stageRoad(st, underway)
      st.yaw = 2.2
      st.dist = 3.4
      st.want.set(0, 0.45, 0)
    } else {
      // a place: the building, a yard with the cargo, and a name board
      let yard = { x: -0.6, z: 0.95, cols: 6, rows: 3, dx: 0.3, dz: 0.34 }
      if (kind === 'PORT') {
        const land = new T.Mesh(
          new T.PlaneGeometry(80, 40),
          new T.MeshStandardMaterial({ color: '#B9B4A6', roughness: 0.95 }),
        )
        land.rotation.x = -Math.PI / 2
        land.position.set(0, 0, 0.56 - 20)
        land.receiveShadow = true
        sc.add(land)
        this.stageSea(st, false, -0.08, 0.56)
        const ship = this.stageModel('VESSEL', 1)
        ship.rotation.y = Math.PI / 2
        ship.position.set(0.1, -0.06, 1.06)
        ship.scale.setScalar(0.92)
        ship.userData.bob = true
        root.add(ship)
        yard = { x: 1.2, z: -0.95, cols: 4, rows: 5, dx: 0.3, dz: 0.34 }
      } else if (kind === 'AIRPORT') {
        ground('#C9C2AE')
        yard = { x: 1.35, z: -0.7, cols: 4, rows: 5, dx: 0.3, dz: 0.32 }
      } else {
        ground(kind === 'CUSTOMS' ? '#D9CDAE' : '#CFC8B4')
        const yp = new T.Mesh(
          new T.BoxGeometry(1.9, 0.02, 1.15),
          new T.MeshStandardMaterial({ color: '#8E949A', roughness: 0.9 }),
        )
        yp.position.set(0.15, 0.01, 1.3)
        yp.receiveShadow = true
        sc.add(yp)
      }
      const mode = spec.cargo.length && spec.cargo.every(c => c.mode === 'SEA') ? 'BOX' : 'MIX'
      for (let r = 0; r < yard.rows; r++)
        for (let c = 0; c < yard.cols; c++) {
          const p = [yard.x + c * yard.dx, 0.02, yard.z + r * yard.dz]
          slots.push({ p, type: mode === 'BOX' ? 'GBOX' : 'GPAL' })
        }
      if (twin) {
        model.scale.setScalar(0.72)
        model.position.set(-0.95, 0, -0.15)
        const m2 = this.stageModel('CUSTOMS_X', 0)
        m2.scale.setScalar(0.72)
        m2.position.set(0.95, 0, -0.15)
        root.add(m2)
        const box = (w: number, h: number, d: number, c: string, x: number, y: number, z: number) => {
          const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color: c, roughness: 0.8 }))
          m.position.set(x, y, z)
          m.castShadow = h > 0.02
          m.receiveShadow = true
          sc.add(m)
          return m
        }
        box(7, 0.01, 0.3, '#4A4F55', 0, 0.006, 0.6)
        for (let i = 0; i < 14; i++) box(0.012, 0.004, 0.12, '#F4F4F4', -3.25 + i * 0.5, 0.013, 0.6)
        // the border itself: a red and white line across the land, with a pillar on each side of the road
        for (let i = 0; i < 28; i++) box(0.05, 0.006, 0.25, i % 2 ? '#FFFFFF' : '#B91C1C', 0, 0.016, -3.5 + i * 0.25)
        ;[0.36, 0.84].forEach(z => box(0.07, 0.22, 0.07, '#E5E7EB', 0, 0.11, z))
        // a barrier on each side, closed towards the line
        ;[-1, 1].forEach(sd => {
          box(0.05, 0.2, 0.05, '#374151', sd * 0.38, 0.1, 0.4)
          box(0.025, 0.025, 0.15, '#DC2626', sd * 0.38, 0.17, 0.5)
          box(0.025, 0.025, 0.15, '#FFFFFF', sd * 0.38, 0.17, 0.65)
          box(0.025, 0.025, 0.1, '#DC2626', sd * 0.38, 0.17, 0.77)
        })
        // flag board of each country on a pole
        ;[
          [-1, twin[1], '#B91C1C'],
          [1, twin[2], '#7F1D1D'],
        ].forEach(([sd, cc, bg]) => {
          const x = (sd as number) * 1.75
          box(0.02, 1.3, 0.02, '#D8DCE0', x, 0.65, -0.55)
          if (cc)
            this.decal(sc, String(cc), 0.3, 0.19, '#FFFFFF', String(bg), [x + (sd as number) * -0.16, 1.18, -0.55], 0)
        })
        // the other side's name board
        const pm = new T.MeshStandardMaterial({ color: '#9AA3AB', metalness: 0.6, roughness: 0.35, envMap: this.env })
        ;[-0.42, 0.42].forEach(dx => {
          const m = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.36, 8), pm)
          m.position.set(1.3 + dx, 0.18, 0.8)
          m.castShadow = true
          sc.add(m)
        })
        this.decal(
          sc,
          (twin[3] || twin[2] || '') + (twin[4] ? ' · ' + twin[4] : ''),
          1.0,
          0.16,
          '#FFFFFF',
          '#7F1D1D',
          [1.3, 0.38, 0.804],
          0,
        )
      }
      // name board on two posts
      const bx = kind === 'PORT' || kind === 'AIRPORT' ? -1.15 : -1.3,
        bz = kind === 'PORT' ? 0.2 : kind === 'AIRPORT' ? 0.95 : 0.8
      const post = new T.MeshStandardMaterial({ color: '#9AA3AB', metalness: 0.6, roughness: 0.35, envMap: this.env })
      ;[-0.42, 0.42].forEach(dx => {
        const m = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.36, 8), post)
        m.position.set(bx + dx, 0.18, bz)
        m.castShadow = true
        sc.add(m)
      })
      this.decal(sc, spec.name, 1.0, 0.16, '#FFFFFF', '#0F3B57', [bx, 0.38, bz + 0.004], 0)
      st.yaw = twin ? 0.2 : 0.55
      st.pitch = 0.5
      st.dist = twin ? 6.2 : kind === 'OFFICE' ? 5.2 : 4.8
      st.want.set(kind === 'PORT' || kind === 'AIRPORT' ? 0.4 : 0, 0.35, 0.35)
    }
    this.placeCargo(st, slots, kind)
    st.home = st.dist
    if (keep) {
      st.yaw = keep.yaw
      st.pitch = keep.pitch
      st.dist = keep.dist
      st.auto = keep.auto
    }
    st.tgt.copy(st.want)
    this.stage = st
    this.resize()
    if (focus) this.focusCargo(focus)
  }

  closeCloseUp() {
    const st = this.stage
    if (!st) return
    this.stage = null
    st.ov.remove()
    // free what the stage made; models and materials shared with the map stay
    const keepG = new Set<any>(),
      keepM = new Set<any>()
    Object.keys(this.geos).forEach(k => {
      const p = this.geos[k]
      Object.keys(p).forEach(m => keepG.add(p[m]))
    })
    Object.keys(this.mats).forEach(k => keepM.add(this.mats[k]))
    st.scene.traverse((o: any) => {
      if (o.geometry && !keepG.has(o.geometry)) o.geometry.dispose()
      if (o.material && !keepM.has(o.material)) {
        if (o.material.map) o.material.map.dispose()
        o.material.dispose()
      }
    })
    if (st.scene.background && st.scene.background.dispose) st.scene.background.dispose()
    this.overlay.style.display = ''
    this.inPush = 0
  }

  /** Light up one shipment's cargo and dim the rest (null shows all). */
  focusCargo(ref: string | null) {
    const st = this.stage
    if (!st) return
    st.focus = ref
    Object.keys(st.mats).forEach(k => {
      const m = st.mats[k],
        dim = !!ref && k !== ref
      m.transparent = dim
      m.opacity = dim ? 0.28 : 1
      m.depthWrite = !dim
      m.needsUpdate = true
    })
    st.units.forEach(u => {
      if (u.edge) u.edge.visible = !ref || u.ref === ref
    })
    if (ref) {
      const us = st.units.filter(u => u.ref === ref)
      if (us.length) {
        const c = new this.T.Vector3()
        us.forEach(u => c.add(u.mesh.getWorldPosition(new this.T.Vector3())))
        c.multiplyScalar(1 / us.length)
        st.want.copy(c)
        st.dist = Math.min(st.dist, this.stageNear(st.spec.kind))
      }
    } else {
      st.want.copy(this.stageHome(st))
      st.dist = Math.max(st.dist, st.home)
    }
    st.tags.forEach(tg => {
      tg.el.style.opacity = !ref || tg.ref === ref ? '1' : '0.45'
    })
  }

  private stageNear(kind: string) {
    return kind === 'FLIGHT' ? 2.0 : kind === 'TRUCK' ? 2.2 : 2.8
  }
  private stageHome(st: Stage) {
    const T = this.T,
      k = st.spec.kind
    if (k === 'VESSEL') return new T.Vector3(0, 0.45, 0)
    if (k === 'FLIGHT') return new T.Vector3(0, st.root.position.y, -0.1)
    if (k === 'TRUCK') return new T.Vector3(0, 0.45, 0)
    return new T.Vector3(k === 'PORT' || k === 'AIRPORT' ? 0.4 : 0, 0.35, 0.35)
  }

  private kitFor(kind: string, seed: number, vtype?: string | null) {
    const T = this.T
    const vt = vesselType(vtype)
    const k = kind === 'VESSEL' ? 'VESSEL' + vt + (seed % 4) : kind
    if (!this.geos[k])
      this.geos[k] =
        kind === 'VESSEL'
          ? shipKit(T, (seed % 4) + 1, vt)
          : kind === 'FLIGHT'
            ? planeKit(T)
            : kind === 'TRUCK'
              ? truckKit(T)
              : placeKit(T, kind)
    return this.geos[k]
  }
  /** The same model as on the map, with see-through hulls for planes and trailers. */
  private stageModel(kind: string, seed: number, vtype?: string | null) {
    const T = this.T
    const parts = this.kitFor(kind, seed, vtype)
    const g = new T.Group()
    MKS.forEach(m => {
      if (!parts[m]) return
      let mat = this.modelMat(m)
      if (m === 'shell') {
        if (!this.mats.s_shell)
          this.mats.s_shell = new T.MeshStandardMaterial({
            vertexColors: true,
            envMap: this.env,
            envMapIntensity: 1.3,
            roughness: 0.12,
            metalness: 0.15,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
            side: T.DoubleSide,
          })
        mat = this.mats.s_shell
      }
      if (kind === 'FLIGHT' && m === 'glass') return
      const mesh = new T.Mesh(parts[m], mat)
      mesh.castShadow = m !== 'glass' && m !== 'shell'
      mesh.receiveShadow = true
      if (m === 'shell') mesh.renderOrder = 3
      g.add(mesh)
    })
    if (kind !== 'VESSEL' && kind !== 'FLIGHT' && kind !== 'TRUCK') g.rotation.y = Math.PI
    return g
  }
  private gradientTex(top: string, hor: string) {
    const T = this.T
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 256
    const x = c.getContext('2d')!
    const gr = x.createLinearGradient(0, 0, 0, 256)
    gr.addColorStop(0, top)
    gr.addColorStop(0.62, hor)
    gr.addColorStop(1, hor)
    x.fillStyle = gr
    x.fillRect(0, 0, 4, 256)
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace
    return t
  }
  /** Text painted on a surface: names on hulls, fuselages, trailers and boards. */
  private decal(
    parent: any,
    text: string,
    w: number,
    h: number,
    fg: string,
    bg: string | null,
    at: number[],
    ry: number,
  ) {
    const T = this.T
    const H = 96,
      W = Math.min(1024, Math.round((H * w) / h))
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const x = c.getContext('2d')!
    if (bg) {
      x.fillStyle = bg
      x.fillRect(0, 0, W, H)
      x.strokeStyle = 'rgba(255,255,255,.6)'
      x.lineWidth = 4
      x.strokeRect(4, 4, W - 8, H - 8)
    }
    let fs = H * 0.62
    x.font = `800 ${fs}px Poppins, Arial, sans-serif`
    const tw = x.measureText(text).width
    if (tw > W * 0.92) {
      fs *= (W * 0.92) / tw
      x.font = `800 ${fs}px Poppins, Arial, sans-serif`
    }
    x.fillStyle = fg
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText(text, W / 2, H / 2 + fs * 0.04)
    const tex = new T.CanvasTexture(c)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    const m = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshStandardMaterial({
        map: tex,
        transparent: !bg,
        roughness: 0.6,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        side: bg ? T.DoubleSide : T.FrontSide,
      }),
    )
    m.position.set(at[0], at[1], at[2])
    m.rotation.y = ry
    m.userData.own = true
    parent.add(m)
    return m
  }
  private stageSea(st: Stage, moving: boolean, y: number, fromZ?: number) {
    const T = this.T
    const geo = fromZ == null ? new T.PlaneGeometry(70, 70, 110, 110) : new T.PlaneGeometry(70, 30, 110, 48)
    geo.rotateX(-Math.PI / 2)
    if (fromZ != null) geo.translate(0, 0, fromZ + 15)
    const base = Float32Array.from(geo.attributes.position.array)
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        color: '#1B6A97',
        roughness: 0.22,
        metalness: 0.15,
        envMap: this.env,
        envMapIntensity: 0.9,
        flatShading: true,
      }),
    )
    mesh.position.y = y
    mesh.receiveShadow = true
    mesh.userData.own = true
    st.scene.add(mesh)
    // foam flecks drifting past a moving ship
    const fl = new T.InstancedMesh(
      new T.CircleGeometry(0.035, 8),
      new T.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.75 }),
      160,
    )
    fl.userData.own = true
    const r = rnd(5),
      flecks: number[][] = []
    for (let i = 0; i < 160; i++) {
      const side = r() < 0.5 ? -1 : 1
      flecks.push([moving ? side * (0.45 + r() * 1.6) : (r() - 0.5) * 12, (r() - 0.5) * 14, 0.6 + r() * 1.4])
    }
    st.scene.add(fl)
    const pos = geo.attributes.position
    const m4 = new T.Matrix4(),
      q = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0)),
      v = new T.Vector3(),
      sv = new T.Vector3()
    const spd = moving ? 1.2 : 0
    const wave = (x: number, z: number, t: number) =>
      0.03 * Math.sin(x * 1.3 + t * 1.1) +
      0.022 * Math.sin((z + t * spd) * 1.9 + x * 0.35 + t * 1.4) +
      0.012 * Math.sin((z + t * spd) * 4.1 - x * 2.2 + t * 2.3)
    let n = 0
    st.anim.push((t: number) => {
      if ((n++ & 1) === 0) {
        for (let i = 0; i < pos.count; i++) pos.setY(i, wave(base[i * 3], base[i * 3 + 2], t))
        pos.needsUpdate = true
      }
      flecks.forEach((f, i) => {
        const z = moving ? ((((f[1] + t * spd + 7) % 14) + 14) % 14) - 7 : f[1]
        if (fromZ != null && z < fromZ + 0.1) {
          sv.setScalar(0)
        } else sv.setScalar(f[2] * (moving ? 1 : 0.6))
        v.set(f[0], y + wave(f[0], z, t) + 0.006, z)
        m4.compose(v, q, sv)
        fl.setMatrixAt(i, m4)
      })
      fl.instanceMatrix.needsUpdate = true
    })
  }
  private stageClouds(st: Stage) {
    const T = this.T
    const r = rnd(11)
    const parts: any[] = []
    for (let i = 0; i < 6; i++)
      parts.push(
        part(
          T,
          new T.IcosahedronGeometry(0.5 + r() * 0.4, 1),
          '#FFFFFF',
          M(T, (r() - 0.5) * 1.8, (r() - 0.3) * 0.3, (r() - 0.5) * 1.0, 0, 0, 0, 1.3, 0.75, 1),
        ),
      )
    const geo = merge(T, parts)
    const mat = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 0,
      flatShading: true,
      transparent: true,
      opacity: 0.95,
    })
    const N = 26
    const im = new T.InstancedMesh(geo, mat, N)
    im.userData.own = true
    const list: number[][] = []
    for (let i = 0; i < N; i++) {
      const sd = r() < 0.5 ? -1 : 1
      list.push([sd * (1.6 + r() * 10), -2.2 - r() * 2.2, (r() - 0.5) * 40, 0.7 + r() * 1.0])
    }
    st.scene.add(im)
    const m4 = new T.Matrix4(),
      q = new T.Quaternion(),
      v = new T.Vector3(),
      sv = new T.Vector3()
    st.anim.push((t: number) => {
      list.forEach((c, i) => {
        const z = ((((c[2] + t * 2.4 + 20) % 40) + 40) % 40) - 20
        v.set(c[0], c[1], z)
        sv.setScalar(c[3])
        m4.compose(v, q, sv)
        im.setMatrixAt(i, m4)
      })
      im.instanceMatrix.needsUpdate = true
    })
    // a far sea below the clouds
    const sea = new T.Mesh(
      new T.CircleGeometry(60, 48),
      new T.MeshStandardMaterial({ color: '#2B78AE', roughness: 0.5 }),
    )
    sea.rotation.x = -Math.PI / 2
    sea.position.y = -7
    sea.userData.own = true
    st.scene.add(sea)
  }
  private stageRoad(st: Stage, moving: boolean) {
    const T = this.T
    const road = new T.Mesh(
      new T.PlaneGeometry(1.5, 80),
      new T.MeshStandardMaterial({ color: '#3A3F45', roughness: 0.9 }),
    )
    road.rotation.x = -Math.PI / 2
    road.position.set(0, 0.004, 0)
    road.receiveShadow = true
    road.userData.own = true
    st.scene.add(road)
    ;[-0.7, 0.7].forEach(x => {
      const e = new T.Mesh(new T.PlaneGeometry(0.03, 80), new T.MeshBasicMaterial({ color: '#E8E8E8' }))
      e.rotation.x = -Math.PI / 2
      e.position.set(x, 0.006, 0)
      e.userData.own = true
      st.scene.add(e)
    })
    const N = 40
    const dash = new T.InstancedMesh(new T.PlaneGeometry(0.035, 0.4), new T.MeshBasicMaterial({ color: '#F2C230' }), N)
    dash.userData.own = true
    st.scene.add(dash)
    const posts = new T.InstancedMesh(
      new T.BoxGeometry(0.04, 0.22, 0.04),
      new T.MeshStandardMaterial({ color: '#E9ECEF', roughness: 0.6 }),
      N,
    )
    posts.castShadow = true
    posts.userData.own = true
    st.scene.add(posts)
    const m4 = new T.Matrix4(),
      q = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0)),
      q0 = new T.Quaternion(),
      v = new T.Vector3(),
      one = new T.Vector3(1, 1, 1)
    const spd = moving ? 3.2 : 0
    st.anim.push((t: number) => {
      for (let i = 0; i < N; i++) {
        const z = ((((i * 1.0 + t * spd) % N) + N) % N) - N / 2
        v.set(0, 0.007, z)
        m4.compose(v, q, one)
        dash.setMatrixAt(i, m4)
        v.set(i % 2 ? 0.95 : -0.95, 0.11, ((((i * 2.0 + t * spd) % (N * 2)) + N * 2) % (N * 2)) - N)
        m4.compose(v, q0, one)
        posts.setMatrixAt(i, m4)
      }
      dash.instanceMatrix.needsUpdate = true
      posts.instanceMatrix.needsUpdate = true
    })
  }
  private apronLines(sc: any) {
    const T = this.T
    const mat = new T.MeshBasicMaterial({ color: '#F2C230' })
    const l = new T.Mesh(new T.PlaneGeometry(0.04, 30), mat)
    l.rotation.x = -Math.PI / 2
    l.position.set(0, 0.003, 0)
    l.userData.own = true
    sc.add(l)
    const c = new T.Mesh(new T.PlaneGeometry(6, 0.04), mat)
    c.rotation.x = -Math.PI / 2
    c.position.set(0, 0.003, -1.1)
    c.userData.own = true
    sc.add(c)
  }
  /** Landing gear for a plane on the ground (the plane sits 0.55 above the apron). */
  private gear(root: any) {
    const T = this.T
    const metal = this.modelMat('metal'),
      dark = this.modelMat('dark')
    const add = (x: number, z: number, h: number, n: number) => {
      const s = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, h, 8), metal)
      s.position.set(x, -0.2 - h / 2, z)
      s.castShadow = true
      s.userData.own = true
      root.add(s)
      for (let i = 0; i < n; i++) {
        const w = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, 0.04, 16), dark)
        w.rotation.z = Math.PI / 2
        w.position.set(x + (i - (n - 1) / 2) * 0.05, -0.495, z)
        w.castShadow = true
        w.userData.own = true
        root.add(w)
      }
    }
    add(0, -0.95, 0.24, 2)
    add(-0.22, 0.05, 0.24, 2)
    add(0.22, 0.05, 0.24, 2)
  }
  /** Cargo units: the shipments' own units in their colours, the rest of the load in plain colours. */
  private placeCargo(st: Stage, slots: { p: number[]; type: string }[], kind: string) {
    const T = this.T
    const geo: Record<string, any> = {}
    const shape = (type: string) => {
      if (geo[type]) return geo[type]
      let g: any
      if (type === 'BOX') g = new T.BoxGeometry(0.131, 0.106, 0.249)
      else if (type === 'GBOX') {
        g = new T.BoxGeometry(0.15, 0.13, 0.3)
        g.translate(0, 0.065, 0)
      } else if (type === 'PMC')
        g = prism(
          T,
          [
            [-0.12, 0],
            [0.12, 0],
            [0.12, 0.1],
            [0.08, 0.15],
            [-0.08, 0.15],
            [-0.12, 0.1],
          ],
          0.19,
        )
      else if (type === 'AKER')
        g = prism(
          T,
          [
            [-0.05, 0],
            [0.035, 0],
            [0.058, 0.035],
            [0.058, 0.1],
            [-0.05, 0.1],
          ],
          0.115,
        )
      else if (type === 'AKEL')
        g = prism(
          T,
          [
            [-0.035, 0],
            [0.05, 0],
            [0.05, 0.1],
            [-0.058, 0.1],
            [-0.058, 0.035],
          ],
          0.115,
        )
      else {
        g = new T.BoxGeometry(0.24, 0.24, 0.17)
        g.translate(0, 0.16, 0)
      } // PAL / GPAL: load on a pallet
      g.userData = { own: true }
      return (geo[type] = g)
    }
    const pallet = new T.BoxGeometry(0.26, 0.04, 0.19)
    pallet.translate(0, 0.02, 0)
    const palMat = new T.MeshStandardMaterial({ color: '#A57A4B', roughness: 0.9 })
    const plainCols =
      kind === 'FLIGHT' ? ['#AEB6BF', '#C3CAD1', '#9AA3AD'] : ['#C8A46E', '#BF9960', '#D2B07A', '#B8C0C8']
    const plain: any[] = plainCols.map(
      c =>
        new T.MeshStandardMaterial({
          color: c,
          roughness: 0.75,
          metalness: c[1] === 'A' || c[1] === '9' ? 0.4 : 0,
          envMap: this.env,
          envMapIntensity: 0.5,
        }),
    )
    const units: string[] = []
    st.spec.cargo.forEach(c => {
      for (let i = 0; i < Math.max(1, c.units); i++) units.push(c.ref)
    })
    const free = slots.slice()
    const used: { slot: { p: number[]; type: string }; ref: string | null }[] = []
    units.forEach(ref => {
      const s = free.shift()
      if (s) used.push({ slot: s, ref })
    })
    // the rest of the hold or yard is partly full with other cargo (ships already carry their own stacks)
    if (kind !== 'VESSEL') {
      const r = rnd(units.length + 3)
      free.forEach(s => {
        if (r() < (kind === 'FLIGHT' || kind === 'TRUCK' ? 0.55 : 0.35)) used.push({ slot: s, ref: null })
      })
    }
    const pos = new T.Vector3()
    used.forEach((u, n) => {
      const c = u.ref ? st.spec.cargo.find(x => x.ref === u.ref) : null
      let type = u.slot.type
      if (type === 'GPAL' && c && c.mode === 'SEA') type = 'GBOX'
      let mat: any
      if (c) {
        if (!st.mats[c.ref])
          st.mats[c.ref] = new T.MeshStandardMaterial({
            color: c.color,
            emissive: c.color,
            emissiveIntensity: 0.22,
            roughness: 0.45,
            metalness: 0.1,
            envMap: this.env,
            envMapIntensity: 0.6,
          })
        mat = st.mats[c.ref]
      } else mat = plain[n % plain.length]
      const g = new T.Group()
      g.position.set(u.slot.p[0], u.slot.p[1], u.slot.p[2])
      if (type === 'BOX' && c) g.position.y += 0.002
      const mesh = new T.Mesh(shape(type), mat)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData.cargo = c ? c.ref : null
      g.add(mesh)
      if (type === 'PAL' || type === 'GPAL') {
        const p = new T.Mesh(pallet, palMat)
        p.castShadow = true
        p.receiveShadow = true
        g.add(p)
      }
      let edge: any = null
      if (c) {
        edge = new T.LineSegments(
          new T.EdgesGeometry(shape(type)),
          new T.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.9 }),
        )
        edge.userData.own = true
        g.add(edge)
      }
      st.carry.add(g)
      if (c) st.units.push({ ref: c.ref, mesh, edge })
    })
    // a tag over each shipment's first unit
    st.spec.cargo.forEach(c => {
      const u = st.units.find(x => x.ref === c.ref)
      if (!u) return
      u.mesh.updateWorldMatrix(true, false)
      pos.set(0, 0, 0)
      u.mesh.localToWorld(pos)
      const el = document.createElement('div')
      el.style.cssText =
        'position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;transform:translate(-50%,-100%);white-space:nowrap;will-change:transform;transition:opacity .2s'
      const esc = (s: string) =>
        s.replace(
          /[&<>"']/g,
          ch => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as any)[ch],
        )
      el.innerHTML =
        `<div style="display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.95);border-radius:999px;padding:3px 9px 3px 4px;box-shadow:0 2px 8px rgba(0,0,0,.3);font:600 11px/1.2 'Poppins',sans-serif;color:#0F172A;border:2px solid ${c.color}">` +
        `<span style="width:14px;height:14px;border-radius:4px;background:${c.color}"></span><b translate="no">${esc(c.ref)}</b><span translate="no" style="color:#475569">${esc(c.label)}</span></div>` +
        `<div style="width:2px;height:16px;background:${c.color};margin:0 auto"></div>`
      el.addEventListener('click', e => {
        e.stopPropagation()
        this.focusCargo(this.stage && this.stage.focus === c.ref ? null : c.ref)
        if (this.onCargo) this.onCargo(this.stage ? this.stage.focus : null)
      })
      st.ov.appendChild(el)
      const top = new T.Box3().setFromObject(u.mesh)
      st.tags.push({ ref: c.ref, el, pos: st.carry.worldToLocal(new T.Vector3(pos.x, top.max.y + 0.02, pos.z)) })
    })
  }
  private stagePick(cx: number, cy: number) {
    const st = this.stage
    if (!st) return
    const T = this.T
    const r = this.renderer.domElement.getBoundingClientRect()
    const v = new T.Vector2(((cx - r.left) / r.width) * 2 - 1, (-(cy - r.top) / r.height) * 2 + 1)
    const rc = new T.Raycaster()
    rc.setFromCamera(v, st.cam)
    const hit = rc.intersectObjects(
      st.units.map(u => u.mesh),
      false,
    )[0]
    const ref = hit ? hit.object.userData.cargo : null
    this.focusCargo(ref && st.focus !== ref ? ref : null)
    if (this.onCargo) this.onCargo(st.focus)
  }
  private stageFrame(t: number, dt: number) {
    const st = this.stage!
    const T = this.T
    if (st.auto) st.yaw += dt * 0.1
    st.tgt.lerp(st.want, Math.min(1, dt * 4))
    const cam = st.cam
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    const ox = this.stagePad && w > 700 ? this.stagePad / 2 : 0,
      oy = this.stagePadY ? Math.min(this.stagePadY, h * 0.6) / 2 : 0
    if (ox || oy) cam.setViewOffset(w, h, ox, oy, w, h)
    else if (cam.view) cam.clearViewOffset()
    const cp = Math.cos(st.pitch),
      sp = Math.sin(st.pitch)
    // tall, narrow screens (phones): step back so the whole model fits across
    const dd = st.dist * Math.max(1, Math.min(2.6, (1.3 * h) / Math.max(1, w)))
    cam.position.set(st.tgt.x + Math.sin(st.yaw) * cp * dd, st.tgt.y + sp * dd, st.tgt.z + Math.cos(st.yaw) * cp * dd)
    if (cam.position.y < 0.08) cam.position.y = 0.08
    cam.lookAt(st.tgt)
    st.anim.forEach(f => f(t, dt))
    st.root.children.forEach((c: any) => {
      if (c.userData.bob) {
        c.position.y =
          (c.userData.y0 == null ? (c.userData.y0 = c.position.y) : c.userData.y0) + Math.sin(t * 1.3) * 0.015
        c.rotation.z = Math.sin(t * 0.9) * 0.012
        c.rotation.x = Math.sin(t * 0.7) * 0.006
      }
      if (c.userData.fly) {
        c.position.y = Math.sin(t * 0.8) * 0.03
        c.rotation.z = Math.sin(t * 0.4) * 0.03
      }
    })
    if (st.focus) {
      const m = st.mats[st.focus]
      if (m) m.emissiveIntensity = 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(t * 4))
    }
    // tags follow their cargo, pushed up when they would overlap
    const v = new T.Vector3()
    const pl: { x: number; y: number }[] = []
    const order = st.tags.slice().sort((a, b) => (a.ref === st.focus ? -1 : 0) - (b.ref === st.focus ? -1 : 0))
    order.forEach(tg => {
      v.copy(tg.pos)
      st.carry.localToWorld(v)
      v.project(cam)
      if (v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1) {
        tg.el.style.display = 'none'
        return
      }
      let x = ((v.x + 1) / 2) * w,
        y = ((1 - v.y) / 2) * h
      for (let k = 0; k < 6 && pl.some(p => Math.abs(p.x - x) < 120 && Math.abs(p.y - y) < 24); k++) y -= 26
      pl.push({ x, y })
      tg.el.style.display = 'block'
      tg.el.style.zIndex = tg.ref === st.focus ? '5' : '1'
      tg.el.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
    })
    this.renderer.render(st.scene, cam)
  }

  // ---------- camera ----------
  flyTo(lat: number, lon: number, dist?: number) {
    if (this.sat) return this.sat.flyTo(lat, lon, dist)
    const to = [px(lon), pz(lat), dist == null ? this.dist : Math.max(3, Math.min(320, dist))]
    this.fly = { from: [this.tx, this.tz, this.dist], to, t: 0, d: 1100 }
  }
  fitPoints(pts: [number, number][], maxDist = 320, minDist = 22, pad = 1.2) {
    if (this.sat) return this.sat.fitPoints(pts, maxDist, minDist, pad)
    if (!pts.length) return
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9
    pts.forEach(p => {
      const x = px(p[1]),
        z = pz(p[0])
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      z0 = Math.min(z0, z)
      z1 = Math.max(z1, z)
    })
    const w = Math.max(x1 - x0, 6),
      h = Math.max(z1 - z0, 4)
    const aspect = this.el.clientWidth / Math.max(1, this.el.clientHeight)
    const t = Math.tan((FOV / 2) * D2R)
    const d = Math.max(w / (2 * t * aspect), (h * 1.35) / (2 * t)) * pad
    this.fly = {
      from: [this.tx, this.tz, this.dist],
      to: [(x0 + x1) / 2, (z0 + z1) / 2 + h * 0.05, Math.max(minDist, Math.min(maxDist, d))],
      t: 0,
      d: 1100,
    }
  }
  zoomBy(f: number) {
    if (this.sat) return this.sat.zoomBy(f)
    this.fly = {
      from: [this.tx, this.tz, this.dist],
      to: [this.tx, this.tz, Math.max(3, Math.min(320, this.dist * f))],
      t: 0,
      d: 350,
    }
  }
  resetTilt() {
    this.yaw = 0
    this.pitch = PITCH_HOME
    this.aim = null
  }
  /** tilt by some degrees: negative lowers the camera toward the horizon, positive looks more from above */
  tiltBy(deg: number) {
    if (this.sat) return this.sat.tiltBy(deg)
    const a = this.aim || { yaw: this.yaw, pitch: this.pitch }
    this.aim = { yaw: a.yaw, pitch: Math.max(PITCH_MIN, Math.min(PITCH_MAX, a.pitch + deg * D2R)) }
  }
  /** turn the map around the point in the middle of the view */
  turnBy(deg: number) {
    if (this.sat) return this.sat.turnBy(deg)
    const a = this.aim || { yaw: this.yaw, pitch: this.pitch }
    this.aim = { yaw: a.yaw + deg * D2R, pitch: a.pitch }
  }
  /** north up again, at the usual tilt */
  resetView() {
    if (this.sat) return this.sat.resetView()
    const w = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw))
    this.aim = { yaw: this.yaw - w, pitch: PITCH_HOME }
  }
  /** an element that turns with the map so its top points north */
  setCompass(el: HTMLElement | null) {
    this.compass = el
  }

  private resize() {
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    if (this.stage) {
      this.stage.cam.aspect = w / h
      this.stage.cam.updateProjectionMatrix()
    }
  }

  // ---------- input ----------
  private handlers: [any, string, any][] = []
  private on(t: any, ev: string, fn: any, opt?: any) {
    t.addEventListener(ev, fn, opt)
    this.handlers.push([t, ev, fn])
  }
  private unbind() {
    this.handlers.forEach(h => h[0].removeEventListener(h[1], h[2]))
    this.handlers = []
  }
  private bindInput() {
    const c = this.renderer.domElement
    const ptrs: Record<number, { x: number; y: number; dx?: number; dy?: number }> = {}
    let start: { x: number; y: number; moved: boolean; rot: boolean } | null = null
    let pinch = 0,
      pinchAng = 0
    const pan = (dx: number, dy: number) => {
      const k = (this.dist * 2 * Math.tan((FOV / 2) * D2R)) / Math.max(1, this.el.clientHeight)
      const cs = Math.cos(this.yaw),
        sn = Math.sin(this.yaw)
      const mx = -dx * k,
        mz = (-dy * k) / Math.max(0.5, Math.sin(this.pitch))
      this.tx += mx * cs + mz * sn
      this.tz += -mx * sn + mz * cs
      this.clamp()
    }
    this.on(c, 'contextmenu', (e: Event) => e.preventDefault())
    this.on(c, 'pointerdown', (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId)
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY }
      const ids = Object.keys(ptrs)
      if (ids.length === 1)
        start = { x: e.clientX, y: e.clientY, moved: false, rot: e.button === 2 || e.ctrlKey || e.shiftKey }
      if (this.stage) this.stage.auto = false
      this.aim = null
      if (ids.length === 2) {
        const a = ptrs[+ids[0]],
          b = ptrs[+ids[1]]
        pinch = Math.hypot(a.x - b.x, a.y - b.y)
        pinchAng = Math.atan2(b.y - a.y, b.x - a.x)
        if (start) start.moved = true
      }
      this.fly = null
    })
    this.on(c, 'pointermove', (e: PointerEvent) => {
      const p = ptrs[e.pointerId]
      if (!p) return
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y
      p.x = e.clientX
      p.y = e.clientY
      p.dx = dx
      p.dy = dy
      const ids = Object.keys(ptrs)
      if (ids.length === 2) {
        const a = ptrs[+ids[0]],
          b = ptrs[+ids[1]]
        const d = Math.hypot(a.x - b.x, a.y - b.y),
          ang = Math.atan2(b.y - a.y, b.x - a.x)
        const o = a === p ? b : a
        // two fingers moving up or down together tilt the view
        if (
          !this.stage &&
          pinch > 0 &&
          Math.abs(d - pinch) < 4 &&
          Math.abs(dy) > 1.5 * Math.abs(dx) &&
          (o.dy || 0) * dy > 0 &&
          Math.abs(o.dy || 0) > 1.5 * Math.abs(o.dx || 0)
        ) {
          this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.pitch + dy * 0.004))
          pinch = d
          pinchAng = ang
          return
        }
        const st = this.stage
        if (st) {
          if (pinch > 0) this.stageZoom(pinch / d)
          st.yaw -= ang - pinchAng
          pinch = d
          pinchAng = ang
          return
        }
        if (pinch > 0) {
          const f = pinch / d
          // pinching in at the closest zoom with something selected opens its close-up
          if (f < 0.995 && this.dist <= 3.05 && this.selKey && this.onZoomIn) {
            if (++this.inPush >= 6) {
              this.inPush = 0
              pinch = 0
              this.onZoomIn({ type: this.carriers[this.selKey] ? 'carrier' : 'place', key: this.selKey })
              return
            }
          } else if (f > 1.005) this.inPush = 0
          this.dist = Math.max(3, Math.min(320, this.dist * f))
        }
        this.yaw += ang - pinchAng
        pinch = d
        pinchAng = ang
        pan(dx / 2, dy / 2)
        return
      }
      if (!start) return
      if (Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) > 5) start.moved = true
      const st = this.stage
      if (st) {
        st.yaw -= dx * 0.008
        st.pitch = Math.max(0.04, Math.min(1.45, st.pitch + dy * 0.006))
        return
      }
      if (start.rot) {
        this.yaw -= dx * 0.006
        this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.pitch + dy * 0.005))
      } else pan(dx, dy)
    })
    const up = (e: PointerEvent) => {
      const was = start
      delete ptrs[e.pointerId]
      if (!Object.keys(ptrs).length) {
        if (was && !was.moved && e.type === 'pointerup') {
          if (this.stage) this.stagePick(e.clientX, e.clientY)
          else this.pick(e.clientX, e.clientY)
        }
        start = null
        pinch = 0
      }
    }
    this.on(c, 'pointerup', up)
    this.on(c, 'pointercancel', up)
    this.on(
      c,
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault()
        this.fly = null
        const f = Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0012))
        if (this.stage) {
          this.stage.auto = false
          this.stageZoom(f)
          return
        }
        // pushing in at the closest zoom with something selected opens its close-up
        if (f < 1 && this.dist <= 3.05 && this.selKey && this.onZoomIn) {
          if (++this.inPush >= 4) {
            this.inPush = 0
            this.onZoomIn({ type: this.carriers[this.selKey] ? 'carrier' : 'place', key: this.selKey })
          }
        } else this.inPush = 0
        this.dist = Math.max(3, Math.min(320, this.dist * f))
      },
      { passive: false },
    )
  }
  private stageZoom(f: number) {
    const st = this.stage!
    if (f > 1 && st.dist >= st.maxD - 0.01) {
      if (++st.out >= 4 && this.onZoomOut) {
        st.out = 0
        this.onZoomOut()
      }
      return
    }
    st.out = 0
    st.dist = Math.max(st.minD, Math.min(st.maxD, st.dist * f))
  }
  private clamp() {
    this.tx = Math.max(-200, Math.min(200, this.tx))
    this.tz = Math.max(-YMAX, Math.min(YMAX, this.tz))
  }
  private pick(cx: number, cy: number) {
    const T = this.T
    const r = this.renderer.domElement.getBoundingClientRect()
    const v = new T.Vector2(((cx - r.left) / r.width) * 2 - 1, (-(cy - r.top) / r.height) * 2 + 1)
    const rc = new T.Raycaster()
    rc.setFromCamera(v, this.camera)
    const objs: any[] = []
    Object.keys(this.carriers).forEach(k => objs.push(this.carriers[k].group))
    Object.keys(this.places).forEach(k => objs.push(this.places[k].group))
    const hit = rc
      .intersectObjects(
        objs.filter(o => o.visible),
        true,
      )
      .find((h: any) => h.object.userData.pick)
    if (!hit) {
      this.closeFan()
      this.hoverClose()
      return
    }
    const p: W3Pick = hit.object.userData.pick
    const now = performance.now()
    const dbl = this.lastPick.key === p.key && now - this.lastPick.t < 450
    this.lastPick = { key: p.key, t: now }
    this.onPick(p)
    if (dbl && this.onZoomIn) this.onZoomIn(p)
  }

  // ---------- live motion: foam wakes behind ships, contrails behind planes ----------
  private sCur = 0
  private foam: any = null
  private trail: any = null
  private motionFx(t: number, s: number) {
    const T = this.T
    if (!this.foam) {
      const fg = new T.CircleGeometry(1, 10)
      fg.rotateX(-Math.PI / 2)
      this.foam = new T.InstancedMesh(
        fg,
        new T.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.85, depthWrite: false }),
        40 * 20,
      )
      this.foam.renderOrder = 1
      this.foam.frustumCulled = false
      this.scene.add(this.foam)
      this.trail = new T.InstancedMesh(
        new T.SphereGeometry(1, 8, 6),
        new T.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.8, depthWrite: false }),
        40 * 2 * 16,
      )
      this.trail.renderOrder = 1
      this.trail.frustumCulled = false
      this.scene.add(this.trail)
    }
    const m4 = new T.Matrix4(),
      q = new T.Quaternion(),
      up = new T.Vector3(0, 1, 0),
      v = new T.Vector3(),
      sc = new T.Vector3()
    const white = new T.Color('#FFFFFF'),
      sea = new T.Color('#2C9ADB'),
      sky = new T.Color('#CFEAF7'),
      col = new T.Color()
    let nf = 0,
      nt = 0
    Object.keys(this.carriers).forEach(k => {
      const o = this.carriers[k],
        c: W3Carrier = o.data,
        g = o.group
      if (!g.visible || c.state !== 'UNDERWAY' || o.hub) return
      const cs = Math.cos(o.dyaw),
        sn = Math.sin(o.dyaw),
        gs = g.scale.x
      // local (x, z) behind the model -> world, turned with the model's heading
      const at = (lx: number, ly: number, lz: number) =>
        v.set(g.position.x + (lx * cs + lz * sn) * gs, g.position.y + ly * gs, g.position.z + (-lx * sn + lz * cs) * gs)
      if (c.kind === 'VESSEL' && nf + 18 <= 800) {
        for (let i = 0; i < 18; i++) {
          const p = (t * 0.32 + i / 18) % 1,
            arm = i % 3
          const lz = 1.25 + p * 3.4,
            lx = arm === 2 ? Math.sin(p * 9 + i) * 0.05 : (arm ? 1 : -1) * (0.14 + p * 0.85)
          at(lx, 0, lz)
          v.y = 0.035 + i * 0.0004
          sc.setScalar(gs * (arm === 2 ? 0.2 + p * 0.25 : 0.1 + p * 0.3))
          m4.compose(v, q.identity(), sc)
          this.foam.setMatrixAt(nf, m4)
          col.copy(white).lerp(sea, Math.pow(p, 0.6))
          this.foam.setColorAt(nf, col)
          nf++
        }
      } else if (c.kind === 'FLIGHT' && g.position.y > LAND_TOP + 1.5 && nt + 32 <= 1280) {
        ;[-0.55, 0.55].forEach(ex => {
          for (let i = 0; i < 16; i++) {
            const p = (t * 0.5 + i / 16) % 1
            at(ex * (1 - p * 0.3), -0.25, 0.45 + p * 5.5)
            sc.setScalar(gs * (0.05 + 0.07 * Math.sin((Math.min(1, p * 3) * Math.PI) / 2) * (1 - p)))
            m4.compose(v, q.identity(), sc)
            this.trail.setMatrixAt(nt, m4)
            col.copy(white).lerp(sky, p)
            this.trail.setColorAt(nt, col)
            nt++
          }
        })
      }
    })
    void up
    this.foam.count = nf
    this.trail.count = nt
    this.foam.instanceMatrix.needsUpdate = true
    this.trail.instanceMatrix.needsUpdate = true
    if (this.foam.instanceColor) this.foam.instanceColor.needsUpdate = true
    if (this.trail.instanceColor) this.trail.instanceColor.needsUpdate = true
  }

  // ---------- replay: the track actually sailed or flown, next to the planned route ----------
  private track: { pts: any[]; mesh: any; len: number } | null = null
  setTrack(list: { lat: number; lon: number; f?: number | null }[] | null, kind?: string) {
    this.lastTrack = list
    if (this.sat) this.sat.setTrack(list)
    const T = this.T
    if (this.track) {
      this.scene.remove(this.track.mesh)
      this.track.mesh.geometry.dispose()
      this.track.mesh.material.dispose()
      this.track = null
    }
    if (!list || list.length < 2) return
    const pts: any[] = []
    for (let i = 0; i < list.length; i++) {
      const a = list[i - 1],
        b = list[i]
      const yOf = (p: { f?: number | null }) =>
        kind === 'FLIGHT'
          ? p.f != null
            ? this.flightY(p.f)
            : LAND_TOP + 0.3
          : kind === 'VESSEL'
            ? 0.16
            : LAND_TOP + 0.12
      if (!a) {
        pts.push(new T.Vector3(px(b.lon), yOf(b), pz(b.lat)))
        continue
      }
      const ax = px(a.lon)
      let bx = px(b.lon)
      if (bx - ax > 180) bx -= 360
      if (ax - bx > 180) bx += 360
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, pz(b.lat) - pz(a.lat)) / 0.6))
      if (steps > 60) continue
      for (let st = 1; st <= steps; st++) {
        const g = st / steps
        let x = ax + (bx - ax) * g
        if (x > 180) x -= 360
        if (x < -180) x += 360
        const fa = a.f ?? null,
          fb = b.f ?? null
        pts.push(
          new T.Vector3(
            x,
            yOf({ f: fa != null && fb != null ? fa + (fb - fa) * g : fb }),
            pz(a.lat) + (pz(b.lat) - pz(a.lat)) * g,
          ),
        )
      }
    }
    const mesh = new T.InstancedMesh(
      new T.SphereGeometry(0.16, 8, 6),
      new T.MeshBasicMaterial({ color: '#FACC15' }),
      Math.max(1, pts.length),
    )
    mesh.count = pts.length
    mesh.renderOrder = 3
    mesh.frustumCulled = false
    this.scene.add(mesh)
    this.track = { pts, mesh, len: pts.length }
  }

  // ---------- frame ----------
  private frame(now: number) {
    const T = this.T
    const t = (now - this.t0) / 1000
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000)
    this.last = now
    if (this.stage) {
      this.stageFrame(t, dt)
      return
    }
    if (this.sat) {
      if (this.overlay.style.visibility !== 'hidden') this.overlay.style.visibility = 'hidden'
      return
    }
    if (this.fly) {
      const f = this.fly
      f.t += dt * 1000
      const k = Math.min(1, f.t / f.d),
        e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
      // zoom out a little in the middle of long flights
      const span = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1])
      const lift = Math.sin(Math.PI * e) * Math.min(120, span * 0.6)
      this.tx = f.from[0] + (f.to[0] - f.from[0]) * e
      this.tz = f.from[1] + (f.to[1] - f.from[1]) * e
      this.dist = f.from[2] + (f.to[2] - f.from[2]) * e + lift
      if (k >= 1) this.fly = null
    }
    if (this.aim) {
      const g = Math.min(1, dt * 7)
      this.yaw += (this.aim.yaw - this.yaw) * g
      this.pitch += (this.aim.pitch - this.pitch) * g
      if (Math.abs(this.aim.yaw - this.yaw) + Math.abs(this.aim.pitch - this.pitch) < 0.002) {
        this.yaw = this.aim.yaw
        this.pitch = this.aim.pitch
        this.aim = null
      }
    }
    if (this.compass) this.compass.style.transform = `rotate(${this.yaw.toFixed(4)}rad)`
    const cam = this.camera
    const cp = Math.cos(this.pitch),
      sp = Math.sin(this.pitch)
    cam.position.set(
      this.tx + Math.sin(this.yaw) * cp * this.dist,
      sp * this.dist,
      this.tz + Math.cos(this.yaw) * cp * this.dist,
    )
    cam.lookAt(this.tx, 0, this.tz)
    this.scene.fog.near = this.dist * 1.4
    this.scene.fog.far = this.dist * 4.5
    // sun and its shadow follow the view
    const sz = Math.min(160, this.dist * 0.9)
    this.sun.position.set(this.tx - sz * 0.6, sz * 1.4 + 20, this.tz + sz * 0.8)
    this.sun.target.position.set(this.tx, 0, this.tz)
    const sc = this.sun.shadow.camera
    sc.left = -sz
    sc.right = sz
    sc.top = sz
    sc.bottom = -sz
    sc.near = 1
    sc.far = sz * 4 + 60
    sc.updateProjectionMatrix()
    this.water.material.uniforms.uTime.value = t
    if (this.monu.length) {
      const ms = Math.max(0.2, Math.min(4, this.dist * 0.07))
      if (ms !== this.monu[0].scale.x) this.monu.forEach(o => o.scale.setScalar(ms))
    }
    // models grow and shrink smoothly with the zoom: big enough to see from far, never toy-sized up close
    const sT = Math.max(0.3, Math.min(4.2, 1.15 * Math.pow(this.dist / 50, 0.75)))
    this.sCur = this.sCur ? this.sCur + (sT - this.sCur) * Math.min(1, dt * 6) : sT
    const s = this.sCur
    const m4 = new T.Matrix4(),
      q = new T.Quaternion(),
      up = new T.Vector3(0, 1, 0),
      v3 = new T.Vector3(),
      sv = new T.Vector3()
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    const nowMs = performance.now()
    const kSm = 1 - Math.exp(-dt * 3.5)
    const wpp = (this.dist * 2 * Math.tan((FOV / 2) * D2R)) / Math.max(1, h)
    if (this.fan && Math.abs(this.dist / this.fan.d0 - 1) > 0.35) this.closeFan()
    const sel = this.selKey
    type Ent = {
      o: Obj
      type: 'carrier' | 'place'
      x: number
      y: number
      xc: number
      yc: number
      pri: number
      name: string
      count: number
      ring: string
      color: string
      eta?: string
      active: boolean
      kind: string
    }
    const ents: Ent[] = []
    const glide = (o: Obj, tg: { x: number; y: number; z: number; yaw: number }) => {
      if (!o.disp) {
        o.disp = new T.Vector3(tg.x, tg.y, tg.z)
        o.dyaw = tg.yaw
        return
      }
      if (Math.abs(o.disp.x - tg.x) + Math.abs(o.disp.z - tg.z) > 25) {
        o.disp.set(tg.x, tg.y, tg.z)
        o.dyaw = tg.yaw
        return
      }
      o.disp.x += (tg.x - o.disp.x) * kSm
      o.disp.y += (tg.y - o.disp.y) * kSm
      o.disp.z += (tg.z - o.disp.z) * kSm
      let dy = tg.yaw - o.dyaw
      while (dy > Math.PI) dy -= Math.PI * 2
      while (dy < -Math.PI) dy += Math.PI * 2
      o.dyaw += dy * kSm
    }
    const project = (o: Obj, yOff: number, e: Omit<Ent, 'x' | 'y' | 'xc' | 'yc'>) => {
      v3.copy(o.group.position)
      v3.project(cam)
      if (!(v3.z < 1 && v3.x > -1.15 && v3.x < 1.15 && v3.y > -1.15 && v3.y < 1.15)) return
      const xc = ((v3.x + 1) / 2) * w,
        yc = ((1 - v3.y) / 2) * h
      v3.copy(o.group.position)
      v3.y += yOff * o.group.scale.x
      v3.project(cam)
      ents.push({ ...e, x: ((v3.x + 1) / 2) * w, y: ((1 - v3.y) / 2) * h, xc, yc })
    }
    let selPos: any = null
    Object.keys(this.carriers).forEach(k => {
      const o = this.carriers[k],
        c: W3Carrier = o.data
      const g = o.group
      glide(o, this.carrierTarget(o, nowMs, s, wpp))
      g.position.copy(o.disp)
      g.rotation.y = o.dyaw
      const delayed = c.ring === '#EF4444'
      g.scale.setScalar(s * (delayed ? 1.08 : 1))
      const moving = c.state === 'UNDERWAY' && !o.hub
      if (c.kind === 'VESSEL') {
        g.position.y = o.disp.y + Math.sin(t * 1.6 + o.bob) * 0.04 * s
        o.model.rotation.z = Math.sin(t * 1.1 + o.bob) * 0.05
        o.model.rotation.x = Math.sin(t * 0.9 + o.bob) * 0.025
      } else if (c.kind === 'FLIGHT') {
        g.position.y = o.disp.y + (moving ? Math.sin(t * 0.9 + o.bob) * 0.12 * s : 0)
        o.model.rotation.z = moving ? Math.sin(t * 0.5 + o.bob) * 0.08 : 0
      } else {
        g.position.y = o.disp.y + (moving ? Math.abs(Math.sin(t * 9 + o.bob)) * 0.02 * s : 0)
      }
      if (c.key === sel) selPos = g.position
      const active = c.key === sel
      project(o, c.kind === 'FLIGHT' ? 1.0 : 1.5, {
        o,
        type: 'carrier',
        pri: (active ? 1e7 : 0) + (c.pri || 0) * 1e3 + c.count,
        name: c.name,
        count: c.count,
        ring: c.ring || c.color,
        color: c.color,
        eta: c.eta,
        active,
        kind: c.kind,
      })
    })
    Object.keys(this.places).forEach(k => {
      const o = this.places[k],
        p: W3Place = o.data
      glide(
        o,
        (() => {
          let x = o.pos.x,
            z = o.pos.z
          this.fanPos(o, wpp, (fx, fz) => {
            x = fx
            z = fz
          })
          return { x, y: o.pos.y, z, yaw: 0 }
        })(),
      )
      o.group.position.copy(o.disp)
      o.group.scale.setScalar(Math.max(0.3, s * 0.9))
      const gem = o.group.userData.gem
      gem.rotation.y = t * 1.5 + o.bob
      gem.position.y = 2.4 + Math.sin(t * 2 + o.bob) * 0.18
      if (p.key === sel) selPos = o.group.position
      const active = p.key === sel
      project(o, 3.1, {
        o,
        type: 'place',
        pri: (active ? 1e7 : 0) + (p.pri || 0) * 1e3 + p.count + 0.5,
        name: p.name,
        count: p.count,
        ring: p.ring || p.color,
        color: p.color,
        active,
        kind: p.kind,
      })
    })
    // crowded spots: items drawn on top of each other merge into one numbered badge (the most important one stays visible)
    ents.sort((a, b) => b.pri - a.pri)
    const R = 42
    const clusters: { lead: Ent; mem: Ent[]; fan: boolean }[] = []
    ents.forEach(e => {
      if (this.fan && this.fan.keys.indexOf(e.o.key) >= 0) {
        clusters.push({ lead: e, mem: [e], fan: true })
        return
      }
      const cl = clusters.find(c => !c.fan && Math.abs(c.lead.xc - e.xc) < R && Math.abs(c.lead.yc - e.yc) < R)
      if (cl) cl.mem.push(e)
      else clusters.push({ lead: e, mem: [e], fan: false })
    })
    const shown: Record<string, boolean> = {}
    clusters.forEach(c => {
      shown[c.lead.o.key] = true
    })
    const hubAt: Record<string, W3Item[]> = {}
    Object.keys(this.carriers).forEach(k => {
      const o = this.carriers[k],
        hb = o.hub
      if (hb && hb.place)
        (hubAt[hb.place] = hubAt[hb.place] || []).push({
          type: 'carrier',
          key: k,
          kind: o.data.kind,
          name: o.data.name,
          count: o.data.count,
          ring: o.data.ring || o.data.color,
        })
    })
    const fadeAll = !!sel && !this.fan
    const all = Object.keys(this.carriers)
      .map(k => this.carriers[k])
      .concat(Object.keys(this.places).map(k => this.places[k]))
    all.forEach(o => {
      const vis = !!shown[o.key]
      o.group.visible = vis
      if (o.group.userData.shadow) o.group.userData.shadow.visible = false
      if (!vis) {
        o.ring.visible = false
        o.label.style.display = 'none'
      }
      this.setFade(o, fadeAll && o.key !== sel)
      o.group.traverse((m: any) => {
        if (m.isMesh) m.renderOrder = o.key === sel ? 4 : 0
      })
    })
    // status halo under every visible item; delayed ones pulse
    clusters.forEach(c => {
      const o = c.lead.o,
        d = o.data,
        isC = c.lead.type === 'carrier'
      const rg = o.ring
      rg.visible = true
      if (rg.material.color.getHexString() !== (c.lead.ring || '#22C55E').slice(1).toLowerCase())
        rg.material.color.set(c.lead.ring)
      const air = isC && d.kind === 'FLIGHT' && o.group.position.y > LAND_TOP + 1
      rg.position.set(
        o.group.position.x,
        air ? o.group.position.y - 0.15 * s : isC && d.kind === 'VESSEL' ? 0.05 : LAND_TOP + 0.03,
        o.group.position.z,
      )
      rg.scale.setScalar(o.group.scale.x * (isC ? (d.kind === 'FLIGHT' ? 1.35 : 1.5) : 2.2))
      const delayed = c.lead.ring === '#EF4444'
      rg.material.opacity =
        (fadeAll && o.key !== sel ? 0.25 : 0.8) * (delayed ? 0.55 + 0.45 * Math.abs(Math.sin(t * 3)) : 1)
      if (isC && d.kind === 'FLIGHT' && o.group.userData.shadow) {
        const sh = o.group.userData.shadow
        const ground = this.isLand(d.lon, d.lat) ? LAND_TOP + 0.02 : 0.06
        sh.visible = air
        sh.position.set(o.group.position.x, ground, o.group.position.z)
        sh.scale.setScalar(s)
      }
    })
    // labels: never on top of each other; try above, right, left and below, then a small badge, then hide
    const rects: number[][] = []
    const free = (x: number, y: number, rw: number, rh: number) =>
      x > -2 &&
      y > -2 &&
      x + rw < w + 2 &&
      y + rh < h + 2 &&
      !rects.some(r => x < r[0] + r[2] && x + rw > r[0] && y < r[1] + r[3] && y + rh > r[1])
    const size = (lb: any) => {
      if (lb.__sw == null) {
        lb.style.display = 'flex'
        lb.__sw = lb.offsetWidth
        lb.__sh = lb.offsetHeight
      }
      return [lb.__sw, lb.__sh]
    }
    const setHtml = (lb: any, html: string) => {
      if (lb.__h !== html) {
        lb.innerHTML = html
        lb.__h = html
        lb.__sw = null
      }
    }
    const put = (lb: any, x: number, y: number, rw: number, rh: number, z: number) => {
      rects.push([x, y, rw, rh])
      lb.style.display = 'flex'
      lb.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
      lb.style.zIndex = String(z)
      lb.__x = x
      lb.__y = y
      lb.__w = rw
      lb.__h2 = rh
    }
    const mode: 'full' | 'name' | 'badge' = this.dist < 55 ? 'full' : this.dist < 150 ? 'name' : 'badge'
    // badges first so names find room around them
    const order = clusters.filter(c => c.mem.length > 1).concat(clusters.filter(c => c.mem.length <= 1))
    order.forEach((c, rank) => {
      const e = c.lead,
        lb: any = e.o.label
      const z = e.active ? 900 : e.ring === '#EF4444' ? 600 - rank : 400 - rank
      lb.style.opacity = fadeAll && !e.active && !(c.mem.length > 1) ? '0.6' : '1'
      if (c.mem.length > 1) {
        setHtml(lb, this.clusterHtml(c.mem))
        const objs = c.mem.map(m => m.o)
        lb.__click = () => this.clusterClick(objs)
        lb.__items = c.mem.map(m => ({
          type: m.type,
          key: m.o.key,
          kind: m.kind,
          name: m.name,
          count: m.count,
          ring: m.ring,
        }))
        lb.title = ''
        put(lb, e.xc - 18, e.yc - 18, 36, 36, 700 + (e.active ? 200 : 0))
        return
      }
      lb.__click = null
      lb.__items =
        e.type === 'place' && hubAt[e.o.key]
          ? [
              { type: 'place', key: e.o.key, kind: e.kind, name: e.name, count: e.count, ring: e.ring } as W3Item,
            ].concat(hubAt[e.o.key])
          : undefined
      if (e.count <= 0 && !e.active) {
        lb.style.display = 'none'
        return
      }
      lb.title = e.name
      const tries: ('full' | 'name' | 'badge')[] = e.active
        ? ['full']
        : mode === 'full'
          ? ['full', 'name', 'badge']
          : mode === 'name'
            ? ['name', 'badge']
            : ['badge']
      for (const md of tries) {
        setHtml(lb, this.labelHtml(e.name, e.count, e.color, e.ring, e.active, md, e.eta))
        const [rw, rh] = size(lb)
        const cand = [
          [e.x - rw / 2, e.y - rh - 2],
          [e.xc + 16, e.yc - rh / 2],
          [e.xc - 16 - rw, e.yc - rh / 2],
          [e.x - rw / 2, e.yc + 16],
        ]
        const hit = cand.find(p => free(p[0], p[1], rw, rh))
        if (hit || e.active) {
          const p = hit || cand[0]
          put(lb, p[0], p[1], rw, rh, z)
          return
        }
      }
      lb.style.display = 'none'
    })
    // fan: thin lines from the centre to each item spread out
    if (this.fan) {
      const f = this.fan
      if (!this.fanLines) {
        const g = new T.BufferGeometry()
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(2 * 3 * 24), 3))
        this.fanLines = new T.LineSegments(
          g,
          new T.LineBasicMaterial({ color: '#0F172A', transparent: true, opacity: 0.55, depthTest: false }),
        )
        this.fanLines.renderOrder = 5
        this.scene.add(this.fanLines)
      }
      const pa = this.fanLines.geometry.attributes.position
      let n = 0
      f.keys.slice(0, 24).forEach(k => {
        const o = this.carriers[k] || this.places[k]
        if (!o || !o.disp) return
        pa.setXYZ(n * 2, f.x, LAND_TOP + 0.05, f.z)
        pa.setXYZ(n * 2 + 1, o.disp.x, Math.max(LAND_TOP, o.disp.y) + 0.05, o.disp.z)
        n++
      })
      this.fanLines.geometry.setDrawRange(0, n * 2)
      pa.needsUpdate = true
      this.fanLines.visible = true
    }
    if (selPos) {
      const ring = this.selRing
      ring.visible = true
      ring.position.set(selPos.x, (selPos.y > LAND_TOP + 1 ? selPos.y - 0.15 * s : selPos.y) + 0.06, selPos.z)
      const pulse = 1 + ((t * 0.9) % 1) * 0.6
      ring.scale.setScalar(s * 1.6 * pulse)
      ring.material.opacity = 0.9 * (1 - ((t * 0.9) % 1))
    } else this.selRing.visible = false
    this.motionFx(t, s)
    const ds = Math.max(0.7, Math.min(2.6, this.dist / 45))
    if (this.routeDone) {
      const rd = this.routeDone
      sv.setScalar(ds * 0.85)
      for (let i = 0; i < rd.len; i++) {
        m4.compose(rd.pts[i], q.identity(), sv)
        rd.mesh.setMatrixAt(i, m4)
      }
      rd.mesh.instanceMatrix.needsUpdate = true
    }
    if (this.routeDots) {
      const rd = this.routeDots
      const off = (t * 1.5) % 1
      for (let i = 0; i < rd.len; i++) {
        const a = rd.pts[i],
          b = rd.pts[Math.min(rd.len - 1, i + 1)]
        v3.copy(a).lerp(b, off)
        sv.setScalar(i % 2 ? 0 : ds)
        m4.compose(v3, q.identity(), sv)
        rd.mesh.setMatrixAt(i, m4)
      }
      rd.mesh.instanceMatrix.needsUpdate = true
    }
    if (this.track) {
      const tr = this.track
      sv.setScalar(ds * 0.8)
      for (let i = 0; i < tr.len; i++) {
        m4.compose(tr.pts[i], q.identity(), sv)
        tr.mesh.setMatrixAt(i, m4)
      }
      tr.mesh.instanceMatrix.needsUpdate = true
    }
    if (this.flowsOn && this.flowLine) {
      const fl = this.flowLine
      if (Math.abs(ds - this.flowDs) > 0.02 || this.flowSel !== this.selKey) {
        this.flowDs = ds
        this.flowSel = this.selKey
        fl.list.forEach((d, i) => {
          sv.setScalar(ds * (this.selKey && d.k !== this.selKey ? 0.55 : 1))
          m4.compose(d.p, q.identity(), sv)
          fl.mesh.setMatrixAt(i, m4)
        })
        fl.mesh.instanceMatrix.needsUpdate = true
      }
    }
    if (this.flowsOn && this.flowArrows) {
      const fa = this.flowArrows
      let j = 0
      const spd = 2.2 * ds
      fa.list.forEach(pc => {
        const k = Math.max(1, Math.floor(pc.len / 7)),
          gap = pc.len / k
        const dim = this.selKey && pc.k !== this.selKey ? 0.6 : 1
        for (let i = 0; i < k; i++) {
          const at = (i * gap + t * spd + pc.off) % pc.len
          let a = 1
          while (a < pc.seg.length - 1 && pc.seg[a] < at) a++
          const p0 = pc.pts[a - 1],
            p1 = pc.pts[a]
          const g = (at - pc.seg[a - 1]) / Math.max(1e-6, pc.seg[a] - pc.seg[a - 1])
          v3.copy(p0).lerp(p1, g)
          v3.y += 0.05
          q.setFromAxisAngle(up, Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z)))
          sv.setScalar(ds * 1.15 * dim)
          m4.compose(v3, q, sv)
          fa.mesh.setMatrixAt(j++, m4)
        }
      })
      fa.mesh.instanceMatrix.needsUpdate = true
    }
    // borders keep the same width in pixels; names that fit are shown
    const upx = (2 * Math.tan((FOV / 2) * D2R)) / Math.max(1, this.el.clientHeight)
    this.borderMats.forEach(m => {
      m.uniforms.uW.value = m.userData.px * upx
    })
    this.placeCountryLabels()
    this.placePorts()
    this.renderer.render(this.scene, cam)
  }
}
