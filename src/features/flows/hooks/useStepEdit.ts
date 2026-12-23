import { useState } from 'react'
import type { Enums } from '@/infra/supabase/database.types'
import { deleteStep, insertStep, updateStep } from '../data/tables'
import { nextPosition } from '../lib/templateOrder'
import type { Step, Template } from '../components/TemplateEditorParts'
import type { TplPhases } from './useTplPhases'
import type { TplSaving } from './useTplSaving'

const NEW = {
  ...{ name: '', description: '', sla_hours: '', sender_party: '', lsp_role: '' },
  ...{ is_optional: false, is_external: false },
}
const parties = (d: { sender_party?: string | null; lsp_role?: string | null }) => ({
  sender_party: (d.sender_party || null) as Enums<'party_code'> | null,
  lsp_role: (d.lsp_role || null) as Enums<'lsp_role'> | null,
})

/** Adding, changing and deleting a step */
export function useStepEdit(template: Template, saving: TplSaving, { phases, setPhases, counts }: TplPhases) {
  const { supabase, save, flash } = saving
  const [editingStepId, setEditingStepId] = useState<string | null>(null)
  const [stepDraft, setStepDraft] = useState<Partial<Step>>({})
  const [addingStepToPhase, setAddingStepToPhase] = useState<string | null>(null)
  const [newStep, setNewStep] = useState(NEW)
  const changeSteps = (phaseId: string, to: (steps: Step[]) => Step[]) =>
    setPhases(ps => ps.map(p => (p.id === phaseId ? { ...p, steps: to(p.steps) } : p)))
  return {
    ...{ editingStepId, setEditingStepId, stepDraft, setStepDraft },
    ...{ addingStepToPhase, setAddingStepToPhase, newStep, setNewStep },
    startAddStep: (phaseId: string) => {
      setAddingStepToPhase(phaseId)
      setNewStep(NEW)
    },
    startEditStep: (step: Step) => {
      setEditingStepId(step.id)
      setStepDraft({ ...step })
    },
    saveStep: async (phaseId: string, id: string) => {
      const patch = {
        name: stepDraft.name?.trim() || '',
        description: stepDraft.description || null,
        is_optional: !!stepDraft.is_optional,
        is_external: !!stepDraft.is_external,
        is_milestone: !!stepDraft.is_milestone,
        sla_hours: stepDraft.sla_hours || null,
        ...parties(stepDraft),
      }
      if (!(await save(() => updateStep(supabase, id, patch)))) return
      changeSteps(phaseId, steps => steps.map(s => (s.id === id ? { ...s, ...patch } : s)))
      setEditingStepId(open => (open === id ? null : open))
      flash('Step saved')
    },
    deleteStep: async (phaseId: string, id: string) => {
      const departments = counts[id]?.departments
      if (departments)
        return flash(
          `Blocked: this step is assigned to ${departments} department(s). Clear them under Step Assignment first.`,
          false,
        )
      if (!window.confirm('Delete this step?')) return
      if (!(await save(() => deleteStep(supabase, id)))) return
      changeSteps(phaseId, steps => steps.filter(s => s.id !== id))
      flash('Step deleted')
    },
    addStep: async (phaseId: string) => {
      const row = {
        phase_id: phaseId,
        tenant_id: template.tenant_id,
        name: newStep.name.trim(),
        description: newStep.description || null,
        position: nextPosition(phases.find(p => p.id === phaseId)?.steps || []),
        is_optional: newStep.is_optional,
        is_external: newStep.is_external,
        sla_hours: parseInt(newStep.sla_hours) || null,
        ...parties(newStep),
        is_active: true,
        dependency_mode: 'ALL' as const,
      }
      if (!row.name) return
      const made = await save(() =>
        insertStep(supabase, row)
          .select('id, name, description, position, is_optional, is_external, sla_hours, sender_party, lsp_role')
          .single(),
      )
      const step = made?.data
      if (!step) return
      changeSteps(phaseId, steps => [...steps, step])
      setNewStep(NEW)
      setAddingStepToPhase(open => (open === phaseId ? null : open))
      flash('Step added')
    },
  }
}
