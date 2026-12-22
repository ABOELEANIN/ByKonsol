import { AI_KINDS, FField, KIND, Step, VarGroup, WEdge, WNode } from '../components/flowShared'

// ── Results of AI boxes and sub-workflows (usable as {{vars.…}} and in rules)
export function aiFieldsOf(x: WNode, title: (n?: WNode | null) => string): FField[] {
  const key = x.config?.out_key || 'result',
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
      ...(x.config?.fields || [])
        .filter((f: any) => f.key)
        .map((f: any) => mk(f.key, f.label || f.key, f.type === 'number' ? 'NUMBER' : 'TEXT')),
      mk('confidence', 'Confidence', 'NUMBER'),
    ]
  if (x.kind === 'AI_WRITE') return [mk('text', 'Text')]
  if (x.kind === 'AI_GUARD') return [mk('safe', 'Safe (true/false)'), mk('reason', 'Reason')]
  if (x.kind === 'SUBFLOW') return [mk('reference', 'Reference'), mk('status', 'Status')]
  return []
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
  const g: VarGroup[] = [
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
  const sample = start?.config?.sample
  const flat = (o: any, p = ''): string[] =>
    o && typeof o === 'object' && !Array.isArray(o)
      ? Object.keys(o).flatMap(k =>
          typeof o[k] === 'object' && o[k] && !Array.isArray(o[k]) ? flat(o[k], p + k + '.') : [p + k],
        )
      : []
  const tk = typeof sample === 'object' ? flat(sample) : []
  g.push({
    title: 'Starting data (trigger)',
    items: (tk.length ? tk : ['reference']).map(k => ({ token: 'trigger.' + k, label: k.replace(/[._]/g, ' ') })),
  })
  const up = new Set<string>()
  if (n) {
    const q = [n.id]
    while (q.length) {
      const id = q.shift()!
      for (const e of edges)
        if (e.to_node === id && !up.has(e.from_node)) {
          up.add(e.from_node)
          q.push(e.from_node)
        }
    }
  }
  for (const x of nodes.filter(x => (n ? up.has(x.id) : true) && (AI_KINDS.includes(x.kind) || x.kind === 'SUBFLOW'))) {
    const items = aiFieldsOf(x, title).map(f => ({
      token: `vars.${f.field_key}`,
      label: f.label.split(' · ').pop() || f.field_key,
    }))
    if (items.length) g.push({ title: `${KIND[x.kind].label} · ${title(x)}`, items })
  }
  const upSteps = n ? nodes.filter(x => up.has(x.id) && x.step_id).map(x => x.step_id!) : steps.map(s => s.id)
  for (const sid of Array.from(new Set(upSteps))) {
    const fs = fields.filter(f => f.step_id === sid && !['TABLE', 'ATTACHMENT', 'OLE_OBJECT'].includes(f.field_type))
    if (fs.length)
      g.push({
        title: `Form · ${steps.find(s => s.id === sid)?.name || 'Step'}`,
        items: fs.map(f => ({ token: 'form.' + f.field_key, label: f.label })),
      })
  }
  return g
}
