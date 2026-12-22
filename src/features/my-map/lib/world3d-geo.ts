// My MAP 3D world: map projection, random seeds, land outlines and country data (no three.js objects).

/** ISO 3166 numeric id (as in world-atlas) + alpha-2 code, for the country names */
const ISO2 =
  '004AF 008AL 010AQ 012DZ 024AO 031AZ 032AR 036AU 040AT 044BS 050BD 051AM 056BE 064BT 068BO 070BA 072BW 076BR 084BZ 090SB 096BN 100BG 104MM 108BI 112BY 116KH 120CM 124CA 140CF 144LK 148TD 152CL 156CN 158TW 170CO 178CG 180CD 188CR 191HR 192CU 196CY 203CZ 204BJ 208DK 214DO 218EC 222SV 226GQ 231ET 232ER 233EE 238FK 242FJ 246FI 250FR 260TF 262DJ 266GA 268GE 270GM 275PS 276DE 288GH 300GR 304GL 320GT 324GN 328GY 332HT 340HN 348HU 352IS 356IN 360ID 364IR 368IQ 372IE 376IL 380IT 384CI 388JM 392JP 398KZ 400JO 404KE 408KP 410KR 414KW 417KG 418LA 422LB 426LS 428LV 430LR 434LY 440LT 442LU 450MG 454MW 458MY 466ML 478MR 484MX 496MN 498MD 499ME 504MA 508MZ 512OM 516NA 524NP 528NL 540NC 548VU 554NZ 558NI 562NE 566NG 578NO 586PK 591PA 598PG 600PY 604PE 608PH 616PL 620PT 624GW 626TL 630PR 634QA 642RO 643RU 646RW 682SA 686SN 688RS 694SL 703SK 704VN 705SI 706SO 710ZA 716ZW 724ES 728SS 729SD 732EH 740SR 748SZ 752SE 756CH 760SY 762TJ 764TH 768TG 780TT 784AE 788TN 792TR 795TM 800UG 804UA 807MK 818EG 826GB 834TZ 840US 854BF 858UY 860UZ 862VE 887YE 894ZM'

// ---------- projection (Miller cylindrical, in degrees) ----------
export const D2R = Math.PI / 180
export const millerY = (lat: number) =>
  (1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * Math.max(-89.9, Math.min(89.9, lat)) * D2R))) / D2R
export const YMAX = millerY(89.9)
/** world x/z for lon/lat (north is -z) */
export const px = (lon: number) => lon
export const pz = (lat: number) => -millerY(lat)

export const LAND_TOP = 0.7
export const FOV = 40
/** camera tilt limits: 15° is almost at the horizon, 86° looks straight down */
export const PITCH_MIN = 15 * D2R
export const PITCH_MAX = 86 * D2R
export const PITCH_HOME = 52 * D2R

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

// regions used to paint the land and to keep trees out of deserts and ice
export const DESERTS: [number, number, number, number][] = [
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

// ---------- topojson land ----------
export function landRings(topo: Topo): [number, number][][][] {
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
  topo.objects.land.geometries.forEach(g => {
    if (g.type === 'Polygon') add((g.arcs as number[][]).map(ring))
    else if (g.type === 'MultiPolygon') (g.arcs as number[][][]).forEach(pa => add(pa.map(ring)))
  })
  return polys
}

// ---------- topojson countries: border lines and one name anchor per country ----------
export type CountryLabel = { code: string; en: string; x: number; z: number; size: number }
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
export const PORT_PIN: Record<string, { bg: string; tx: string; svg: string }> = {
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
export function countryName(code: string, en: string, lang: string) {
  try {
    const n = new Intl.DisplayNames([lang, 'en'], { type: 'region' }).of(code)
    if (n && n !== code) return n as string
  } catch {
    /* old browser */
  }
  return en
}
