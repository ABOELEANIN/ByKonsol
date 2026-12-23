// My MAP: an estimated sea route between any two places, without crossing land.
// The sea comes from public/map/sea.bin (scripts/sea-mask.mjs): one bit for each half degree.

export type Point = [lat: number, lon: number]
const W = 720
const H = 360
const RAD = Math.PI / 180

const cellOf = (lat: number, lon: number) => {
  const y = Math.max(0, Math.min(H - 1, Math.floor((90 - lat) * 2)))
  const x = Math.floor(((((lon + 180) % 360) + 360) % 360) * 2) % W
  return y * W + x
}
const middle = (c: number): Point => [90 - (Math.floor(c / W) + 0.5) / 2, ((c % W) + 0.5) / 2 - 180]

/** Kilometres between two places over the round Earth. */
export function km(a: Point, b: Point) {
  const s1 = Math.sin(((b[0] - a[0]) * RAD) / 2)
  const s2 = Math.sin(((b[1] - a[1]) * RAD) / 2)
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s1 * s1 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * s2 * s2)))
}

export class SeaMap {
  constructor(private bits: Uint8Array) {}
  isSea(c: number) {
    return ((this.bits[c >> 3] >> (c & 7)) & 1) === 1
  }
  private around(c: number) {
    const y = Math.floor(c / W),
      x = c % W,
      out: number[] = []
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const ny = y + dy
        if ((dx || dy) && ny >= 0 && ny < H) out.push(ny * W + ((x + dx + W) % W))
      }
    return out
  }
  /** The sea cell nearest to a port, at most about 300 km away. */
  private nearest(p: Point) {
    const start = cellOf(p[0], p[1])
    let ring = [start]
    const seen = new Set(ring)
    for (let n = 0; n < 6; n++) {
      const wet = ring.filter(c => this.isSea(c))
      if (wet.length) return wet.sort((a, b) => km(p, middle(a)) - km(p, middle(b)))[0]
      const next: number[] = []
      ring.forEach(c =>
        this.around(c).forEach(a => {
          if (!seen.has(a)) {
            seen.add(a)
            next.push(a)
          }
        }),
      )
      ring = next
    }
    return -1
  }
  /** True when the straight line between two cells stays on the sea. */
  private clear(a: Point, b: Point) {
    let dl = b[1] - a[1]
    if (dl > 180) dl -= 360
    if (dl < -180) dl += 360
    const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(dl)) * 5)
    for (let i = 1; i < n; i++)
      if (!this.isSea(cellOf(a[0] + ((b[0] - a[0]) * i) / n, a[1] + (dl * i) / n))) return false
    return true
  }
  /** Port to port over the sea, or null when no water joins them (a lake, an inland place). */
  route(from: Point, to: Point): Point[] | null {
    const a = this.nearest(from),
      b = this.nearest(to)
    if (a < 0 || b < 0) return null
    const cells = this.search(a, b)
    if (!cells) return null
    const pts = cells.map(middle)
    const out: Point[] = [from]
    let i = 0
    out.push(pts[0])
    while (i < pts.length - 1) {
      let j = Math.min(pts.length - 1, i + 120)
      while (j > i + 1 && !this.clear(pts[i], pts[j])) j--
      out.push(pts[j])
      i = j
    }
    out.push(to)
    return out
  }
  /** A* over the sea cells. Cells beside land cost more, so that the line keeps off the coast. */
  private search(a: number, b: number): number[] | null {
    const goal = middle(b)
    const cost = new Float32Array(W * H).fill(Infinity)
    const from = new Int32Array(W * H).fill(-1)
    const heap = new Heap()
    cost[a] = 0
    heap.push(a, km(middle(a), goal))
    while (heap.size) {
      const c = heap.pop()
      if (c === b) {
        const out = [b]
        while (out[out.length - 1] !== a) out.push(from[out[out.length - 1]])
        return out.reverse()
      }
      if (heap.last > cost[c] + km(middle(c), goal) + 0.5) continue
      const here = middle(c)
      this.around(c).forEach(n => {
        if (!this.isSea(n)) return
        const there = middle(n)
        const coast = this.around(n).some(x => !this.isSea(x))
        const g = cost[c] + km(here, there) * (coast ? 1.25 : 1)
        if (g < cost[n] - 0.01) {
          cost[n] = g
          from[n] = c
          heap.push(n, g + km(there, goal))
        }
      })
    }
    return null
  }
}

/** A binary heap of cells, the cheapest first. */
class Heap {
  private ids: number[] = []
  private keys: number[] = []
  last = 0
  get size() {
    return this.ids.length
  }
  push(id: number, key: number) {
    let i = this.ids.length
    this.ids.push(id)
    this.keys.push(key)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.keys[p] <= key) break
      this.ids[i] = this.ids[p]
      this.keys[i] = this.keys[p]
      i = p
    }
    this.ids[i] = id
    this.keys[i] = key
  }
  pop() {
    const top = this.ids[0]
    this.last = this.keys[0]
    const id = this.ids.pop()!,
      key = this.keys.pop()!,
      n = this.ids.length
    if (n) {
      let i = 0
      for (;;) {
        let k = 2 * i + 1
        if (k >= n) break
        if (k + 1 < n && this.keys[k + 1] < this.keys[k]) k++
        if (this.keys[k] >= key) break
        this.ids[i] = this.ids[k]
        this.keys[i] = this.keys[k]
        i = k
      }
      this.ids[i] = id
      this.keys[i] = key
    }
    return top
  }
}
