// Places, arrows and views on the canvas of the workflow editor.
import { C } from '@/shared/ui/kit'
import {
  BRANCHING,
  H,
  KIND,
  W,
  branchLabel,
  ruleText,
  type FField,
  type Pt,
  type WEdge,
  type WNode,
} from '../components/flowShared'

type Place = Pick<WNode, 'id' | 'pos_x' | 'pos_y'>
type Branch = 'YES' | 'NO' | null

/** Boxes stand on a grid of 10 */
export const snap = (v: number) => Math.round(v / 10) * 10

/** Where these boxes stand now */
export const placesOf = (nodes: Place[], ids: string[]): Record<string, Pt> =>
  Object.fromEntries(nodes.filter(n => ids.includes(n.id)).map(n => [n.id, { x: n.pos_x, y: n.pos_y }]))

/** The boxes a drawn rectangle touches; the start is never chosen */
export function boxesIn(nodes: WNode[], a: Pt, b: Pt): string[] {
  const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
  const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)]
  const touched = (n: WNode) => n.pos_x + W / 2 > x0 && n.pos_x - W / 2 < x1 && n.pos_y + H > y0 && n.pos_y < y1
  return nodes.filter(n => n.kind !== 'START' && touched(n)).map(n => n.id)
}

/** These boxes and every box after them */
export function withFollowers(edges: Pick<WEdge, 'from_node' | 'to_node'>[], seeds: string[]): Set<string> {
  const out = new Set(seeds)
  // a Set also visits what is added while it is read
  for (const id of out) for (const e of edges) if (e.from_node === id) out.add(e.to_node)
  return out
}

/** The zoom and the place that show all boxes in a window of this size */
export function fitView(nodes: Place[], width: number, height: number) {
  const xs = nodes.map(n => n.pos_x)
  const ys = nodes.map(n => n.pos_y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const whole = Math.min(width / (x1 - x0 + W + 120), height / (y1 - y0 + H + 80))
  const zoom = Math.max(0.2, Math.min(1.2, whole))
  return { zoom, pan: { x: width / 2 - ((x0 + x1) / 2) * zoom, y: 30 - (y0 - 10) * zoom } }
}

/** Where an arrow leaves a box; YES and NO have their own place */
export function outPt(n: WNode, branch: Branch): Pt {
  const side = branch === 'NO' ? 60 : -60
  return { x: n.pos_x + (BRANCHING.includes(n.kind) ? side : 0), y: n.pos_y + H }
}
export const inPt = (n: Place): Pt => ({ x: n.pos_x, y: n.pos_y })

/** The line of an arrow; one that goes back up runs around the side */
export function arrowPath(a: Pt, b: Pt) {
  const dy = Math.max(40, Math.abs(b.y - a.y) / 2)
  if (b.y >= a.y + 10) return `M ${a.x} ${a.y} C ${a.x} ${a.y + dy}, ${b.x} ${b.y - dy}, ${b.x} ${b.y}`
  const side = (b.x >= a.x ? 1 : -1) * (W / 2 + 60)
  return `M ${a.x} ${a.y} C ${a.x} ${a.y + 80}, ${a.x + side} ${a.y + 80}, ${a.x + side} ${(a.y + b.y) / 2} S ${b.x} ${b.y - 80}, ${b.x} ${b.y}`
}

/** The middle of an arrow, where its text stands */
export function arrowMiddle(a: Pt, b: Pt): Pt {
  const around = b.y < a.y ? (b.x >= a.x ? 1 : -1) * (W / 2 + 60) : 0
  return { x: (a.x + b.x) / 2 + around, y: (a.y + b.y) / 2 }
}

/** The colour of an arrow by what it stands for; `plain` when it stands for nothing special */
export function arrowColor(e: WEdge, plain: string) {
  if (e.branch) return e.branch === 'YES' ? C.green : C.red
  if (e.config?.fallback) return C.amber
  if (e.config?.category) return KIND.AI_ROUTER.color
  return (e.config?.rules || []).length ? C.orange : plain
}

/** The words on an arrow that leaves box `from` */
export function arrowText(e: WEdge, from: WNode, fields: FField[]) {
  const { rules, fallback, category, match, is_else }: NonNullable<WEdge['config']> = e.config || {}
  if (e.branch) return branchLabel(from, e.branch)
  if (fallback) return 'FALLBACK'
  if (category) return category
  if (rules?.length) return ruleText(rules, match || 'ALL', fields)
  if (is_else) return 'ELSE'
  return from.kind === 'AI_ROUTER' ? 'CHOOSE CATEGORY' : ''
}
