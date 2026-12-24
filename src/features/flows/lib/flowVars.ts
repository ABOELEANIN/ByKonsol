import { AI_KINDS, FField, KIND, Step, VarGroup, WEdge, WNode } from '../components/flowShared'

// ── Results of AI boxes and sub-workflows (usable as {{vars.…}} and in rules)
export function aiFieldsOf(x: WNode, title: (n?: WNode | null) => string): FField[] {
  const cfg: NonNullable<WNode['config']> = x.config || {}
  const key = cfg.out_key || 'result',
    t = title(x)
  const mk = (f: string, l: string, ty = 'TEXT') => ({
    step_id: 'vars',
    field_key: `${key}.${f}`,
    label: `${t} · ${l}`,
    field_type: ty,
  })
  if (x.kind === 'AI_AGENT') return [mk('answer', 'Answer'), mk('confidence', 'Confidence', 'NUMBER')]
  if (x.kind === 'AI_ROUTER')
    return [mk('category', 'Category'), mk('confidence', 'Confidence', 'NUMBER'), mk('reason', 'Reason')]
  if (x.kind === 'AI_EXTRACT')
    return [
      ...(cfg.fields || [])
        .filter(f => f.key)
        .map(f => mk(f.key, f.label || f.key, f.type === 'number' ? 'NUMBER' : 'TEXT')),
      mk('confidence', 'Confidence', 'NUMBER'),
    ]
  if (x.kind === 'AI_WRITE') return [mk('text', 'Text')]
  if (x.kind === 'AI_GUARD') return [mk('safe', 'Safe (true/false)'), mk('reason', 'Reason')]
  if (x.kind === 'SUBFLOW') return [mk('reference', 'Reference'), mk('status', 'Status')]
  return []
}

const ALWAYS: VarGroup[] = [
  {
    title: 'This shipment',
    items: [
      { token: 'shipment.reference', label: 'Reference' },
      { token: 'shipment.status', label: 'Status' },
      { token: 'shipment.created_at', label: 'Created on' },
    ],
  },
  {
    title: 'General',
    items: [
      { token: 'company', label: 'Organization name' },
      { token: 'created_by', label: 'Person who started it' },
      { token: 'today', label: "Today's date" },
    ],
  },
]

/** The names inside the sample of the starting data, a name inside another one with a dot. */
const flat = (o: unknown, p = ''): string[] =>
  isGroup(o) ? Object.entries(o).flatMap(([k, v]) => (isGroup(v) ? flat(v, p + k + '.') : [p + k])) : []
const isGroup = (o: unknown): o is object => !!o && typeof o === 'object' && !Array.isArray(o)

function startGroup(start?: WNode): VarGroup {
  const known = flat(start?.config?.sample)
  return {
    title: 'Starting data (trigger)',
    items: (known.length ? known : ['reference']).map(k => ({
      token: 'trigger.' + k,
      label: k.replace(/[._]/g, ' '),
    })),
  }
}

/** Every box from which arrows lead to this one, directly or over other boxes. */
function boxesBefore(id: string, edges: WEdge[]): Set<string> {
  const before = new Set<string>()
  const open = [id]
  while (open.length) {
    const at = open.shift()
    for (const { from_node } of edges.filter(e => e.to_node === at && !before.has(e.from_node))) {
      before.add(from_node)
      open.push(from_node)
    }
  }
  return before
}

function resultGroup(x: WNode, title: (n?: WNode | null) => string): VarGroup {
  return {
    title: `${KIND[x.kind].label} · ${title(x)}`,
    items: aiFieldsOf(x, title).map(f => ({
      token: `vars.${f.field_key}`,
      label: f.label.split(' · ').pop() || f.field_key,
    })),
  }
}

const NO_TEXT = ['TABLE', 'ATTACHMENT', 'OLE_OBJECT']
function formGroup(sid: string, steps: Step[], fields: FField[]): VarGroup {
  return {
    title: `Form · ${steps.find(s => s.id === sid)?.name || 'Step'}`,
    items: fields
      .filter(f => f.step_id === sid && !NO_TEXT.includes(f.field_type))
      .map(f => ({ token: 'form.' + f.field_key, label: f.label })),
  }
}

// ── Data menu for a box: what is known at that point of the flow ───────
export function varsFor(
  n: WNode | null,
  ctx: {
    start?: WNode
    nodes: WNode[]
    edges: WEdge[]
    steps: Step[]
    fields: FField[]
    title: (n?: WNode | null) => string
  },
): VarGroup[] {
  const { start, nodes, edges, steps, fields, title } = ctx
  const before = n && boxesBefore(n.id, edges)
  const known = before ? nodes.filter(x => before.has(x.id)) : nodes
  const results = known.filter(x => AI_KINDS.includes(x.kind) || x.kind === 'SUBFLOW')
  const upSteps = n ? known.flatMap(x => x.step_id || []) : steps.map(s => s.id)
  const found = [
    ...results.map(x => resultGroup(x, title)),
    ...Array.from(new Set(upSteps), sid => formGroup(sid, steps, fields)),
  ]
  return [...ALWAYS, startGroup(start), ...found.filter(g => g.items.length)]
}
