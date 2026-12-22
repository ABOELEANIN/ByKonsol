// My MAP 3D world: place models (ports, airports, customs, factories, offices, warehouses). Other models live in world3d-parts/-monuments/-vehicles.ts.
import type { Three } from './three-types'
import { rnd } from './world3d-geo'
import { Kit, M, shade, plate } from './world3d-parts'
import { BOX_COLORS } from './world3d-vehicles'
export { part, merge, M, MKS } from './world3d-parts'
export type { MK } from './world3d-parts'
export { MONU, monuKit } from './world3d-monuments'
export { vesselType, shipKit, planeKit, truckKit } from './world3d-vehicles'

export function placeKit(T: Three, kind: string) {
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
