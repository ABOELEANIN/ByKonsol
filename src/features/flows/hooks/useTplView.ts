import { useState } from 'react'
import type { Phase, Step } from '../components/TemplateEditorParts'
import type { TplPhases } from './useTplPhases'

/** What is open, folded or being dragged. Phases start folded on every visit. */
export function useTplView(initial: Phase[], { phases, movePhaseBefore }: TplPhases) {
  const [tab, setTab] = useState<'FLOW' | 'STEPS'>('FLOW')
  const [formFor, setFormFor] = useState<Step | null>(null)
  const [dragPhase, setDragPhase] = useState<string | null>(null)
  const [dragStep, setDragStep] = useState<{ id: string; from: string } | null>(null)
  const [dropHint, setDropHint] = useState<string | null>(null) // 'p:<id>' | 's:<id>' | 'end:<phaseId>'
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(initial.map(p => p.id)))
  return {
    ...{ tab, setTab, formFor, setFormFor, collapsed },
    ...{ dragPhase, setDragPhase, dragStep, setDragStep, dropHint, setDropHint },
    toggleCollapse: (id: string) =>
      setCollapsed(c => (c.has(id) ? new Set([...c].filter(x => x !== id)) : new Set([...c, id]))),
    collapseAll: () => setCollapsed(new Set(phases.map(p => p.id))),
    expandAll: () => setCollapsed(new Set()),
    allCollapsed: phases.length > 0 && phases.every(p => collapsed.has(p.id)),
    dropPhaseOn: (target: string) => {
      if (dragPhase) movePhaseBefore(dragPhase, target)
    },
    endDrag: () => {
      setDragPhase(null)
      setDragStep(null)
      setDropHint(null)
    },
  }
}
