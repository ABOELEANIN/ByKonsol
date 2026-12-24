// My MAP 3D world: ship, plane and truck models.
import type { Three } from './three-types'
import { rnd } from './world3d-geo'
import { Kit, slab, M, shade, plate } from './world3d-parts'

export const BOX_COLORS = [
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
export function vesselType(t?: string | null): 'CONTAINER' | 'BULK' | 'TANKER' | 'RORO' {
  const x = (t || '').toLowerCase()
  if (/tank|lng|lpg|oil|chemical/.test(x)) return 'TANKER'
  if (/ro-?ro|vehicle|car carrier|pctc/.test(x)) return 'RORO'
  if (/bulk|general|cargo ship|multi/.test(x) && !/container/.test(x)) return 'BULK'
  return 'CONTAINER'
}

const TYPE_HULL: Record<string, string[]> = { TANKER: ['#1E2A36', '#8E2B22'], RORO: ['#E9ECEF', '#26425F'] }
const DECK_COLOR: Record<string, string> = { TANKER: '#7C4A3A', BULK: '#6F7A6A' }

/** Hull, deck, bow and anchors */
function hullOf(T: Three, k: Kit, seed: number, type: string) {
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
  const [side, under] = TYPE_HULL[type] || HULLS[seed % HULLS.length]
  k.add(slab(T, outline(0.9), 0.13, 0.02), under, M(T, 0, -0.07, 0))
  k.add(slab(T, outline(0.985), 0.015), '#F1F1EE', M(T, 0, 0.075, 0))
  k.add(slab(T, outline(1), 0.25, 0.015), side, M(T, 0, 0.09, 0))
  k.add(slab(T, outline(0.95), 0.012), DECK_COLOR[type] || '#8E9499', M(T, 0, 0.35, 0))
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
    side,
    M(T, 0, 0.35, 0),
  )
  k.add(new T.CylinderGeometry(0.01, 0.012, 0.26, 6), '#E8E8E8', M(T, 0, 0.54, -1.1), 'metal')
  // anchors and hawse pipes on both bows
  ;[-1, 1].forEach(sd =>
    k.add(new T.BoxGeometry(0.01, 0.05, 0.04), '#2A2E33', M(T, sd * 0.31, 0.26, -1.08, 0, sd * 0.35, 0), 'metal'),
  )
}

function bulkDeck(T: Three, k: Kit, seed: number) {
  const slots: number[][] = []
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
  return slots
}

function tankerDeck(T: Three, k: Kit) {
  const slots: number[][] = []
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
      k.add(new T.CylinderGeometry(0.014, 0.014, 0.1, 8), '#E07A1F', M(T, sd * (0.18 + i * 0.05), 0.43, -0.05), 'metal')
    // tank domes and vents on both sides of the rack
    for (let i = 0; i < 6; i++) {
      k.add(new T.CylinderGeometry(0.03, 0.03, 0.03, 10), '#B7BCC2', M(T, sd * 0.22, 0.375, -0.92 + i * 0.32), 'metal')
      slots.push([sd * 0.24, 0.43, -0.82 + i * 0.3, i, sd < 0 ? 0 : 1])
    }
  })
  k.add(new T.CylinderGeometry(0.02, 0.025, 0.3, 8), '#E3C04A', M(T, 0.3, 0.52, 0.12), 'metal')
  k.add(new T.BoxGeometry(0.02, 0.02, 0.36), '#E3C04A', M(T, 0.18, 0.66, 0.05, 0.3, 0.6, 0), 'metal')
  return slots
}

function vehicleDecks(T: Three, k: Kit, seed: number) {
  const slots: number[][] = []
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
  return slots
}

function containerDeck(T: Three, k: Kit, _seed: number, r: () => number) {
  const slots: number[][] = []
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
  return slots
}

/** Accommodation, bridge, funnel and lifeboats at the stern */
function sternHouse(T: Three, k: Kit, seed: number) {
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
}

const DECKS: Record<string, (T: Three, k: Kit, seed: number, r: () => number) => number[][]> = {
  BULK: bulkDeck,
  TANKER: tankerDeck,
  RORO: vehicleDecks,
}

export function shipKit(T: Three, seed: number, type: string = 'CONTAINER') {
  const k = new Kit(T)
  hullOf(T, k, seed, type)
  const slots = (DECKS[type] || containerDeck)(T, k, seed, rnd(seed))
  if (type !== 'RORO') {
    sternHouse(T, k, seed)
    // top container of each row, middle bays first, so cargo can be marked in the close-up
    const order = type === 'CONTAINER' ? [2, 3, 1, 4, 0, 5] : [2, 1, 3, 0, 4, 5]
    slots.sort((a, b) => order.indexOf(a[3]) - order.indexOf(b[3]) || a[4] - b[4])
  }
  const out = k.build()
  out.slots = slots.map(s => [s[0], s[1], s[2]])
  return out
}

export function planeKit(T: Three) {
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

export function truckKit(T: Three) {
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
