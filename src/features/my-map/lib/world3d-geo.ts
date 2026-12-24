// My MAP 3D world: map projection, random seeds, land outlines and country data (no three.js objects).

/** ISO 3166 numeric id (as in world-atlas) + alpha-2 code, for the country names */
const ISO2 =
  '004AF 008AL 010AQ 012DZ 024AO 031AZ 032AR 036AU 040AT 044BS 050BD 051AM 056BE 064BT 068BO 070BA 072BW 076BR 084BZ 090SB 096BN 100BG 104MM 108BI 112BY 116KH 120CM 124CA 140CF 144LK 148TD 152CL 156CN 158TW 170CO 178CG 180CD 188CR 191HR 192CU 196CY 203CZ 204BJ 208DK 214DO 218EC 222SV 226GQ 231ET 232ER 233EE 238FK 242FJ 246FI 250FR 260TF 262DJ 266GA 268GE 270GM 275PS 276DE 288GH 300GR 304GL 320GT 324GN 328GY 332HT 340HN 348HU 352IS 356IN 360ID 364IR 368IQ 372IE 376IL 380IT 384CI 388JM 392JP 398KZ 400JO 404KE 408KP 410KR 414KW 417KG 418LA 422LB 426LS 428LV 430LR 434LY 440LT 442LU 450MG 454MW 458MY 466ML 478MR 484MX 496MN 498MD 499ME 504MA 508MZ 512OM 516NA 524NP 528NL 540NC 548VU 554NZ 558NI 562NE 566NG 578NO 586PK 591PA 598PG 600PY 604PE 608PH 616PL 620PT 624GW 626TL 630PR 634QA 642RO 643RU 646RW 682SA 686SN 688RS 694SL 703SK 704VN 705SI 706SO 710ZA 716ZW 724ES 728SS 729SD 732EH 740SR 748SZ 752SE 756CH 760SY 762TJ 764TH 768TG 780TT 784AE 788TN 792TR 795TM 800UG 804UA 807MK 818EG 826GB 834TZ 840US 854BF 858UY 860UZ 862VE 887YE 894ZM'

// ---------- projection (Miller cylindrical, in degrees) ----------
export const D2R = Math.PI / 180
const millerY = (lat: number) =>
  (1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * Math.max(-89.9, Math.min(89.9, lat)) * D2R))) / D2R
/** world x/z for lon/lat (north is -z) */
export const px = (lon: number) => lon
export const pz = (lat: number) => -millerY(lat)

/** A stable small number for a key, so a carrier keeps the same look on the map and in its close-up. */
export function seedOf(key: string) {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0
  return Math.abs(h) % 997
}
export function rnd(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One shape of a TopoJSON object: rings are lists of arc indexes (negative = reversed). */
export type TopoGeometry = {
  type: string
  id?: string | number | null
  properties?: { name?: string } | null
  arcs: number[][] | number[][][]
}
/** The parts of a TopoJSON world file (land or countries) that My MAP reads. */
export type Topo = {
  transform: { scale: [number, number]; translate: [number, number] }
  arcs: number[][][]
  objects: Record<string, { geometries: TopoGeometry[] }>
}

// ---------- topojson countries: border lines and one name anchor per country ----------
export type CountryLabel = { code: string; en: string; x: number; z: number; size: number }
type Ring = [number, number][]

/** One piece on the map projection. Pieces cut at the date line (Fiji, Russia's far east) get continuous longitudes. */
function projected(r: Ring): Ring {
  const pts: Ring = []
  r.forEach((p, i) => {
    let x = p[0]
    if (i) {
      const prev = pts[i - 1][0]
      while (x - prev > 180) x -= 360
      while (prev - x > 180) x += 360
    }
    pts.push([x, pz(p[1])])
  })
  const mid = pts.reduce((sum, p) => sum + p[0], 0) / Math.max(1, pts.length)
  const shift = mid > 180 ? -360 : mid < -180 ? 360 : 0
  return shift ? pts.map(p => [p[0] + shift, p[1]]) : pts
}

/** Each side of a piece, from its first point to its second */
const sidesOf = (pts: Ring) => pts.map((p, i) => [pts[(i || pts.length) - 1], p])

/** Twice the area of the country's biggest piece decides which one carries the name */
function biggestPiece(polys: Ring[]) {
  let best: { pts: Ring | null; area: number } = { pts: null, area: 0 }
  polys.forEach(r => {
    const pts = projected(r)
    const area = Math.abs(sidesOf(pts).reduce((sum, [a, b]) => sum + a[0] * b[1] - b[0] * a[1], 0) / 2)
    if (area > best.area) best = { pts, area }
  })
  return { pts: best.pts, size: Math.sqrt(best.area) }
}

/** The centre of a piece, moved inside the shape when it falls outside; null for a piece without a surface */
function namePlace(pts: Ring) {
  let cx = 0,
    cz = 0,
    a2 = 0
  sidesOf(pts).forEach(([a, b]) => {
    const f = a[0] * b[1] - b[0] * a[1]
    a2 += f
    cx += (a[0] + b[0]) * f
    cz += (a[1] + b[1]) * f
  })
  if (Math.abs(a2) < 1e-9) return null
  return { x: insideAt(pts, cx / (3 * a2), cz / (3 * a2)), z: cz / (3 * a2) }
}

/** x when it is on land in that row; else the middle of the widest stretch of land there */
function insideAt(pts: Ring, x: number, z: number) {
  const xs: number[] = []
  sidesOf(pts).forEach(([[x1, z1], [x2, z2]]) => {
    if (z1 > z !== z2 > z) xs.push(x1 + ((z - z1) / (z2 - z1)) * (x2 - x1))
  })
  xs.sort((p, q) => p - q)
  const land: [number, number][] = []
  for (let i = 0; i + 1 < xs.length; i += 2) land.push([xs[i], xs[i + 1]])
  if (!land.length || land.some(([a, b]) => x >= a && x <= b)) return x
  const [a, b] = land.reduce((widest, l) => (l[1] - l[0] > widest[1] - widest[0] ? l : widest))
  return (a + b) / 2
}

export function countryData(topo: Topo): {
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
  topo.objects.countries.geometries.forEach(g => {
    const name = (g.properties && g.properties.name) || ''
    const key = g.id != null && g.id !== '' ? String(g.id) : NOID[name]
    if (!key) return
    const grp = (groups[key] = groups[key] || { en: name, polys: [] })
    const polys: number[][][] =
      g.type === 'Polygon' ? [g.arcs as number[][]] : g.type === 'MultiPolygon' ? (g.arcs as number[][][]) : []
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
    const { pts, size } = biggestPiece(groups[key].polys)
    const at = pts && namePlace(pts)
    if (at) labels.push({ code, en: groups[key].en, x: at.x, z: at.z, size })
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
export function countryName(code: string, en: string, lang: string) {
  try {
    const n = new Intl.DisplayNames([lang, 'en'], { type: 'region' }).of(code)
    if (n && n !== code) return n as string
  } catch {
    /* old browser */
  }
  return en
}
