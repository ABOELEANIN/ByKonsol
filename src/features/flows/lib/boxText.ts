import { ruleText, type FField, type Kind, type NodeConfig, type Step, type WNode } from '../components/flowShared'

type Named = { id: string; name: string }
/** What the small line of a box needs to know besides the box itself. */
export type BoxWorld = {
  phases: Named[]
  fields: FField[]
  depts: Named[]
  fns: Named[]
  assigned: Set<string>
  tplList: Named[]
}

const namesOf = (ids: string[] | undefined, list: Named[]) =>
  (ids || []).map(id => list.find(x => x.id === id)?.name).filter(Boolean)
const listed = (names: (string | undefined)[], none: string) => names.filter(Boolean).join(', ') || none

/** The step behind a box: its phase, its time limit, and that nobody has it yet */
const stepText = (step: Step | undefined, w: BoxWorld) =>
  step
    ? [
        w.phases.find(p => p.id === step.phase_id)?.name,
        step.sla_hours && `SLA ${step.sla_hours}h`,
        !w.assigned.has(step.id) && 'NOT ASSIGNED',
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

const agentText = (c: NodeConfig) =>
  (c.goal ? `Goal: ${c.goal}` : 'No goal yet') + (c.tools?.length ? ` · ${c.tools.length} tools` : '')
const subflowText = (c: NodeConfig, w: BoxWorld) =>
  c.template_id
    ? `Runs “${w.tplList.find(t => t.id === c.template_id)?.name || 'another workflow'}”`
    : 'No workflow chosen yet'
const mailText = (c: NodeConfig, w: BoxWorld) =>
  `To: ${listed([...(Array.isArray(c.to) ? c.to : []), ...namesOf(c.department_ids, w.depts)], 'nobody yet')}`
const notifyText = (c: NodeConfig, w: BoxWorld) =>
  `To: ${listed([...namesOf(c.department_ids, w.depts), ...namesOf(c.function_ids, w.fns)], 'everyone')}`

const TEXT: Partial<Record<Kind, (c: NodeConfig, w: BoxWorld) => string>> = {
  START: () => 'Trigger',
  APPROVAL: c => (c.approver === 'ASSIGNMENTS' ? 'Approver: assigned departments' : "Approver: starter's manager"),
  WAIT: c => `Wait ${c.amount || '?'} ${c.unit || 'days'}`,
  CONDITION: (c, w) => (c.rules?.length ? ruleText(c.rules, c.match, w.fields) : 'No rule yet'),
  EMAIL: mailText,
  WEBHOOK: c => (c.url ? `${c.method || 'POST'} ${c.url}` : 'No web address yet'),
  NOTIFY: notifyText,
  AI_AGENT: agentText,
  AI_ROUTER: c => c.categories?.map(x => x.name).join(' / ') || 'No categories yet',
  AI_EXTRACT: c => (c.fields?.length ? `Finds: ${c.fields.map(f => f.label || f.key).join(', ')}` : 'No fields yet'),
  AI_WRITE: c => (c.instruction ? `${c.style || 'free'}: ${c.instruction}` : 'No instruction yet'),
  AI_GUARD: c => (c.text ? `Checks ${c.text}` : 'No text to check yet'),
  SUBFLOW: subflowText,
}

/** The small line under the name of a box: what it does, or what is still missing. */
export function boxText(box: WNode, step: Step | undefined, world: BoxWorld): string {
  if (box.kind === 'TASK' || box.kind === 'DECISION') return stepText(step, world)
  return TEXT[box.kind]?.(box.config || {}, world) ?? ''
}
