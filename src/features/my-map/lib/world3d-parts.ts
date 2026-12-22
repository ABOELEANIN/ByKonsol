// My MAP 3D world: small geometry helpers and the model kit shared by all models.
import type { Color, Geo, Mat4, Three } from './three-types'

// ---------- small geometry helpers ----------
export function part(T: Three, g: Geo, color: string, m?: Mat4): Geo {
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

export function merge(T: Three, parts: Geo[]) {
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

export function M(T: Three, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new T.Matrix4()
  m.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz))
  return m
}

// ---------- models (forward is -z, ground / waterline at y = 0) ----------
// Each model is built from parts sorted by material: painted surfaces, metal, glass and rubber.
// Parts keep their own normals, so round parts shade smoothly and flat parts keep crisp edges.
export type MK = 'paint' | 'metal' | 'glass' | 'dark' | 'shell'

/** A built model: one merged geometry per material, and for ships the cargo slots (x, y, z). */
export type Model = Partial<Record<MK, Geo>> & { slots?: number[][] }

export const MKS: MK[] = ['paint', 'metal', 'glass', 'dark', 'shell']

export class Kit {
  T: Three
  parts: Record<string, Geo[]> = {}
  constructor(T: Three) {
    this.T = T
  }
  add(g: Geo, color: string, m?: Mat4, k: MK = 'paint') {
    if (!this.parts[k]) this.parts[k] = []
    this.parts[k].push(part(this.T, g, color, m))
    return this
  }
  /** Same as add, with each vertex coloured by fn(x, y, z) after placing it. */
  paint(g: Geo, m: Mat4, fn: (x: number, y: number, z: number) => string, k: MK = 'paint') {
    const p = part(this.T, g, '#FFFFFF', m)
    const pos = p.attributes.position,
      col = p.attributes.color
    const cache: Record<string, Color> = {}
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
    const out: Model = {}
    MKS.forEach(k => {
      if (this.parts[k] && this.parts[k].length) out[k] = mergeKeep(this.T, this.parts[k])
    })
    return out
  }
}

export function mergeKeep(T: Three, parts: Geo[]) {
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
export function slab(T: Three, pts: [number, number][], h: number, bevel = 0, curve = 8) {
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
export function plate(T: Three, pts: [number, number][], t: number, bevel = 0) {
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
