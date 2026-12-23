// What the page of one shipment shows of its process: the steps by phase, and the tools on offer. No database calls.
import type { SystemTool } from '@/lib/tools'
import type { StepDef } from '../data/pages'

type Phase = NonNullable<StepDef['phases']>
type Row = { steps: StepDef | null }
type PhaseOf<T> = { phase: Phase; steps: (T & { stepDef: StepDef })[] }

/** The steps of a shipment under their phases, both in the order of the template. A step without a phase is left out. */
export function stepsByPhase<T extends Row>(rows: T[]): PhaseOf<T>[] {
  const found = new Map<string, PhaseOf<T>>()
  for (const row of rows) {
    const phase = row.steps?.phases
    if (!row.steps || !phase) continue
    const of = found.get(phase.id) || { phase, steps: [] }
    of.steps.push({ ...row, stepDef: row.steps })
    found.set(phase.id, of)
  }
  const phases = [...found.values()].sort((a, b) => a.phase.position - b.phase.position)
  for (const p of phases) p.steps.sort((a, b) => a.stepDef.position - b.stepDef.position)
  return phases
}

/** The tools offered under a shipment of this module. A tool without modules is for all of them. */
export const toolsOf = (tools: SystemTool[], module: string | null): SystemTool[] =>
  tools.filter(
    t =>
      t.status === 'ACTIVE' && t.show_on_shipment && (!t.modules?.length || (!!module && t.modules.includes(module))),
  )

/** The tool of one step, when it is in use. */
export const toolOfStep = (tools: SystemTool[], type: string | null): SystemTool | undefined =>
  type ? tools.find(t => t.code === type && t.status === 'ACTIVE') : undefined
