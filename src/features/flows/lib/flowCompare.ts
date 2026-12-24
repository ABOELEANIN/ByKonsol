// Matches the boxes of two versions of a workflow. Every version has its own ids, so boxes are matched by what they are:
// the step they stand for, or their kind and label.
import { KIND, type Diff, type Kind, type Snapshot, type Step, type WEdge, type WNode } from '../components/flowShared'
import type { FlowRow } from '../components/FlowDebug'

type Box = { id: string; kind: string; label: string | null; step_id: string | null }
type Arrow = { from_node: string; to_node: string; branch: string | null }

/** A key for each box, by its id. The second box with the same key gets "#2", and so on. */
export function boxKeys(boxes: Box[]): Record<string, string> {
  const count: Record<string, number> = {}
  const out: Record<string, string> = {}
  for (const n of boxes) {
    const k = n.step_id ? 's:' + n.step_id : `${n.kind}:${(n.label || '').trim().toLowerCase()}`
    count[k] = (count[k] || 0) + 1
    out[n.id] = count[k] > 1 ? `${k}#${count[k]}` : k
  }
  return out
}

const stepChanged = (a: Step, b: Step) =>
  a.name !== b.name ||
  (a.sla_hours ?? null) !== (b.sla_hours ?? null) ||
  (a.description || '') !== (b.description || '')

type Told = { config?: unknown; label?: string | null }
const boxChanged = (a: Told, b: Told) =>
  JSON.stringify(a.config || {}) !== JSON.stringify(b.config || {}) || (a.label || '') !== (b.label || '')

/** What the draft added, changed and removed since a saved version. */
export function compareDraft(
  draft: { nodes: WNode[]; edges: WEdge[]; steps: Step[] },
  old: Snapshot,
): Omit<Diff, 'label'> {
  const oldBoxes = old.nodes || []
  const oldStep = (id: string | null) => (old.steps || []).find(s => s.id === id)
  const oldKeys = boxKeys(oldBoxes)
  const keys = boxKeys(draft.nodes)
  const oldByKey = new Map(oldBoxes.map(n => [oldKeys[n.id], n]))
  const markOf = (n: WNode) => {
    const o = oldByKey.get(keys[n.id])
    if (!o) return 'ADDED'
    const now = draft.steps.find(s => s.id === n.step_id)
    const before = oldStep(n.step_id)
    return boxChanged(o, n) || (now && before && stepChanged(now, before)) ? 'CHANGED' : null
  }
  const marks: Diff['marks'] = {}
  for (const n of draft.nodes) {
    const mark = markOf(n)
    if (mark) marks[n.id] = mark
  }
  const kept = new Set(Object.values(keys))
  const nameOf = (o: Box) =>
    o.step_id ? oldStep(o.step_id)?.name || 'Step' : o.label || KIND[o.kind as Kind]?.label || o.kind
  const arrows = (list: Arrow[], of: Record<string, string>) =>
    new Set(list.map(e => `${of[e.from_node]}>${of[e.to_node]}>${e.branch || ''}`))
  const was = arrows(old.edges || [], oldKeys)
  const is = arrows(draft.edges, keys)
  return {
    marks,
    removed: oldBoxes.filter(o => !kept.has(oldKeys[o.id])).map(nameOf),
    arrowsAdded: [...is].filter(x => !was.has(x)).length,
    arrowsRemoved: [...was].filter(x => !is.has(x)).length,
  }
}

type Match = { boxes: Record<string, string>; arrows: Record<string, string> }

/** The box and the arrow of the draft for each box and arrow of a published version. */
export function matchVersion(
  draft: { nodes: Box[]; edges: (Arrow & { id: string })[] },
  version: { nodes: Box[]; edges: (Arrow & { id: string })[] },
): Match {
  const byKey = Object.fromEntries(Object.entries(boxKeys(draft.nodes)).map(([id, k]) => [k, id]))
  const boxes: Record<string, string> = {}
  for (const [id, k] of Object.entries(boxKeys(version.nodes))) if (byKey[k]) boxes[id] = byKey[k]
  const arrows: Record<string, string> = {}
  for (const e of version.edges) {
    const same = draft.edges.find(
      x =>
        x.from_node === boxes[e.from_node] && x.to_node === boxes[e.to_node] && (x.branch || '') === (e.branch || ''),
    )
    if (same) arrows[e.id] = same.id
  }
  return { boxes, arrows }
}

/** A run of the draft itself: every box and arrow is its own match. */
export const matchDraft = (draft: { nodes: { id: string }[]; edges: { id: string }[] }): Match => ({
  boxes: Object.fromEntries(draft.nodes.map(n => [n.id, n.id])),
  arrows: Object.fromEntries(draft.edges.map(e => [e.id, e.id])),
})

export type RunMap = {
  flow: Record<string, FlowRow>
  fired: Record<string, boolean>
  runNode: Record<string, string>
}

/** The state of a run, put on the boxes and arrows of the draft. */
export function runOnDraft(rows: FlowRow[], arrows: { edge_id: string; fired: boolean }[], match: Match): RunMap {
  const out: RunMap = { flow: {}, fired: {}, runNode: {} }
  for (const row of rows) {
    const id = match.boxes[row.node_id]
    if (!id) continue
    out.flow[id] = row
    out.runNode[id] = row.node_id
  }
  for (const x of arrows) {
    const id = match.arrows[x.edge_id]
    if (id) out.fired[id] = out.fired[id] || x.fired
  }
  return out
}
