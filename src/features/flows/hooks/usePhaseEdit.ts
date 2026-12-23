import { useState } from 'react'
import { deletePhase, insertPhase, updatePhase } from '../data/tables'
import { nextPosition } from '../lib/templateOrder'
import type { Phase, Template } from '../components/TemplateEditorParts'
import type { TplPhases } from './useTplPhases'
import type { TplSaving } from './useTplSaving'

const NEW = { name: '', description: '' }

/** Adding, changing and deleting a phase */
export function usePhaseEdit(template: Template, saving: TplSaving, { phases, setPhases, counts }: TplPhases) {
  const { supabase, save, flash } = saving
  const [editingPhaseId, setEditingPhaseId] = useState<string | null>(null)
  const [phaseDraft, setPhaseDraft] = useState(NEW)
  const [addingPhase, setAddingPhase] = useState(false)
  const [newPhase, setNewPhase] = useState(NEW)
  return {
    ...{ editingPhaseId, setEditingPhaseId, phaseDraft, setPhaseDraft },
    ...{ addingPhase, setAddingPhase, newPhase, setNewPhase },
    startEditPhase: (p: Phase) => {
      setEditingPhaseId(p.id)
      setPhaseDraft({ name: p.name, description: p.description || '' })
    },
    savePhase: async (id: string) => {
      const patch = { name: phaseDraft.name.trim(), description: phaseDraft.description || null }
      if (!(await save(() => updatePhase(supabase, id, patch)))) return
      setPhases(ps => ps.map(p => (p.id === id ? { ...p, ...patch } : p)))
      setEditingPhaseId(open => (open === id ? null : open))
      flash('Phase saved')
    },
    /** The steps go with their phase in one change: a refusal leaves everything as it was. */
    deletePhase: async (id: string) => {
      const steps = phases.find(p => p.id === id)?.steps || []
      const blocked = steps.reduce((n, s) => n + (counts[s.id]?.departments || 0), 0)
      if (blocked)
        return flash(
          `Blocked: steps in this phase have ${blocked} active assignment(s). Clear them under Step Assignment first.`,
          false,
        )
      if (!window.confirm('Delete this phase and ALL its steps?')) return
      if (!(await save(() => deletePhase(supabase, id)))) return
      setPhases(ps => ps.filter(p => p.id !== id))
      flash('Phase deleted')
    },
    addPhase: async () => {
      const row = {
        template_id: template.id,
        tenant_id: template.tenant_id,
        name: newPhase.name.trim(),
        description: newPhase.description || null,
        position: nextPosition(phases),
        is_active: true,
      }
      if (!row.name) return
      const made = await save(() => insertPhase(supabase, row).select('id, name, description, position').single())
      const phase = made?.data
      if (!phase) return
      setPhases(ps => [...ps, { ...phase, steps: [] }])
      setNewPhase(NEW)
      setAddingPhase(false)
      flash('Phase added')
    },
  }
}
