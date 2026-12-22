// My MAP 3D world: monument models.
import type { Geo, Three } from './three-types'
import { part, M, merge } from './world3d-parts'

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
export function monuKit(T: Three, kind: string) {
  const P: Geo[] = []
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
