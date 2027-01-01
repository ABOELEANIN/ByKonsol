// My MAP close-up: as many axles under a vehicle as its variant code says. TRGCDV-AX02 is a trailer with two axles, RTGCBX-DY64
// a truck with six wheel ends: three axles. The models of the owner come with the usual number.
import type { Obj3D } from './three-types'

/** From one axle to the next in metres, and the least when many of them have to fit */
const STEP = 1.31
const CLOSE = 1.05
/** Axles further apart than this stand in groups (modular trailers): they stay as they are */
const GROUPS = 1.7
/** Free behind the last axle of the tractor, and from the first to the second steered axle */
const BEHIND_TRACTOR = 1.6
const SECOND_STEERED = 1.85

/** How many axles the code says: of the trailer alone, or of the whole truck; nothing when it does not say */
export function axlesIn(code: string | null | undefined): number | undefined {
  const [, trailer, wheels] = /^(?:TR[A-Z]{4}-AX(\d\d)|RT[A-Z]{4}-[A-Z]{2}([468])\d)$/.exec(code ?? '') ?? []
  return trailer ? +trailer : wheels ? +wheels / 2 : undefined
}

/** The loader writes a number behind a name that is there twice */
const NAMES = { front: /^front_[\d_]+$/, rear: /^rear_[\d_]+$/ }

/** The axles with this name, the first one in front: of the tractor, or of what it pulls. In the models the axles of the tractor
 *  stand behind the part `tractor`. */
function axles(scene: Obj3D, kind: 'front' | 'rear', tractor: boolean) {
  const from = scene.children.findIndex(o => o.name === 'tractor')
  return scene.children
    .filter((o, i) => NAMES[kind].test(o.name) && (from >= 0 && i > from) === tractor)
    .sort((a, b) => b.position.z - a.position.z)
}

/** Moves the axles to these places; what is too many goes, what is missing is a copy */
function standAt(all: Obj3D[], places: number[]) {
  places.forEach((z, i) => {
    const axle = all[i] ?? all[0].clone()
    if (!all[i]) all[0].parent?.add(axle)
    axle.position.z = z
  })
  all.slice(places.length).forEach(o => o.removeFromParent())
}

const row = (n: number, first: number, step: number) => Array.from({ length: n }, (_, i) => first - i * step)

/** The places of `n` axles under a trailer, where it has `now`: fewer stand in the middle of them, more go on to the front */
export function trailerRow(now: number[], n: number, limit: number): number[] | null {
  const gaps = now.slice(1).map((z, i) => now[i] - z)
  if (n === now.length || Math.max(0, ...gaps) > GROUPS) return null
  const step = gaps[0] ?? STEP
  const last = now[now.length - 1]
  if (n < now.length) return row(n, (now[0] + last + (n - 1) * step) / 2, step)
  const near = Math.min(step, Math.max(CLOSE, (limit - last) / (n - 1)))
  return row(n, Math.min(limit, last + (n - 1) * near), near)
}

/** The same scene with the axles of its variant code */
export function withAxles<O extends Obj3D>(scene: O, code: string | null | undefined): O {
  const n = axlesIn(code)
  const rear = axles(scene, 'rear', false)
  if (!n || !rear.length) return scene
  if (code?.startsWith('TR')) {
    const [tractor] = axles(scene, 'rear', true).slice(-1)
    const places = trailerRow(
      rear.map(o => o.position.z),
      n,
      tractor ? tractor.position.z - BEHIND_TRACTOR : Infinity,
    )
    if (places) standAt(rear, places)
    return scene
  }
  const front = axles(scene, 'front', false)
  const middle = (rear[0].position.z + rear[rear.length - 1].position.z) / 2
  standAt(rear, n > 2 ? [middle + STEP / 2, middle - STEP / 2] : [middle])
  if (n > 3 && front.length) standAt(front, [front[0].position.z, front[0].position.z - SECOND_STEERED])
  return scene
}
