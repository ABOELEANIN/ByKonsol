// My MAP close-up: what each vehicle is, written below it: truck number, variant code, weight of its cargo, driver and mobile number.
import { fmtNum, type Truck } from './mapLib'
import type { Chosen } from './closeupScene'
import type { Camera, Obj3D, Vec3 } from './three-types'

/** A vehicle of a shipment: its place among the vehicles of that shipment, and what the booking says about it */
export type Which = { ref: string; at: number; car: Truck }
/** Where it stands: the point on the ground the label belongs to, its middle, and its width, height and length in metres */
type Place = { pos: Vec3; mid: Vec3; size: number[] }
export type VehicleLabel = Which &
  Place & {
    el: HTMLDivElement
    line: HTMLDivElement
    card: HTMLDivElement
    /** Weight, driver, mobile number and what the code means */
    more: HTMLDivElement
    name: HTMLDivElement
    /** Where the label is in the window now */
    now?: number[]
  }

/** Width of a label, with a little room around it */
const WIDE = 136
/** From the ground to the label: of one vehicle, and of several, in pixels */
const [BELOW, GAP] = [10, 26]
/** With less room than this, several labels only have the truck number and the variant code */
const NARROW = 700

const INK = '#0F172A'
const line = (text: string, style: string) => {
  const el = document.createElement('div')
  el.style.cssText = style
  el.textContent = text
  return el
}

/** The lines that are entered; what is missing is said in the details at the side */
const linesOf = ({ no, code, kg, driver, phone }: Truck) => [
  ...[no, code].map(text => ({ text, strong: true })),
  ...[kg == null ? null : `${fmtNum(kg)} kg`, driver, phone].map(text => ({ text, strong: false })),
]

export function vehicleLabel(which: Which, place: Place): VehicleLabel {
  const el = line('', 'position:absolute;left:0;top:0;pointer-events:none;width:128px;will-change:transform')
  const stem = line('', 'position:absolute;left:50%;bottom:100%;width:1px;transform-origin:50% 100%;background:#0F3B57')
  const card = line(
    '',
    "background:rgba(255,255,255,.94);border-radius:8px;padding:3px 6px;text-align:center;box-shadow:0 1px 5px rgba(0,0,0,.28);font:500 10px/1.3 'Poppins',sans-serif;color:#334155",
  )
  const [more, name] = [line('', ''), line('', '')]
  linesOf(which.car).forEach(({ text, strong }) => {
    if (!text) return
    const row = line(text, '')
    row.style.color = INK
    if (strong) row.style.fontWeight = '700'
    row.setAttribute('translate', 'no')
    row.dir = 'auto'
    ;(strong ? card : more).append(row)
  })
  more.append(name)
  card.append(more)
  el.append(stem, card)
  return { ...which, ...place, el, line: stem, card, more, name }
}

/** The label under this point of the window */
export const labelAt = (labels: VehicleLabel[], x: number, y: number) =>
  labels.find(({ card }) => {
    const r = card.getBoundingClientRect()
    return r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  })

/** The vehicle that was hit, by the point where it was hit */
export function vehicleAt(
  labels: VehicleLabel[],
  carry: Pick<Obj3D, 'worldToLocal'>,
  hit: { point: Vec3 } | undefined,
) {
  if (!hit) return undefined
  const p = carry.worldToLocal(hit.point.clone())
  return labels.find(
    ({ mid, size }) =>
      p.y > 0.15 && Math.abs(p.x - mid.x) < size[0] / 2 + 0.3 && Math.abs(p.z - mid.z) < size[2] / 2 + 0.3,
  )
}

export const isChosen = (chosen: Chosen | undefined, { ref, at }: Chosen) => chosen?.ref === ref && chosen.at === at

/** The vehicle that was clicked has a frame; those of other shipments step back */
export function markVehicle(labels: VehicleLabel[], ref: string | null, chosen?: Chosen) {
  labels.forEach(l => {
    l.card.style.outline = isChosen(chosen, l) ? '2px solid #0EA5E9' : 'none'
    l.el.style.opacity = !ref || l.ref === ref ? '1' : '0.45'
    l.el.style.zIndex = isChosen(chosen, l) ? '4' : ''
  })
}

/** What the codes mean, as soon as the list of Master Data is there; each part on its own, as it stands in the dictionaries */
export function nameVehicles(labels: VehicleLabel[], names: (code: string) => string[]) {
  labels.forEach(l =>
    l.name.replaceChildren(
      ...names(l.car.code).flatMap((part, i) => {
        const span = document.createElement('span')
        span.textContent = part
        return i ? [' · ', span] : [span]
      }),
    ),
  )
}

/** Where the labels go: one right below its vehicle; several side by side below all vehicles, in the same order, in as many rows as they need */
export function spread(points: number[][], [w, h]: number[], high: number): number[][] {
  if (points.length < 2) return points.map(([x, y]) => [x, y + BELOW])
  const inRow = Math.max(1, Math.floor(w / WIDE))
  const order = points.map((_, i) => i).sort((a, b) => points[a][0] - points[b][0])
  const rows = Math.ceil(points.length / inRow)
  const top = Math.max(0, Math.min(Math.max(...points.map(p => p[1])) + GAP, h - rows * high))
  const middle = points.reduce((sum, p) => sum + p[0], 0) / points.length
  const at: number[][] = []
  order.forEach((of, n) => {
    const row = Math.floor(n / inRow)
    const half = (Math.min(inRow, points.length - row * inRow) * WIDE) / 2
    const left = Math.max(0, Math.min(middle - half, w - 2 * half))
    at[of] = [left + ((n % inRow) + 0.5) * WIDE, top + row * high]
  })
  return at
}

/** The labels with a line up to their vehicles. They glide, so that none jumps when the picture turns. */
export function placeLabels(
  labels: VehicleLabel[],
  carry: Pick<Obj3D, 'localToWorld'>,
  cam: Camera,
  size: number[],
  free: number[],
) {
  const small = free[0] < NARROW && labels.length > 1
  const seen = labels.flatMap(l => {
    const v = carry.localToWorld(l.pos.clone()).project(cam)
    const on = v.z <= 1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05
    l.el.style.display = on ? 'block' : 'none'
    l.more.style.display = small ? 'none' : 'block'
    if (!on) l.now = undefined
    return on ? [{ l, p: [((v.x + 1) / 2) * size[0], ((1 - v.y) / 2) * size[1]] }] : []
  })
  const high = Math.max(0, ...seen.map(({ l }) => l.card.offsetHeight)) + 6
  const to = spread(
    seen.map(s => s.p),
    free,
    high,
  )
  seen.forEach(({ l, p }, i) => {
    const [x, y] = (l.now = l.now ? l.now.map((n, k) => n + (to[i][k] - n) * 0.2) : to[i])
    const [dx, dy] = [p[0] - x, p[1] - y]
    l.line.style.height = `${Math.hypot(dx, dy).toFixed(1)}px`
    l.line.style.transform = `rotate(${Math.atan2(dx, -dy).toFixed(3)}rad)`
    l.el.style.transform = `translate(-50%,0) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
  })
}
