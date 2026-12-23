// What the workflow editor shows, worked out from the boxes, arrows, notes and folders of a draft.
import { C } from '@/shared/ui/kit'
import {
  H,
  KIND,
  NOTE_COLORS,
  STEP_KINDS,
  W,
  type Ann,
  type Issue,
  type Pt,
  type Step,
  type WEdge,
  type WNode,
} from '../components/flowShared'

function triggerText(n: WNode) {
  const c = n.config || {}
  if (c.trigger === 'SCHEDULE') {
    const s = c.schedule || {}
    return s.every ? `Every ${s.every}${s.every !== 'hour' ? ` at ${s.at || '08:00'}` : ''}` : 'On a schedule'
  }
  if (c.trigger === 'WEBHOOK') return 'A message arrives (web link)'
  if (c.trigger === 'MANUAL') return 'Started by a button'
  return 'A shipment form is submitted'
}

/** The name of a box: its step, the label a person gave it, or what it does. */
export function boxTitle(n: WNode | null | undefined, steps: Step[]) {
  if (!n) return '?'
  if (STEP_KINDS.includes(n.kind)) return steps.find(s => s.id === n.step_id)?.name || 'Step'
  if (n.label) return n.label
  if (n.kind === 'START') return triggerText(n)
  return n.kind === 'END' ? 'End' : KIND[n.kind].label
}

export function publishState(tpl: { flow_version: number; flow_dirty: boolean } | null) {
  if (!tpl?.flow_version) return { t: 'DRAFT · NOT PUBLISHED', c: C.amber }
  return tpl.flow_dirty
    ? { t: `PUBLISHED v${tpl.flow_version} · UNPUBLISHED CHANGES`, c: C.orange }
    : { t: `PUBLISHED v${tpl.flow_version} · LIVE`, c: C.green }
}

export const countIssues = (issues: Issue[], severity: Issue['severity']) =>
  issues.filter(i => i.severity === severity).length

// ── Speed ───────────────────────────────────────────────────────────────────
export type Speed = Record<string, { avg: number | null; runs: number; running: number }>
export const speedKey = (n: Pick<WNode, 'step_id' | 'kind' | 'label'>) => n.step_id || `${n.kind}:${n.label || ''}`

export function speedOf(rows: { step_key: string; avg_hours: number | null; runs: number; running: number }[]): Speed {
  return Object.fromEntries(
    rows.map(r => [r.step_key, { avg: r.avg_hours, runs: Number(r.runs), running: Number(r.running) }]),
  )
}

/** The box where work waits longest; the start and the end do not count. */
export function slowestBox(nodes: WNode[], speed: Speed | null): string | null {
  let best: string | null = null
  let most = -1
  for (const n of nodes) {
    const avg = speed?.[speedKey(n)]?.avg
    if (avg == null || Number(avg) <= most || n.kind === 'START' || n.kind === 'END') continue
    most = Number(avg)
    best = n.id
  }
  return best
}

// ── Folders ─────────────────────────────────────────────────────────────────
type FolderNode = WNode & { count: number; ann: Ann }

/** The folder of each box. */
export const foldersByBox = (notes: Ann[]): Record<string, Ann> =>
  Object.fromEntries(notes.filter(a => a.kind === 'GROUP').flatMap(g => g.node_ids.map(id => [id, g] as const)))

/** The frame around the boxes of a folder, or null when none of them is left. */
export function folderFrame(g: Ann, nodes: WNode[]) {
  const inside = nodes.filter(n => g.node_ids.includes(n.id))
  if (!inside.length) return null
  const xs = inside.map(n => n.pos_x)
  const ys = inside.map(n => n.pos_y)
  const x0 = Math.min(...xs) - W / 2 - 24
  const x1 = Math.max(...xs) + W / 2 + 24
  const y0 = Math.min(...ys) - 44
  const y1 = Math.max(...ys) + H + 34
  return { x0, y0, x1, y1, cx: Math.round((x0 + x1) / 2), cy: Math.round((y0 + y1) / 2 - H / 2), count: inside.length }
}

/** A closed folder is drawn as one box, "g:" and its id. */
export function closedFolders(notes: Ann[], nodes: WNode[]): Record<string, FolderNode> {
  const out: Record<string, FolderNode> = {}
  for (const g of notes) {
    const f = g.kind === 'GROUP' && g.collapsed ? folderFrame(g, nodes) : null
    if (!f) continue
    const id = 'g:' + g.id
    const box = { id, kind: 'TASK' as const, label: g.text, step_id: null, config: {}, pos_x: f.cx, pos_y: f.cy }
    out[id] = { ...box, count: f.count, ann: g }
  }
  return out
}

// ── Arrows ──────────────────────────────────────────────────────────────────
type DrawnArrow = { e: WEdge; a: WNode; b: WNode; redirected: boolean }

/** The arrows to draw. One that ends inside a closed folder points at the folder; arrows inside it are left out. */
export function drawnArrows(edges: WEdge[], folderOf: Record<string, Ann>, boxOf: (id: string) => WNode | undefined) {
  const shownId = (id: string) => (folderOf[id]?.collapsed ? 'g:' + folderOf[id].id : id)
  const out: DrawnArrow[] = []
  const seen = new Set<string>()
  for (const e of edges) {
    const from = shownId(e.from_node)
    const to = shownId(e.to_node)
    const a = boxOf(from)
    const b = boxOf(to)
    if (from === to || !a || !b) continue
    const redirected = from !== e.from_node || to !== e.to_node
    const key = redirected ? `${from}|${to}|${from === e.from_node ? e.branch : ''}` : e.id
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ e, a, b, redirected })
  }
  return out
}

// ── Small map ───────────────────────────────────────────────────────────────
type MapItem = { x: number; y: number; w: number; h: number; c: string; s: boolean }

export const mapItems = (visible: WNode[], folders: FolderNode[], stickies: Ann[], sel: Set<string>): MapItem[] => [
  ...visible.map(n => ({ x: n.pos_x - W / 2, y: n.pos_y, w: W, h: H, c: KIND[n.kind].color, s: sel.has(n.id) })),
  ...folders.map(g => ({ x: g.pos_x - W / 2, y: g.pos_y, w: W, h: H, c: C.blue, s: false })),
  ...stickies.map(a => ({ x: a.pos_x, y: a.pos_y, w: a.width, h: 70, c: NOTE_COLORS[a.color] || C.amber, s: false })),
]

/** The corner, the scale and the size of the small map: at most 190 by 120. */
export function mapFrame(items: MapItem[]) {
  if (!items.length) return null
  const x0 = Math.min(...items.map(i => i.x)) - 80
  const y0 = Math.min(...items.map(i => i.y)) - 80
  const x1 = Math.max(...items.map(i => i.x + i.w)) + 80
  const y1 = Math.max(...items.map(i => i.y + i.h)) + 80
  const s = Math.min(190 / (x1 - x0), 120 / (y1 - y0))
  return { x0, y0, s, w: (x1 - x0) * s, h: (y1 - y0) * s }
}

/** Where the canvas must stand to have the first boxes in the middle, at the top. */
export function middle(nodes: WNode[], width: number): Pt {
  const xs = nodes.map(n => n.pos_x)
  return { x: width / 2 - (Math.min(...xs) + Math.max(...xs)) / 2, y: 40 - Math.min(...nodes.map(n => n.pos_y)) }
}
