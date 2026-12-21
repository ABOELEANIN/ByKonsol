// My MAP 3D world: the 3D models (monuments, ships, planes, trucks, places), built from simple three.js shapes.
import { rnd } from './world3d-geo'

// ---------- small geometry helpers ----------
export function part(T: any, g: any, color: string, m?: any) {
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
export function merge(T: any, parts: any[]) {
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
export function M(T: any, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new T.Matrix4()
  m.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz))
  return m
}

// ---------- country landmarks (decoration): one small low-poly monument per country, sized with the zoom ----------
/** cc lon lat kind (one per country, at the landmark's place) */
export const MONU = (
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
export function monuKit(T: any, kind: string) {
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
export type MK = 'paint' | 'metal' | 'glass' | 'dark' | 'shell'
export const MKS: MK[] = ['paint', 'metal', 'glass', 'dark', 'shell']
export class Kit {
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
export function mergeKeep(T: any, parts: any[]) {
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
export function slab(T: any, pts: [number, number][], h: number, bevel = 0, curve = 8) {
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
export function plate(T: any, pts: [number, number][], t: number, bevel = 0) {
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
export function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)))
  const r = ch(n >> 16),
    g = ch((n >> 8) & 255),
    b = ch(n & 255)
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)
}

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
export const HULLS = [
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
export function shipKit(T: any, seed: number, type: string = 'CONTAINER') {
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

export function planeKit(T: any) {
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

export function truckKit(T: any) {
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

export function placeKit(T: any, kind: string) {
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
