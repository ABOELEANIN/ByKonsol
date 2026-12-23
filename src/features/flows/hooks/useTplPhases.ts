import { useCallback, useEffect, useState } from 'react'
import { rowsOf } from '@/shared/lib/answers'
import { editorPhases } from '../data/reads'
import { reorderPhases, reorderSteps, templateStepAssignments } from '../data/templates'
import { byPosition, inOrder, putBefore, shifted, withSteps } from '../lib/templateOrder'
import type { Phase } from '../components/TemplateEditorParts'
import type { TplSaving } from './useTplSaving'

type Count = { departments: number; fields: number }

/** The phases and steps of one template, their order, and what hangs on each step */
export function useTplPhases(templateId: string, initial: Phase[], { supabase, flash, refused }: TplSaving) {
  const [phases, setPhases] = useState<Phase[]>(initial)
  const [counts, setCounts] = useState<Record<string, Count>>({})

  /** Shows what the database holds; without an answer the list stays as it is. */
  const reloadPhases = async () => {
    const { data, error } = await editorPhases(supabase, templateId)
    if (error) return refused(error)
    setPhases(rowsOf<Phase>(data).map(p => ({ ...p, steps: byPosition(p.steps || []) })))
  }

  const loadCounts = useCallback(async () => {
    const { data, error } = await templateStepAssignments(supabase, { p_template: templateId })
    if (error) return // the marks stay as they are; the database itself refuses to delete an assigned step
    const rows = rowsOf<{ step_id: string; departments: number; form_fields: number }>(data)
    setCounts(
      Object.fromEntries(
        rows.map(r => [r.step_id, { departments: Number(r.departments), fields: Number(r.form_fields) }]),
      ),
    )
  }, [templateId, supabase])
  useEffect(() => {
    loadCounts()
  }, [loadCounts])

  const done = async (error: unknown, text: string) => {
    if (!error) return flash(text)
    await reloadPhases()
    refused(error)
  }
  const orderPhases = async (ids: string[]) => {
    setPhases(ps => inOrder(ps, ids))
    const { error } = await reorderPhases(supabase, { p_template: templateId, p_ids: ids })
    await done(error, 'Phase order saved')
  }
  const orderSteps = async (phaseId: string, ids: string[]) => {
    setPhases(ps => withSteps(ps, phaseId, ids))
    const { error } = await reorderSteps(supabase, { p_phase: phaseId, p_ids: ids })
    await done(error, 'Step order saved')
  }
  const phaseIds = phases.map(p => p.id)
  const stepIds = (phaseId: string) => byPosition(phases.find(p => p.id === phaseId)?.steps || []).map(s => s.id)

  return {
    ...{ phases, setPhases, reloadPhases, counts, loadCounts },
    movePhase: (id: string, by: number) => {
      const ids = shifted(phaseIds, id, by)
      if (ids) orderPhases(ids)
    },
    movePhaseBefore: (id: string, before: string) => {
      if (id !== before) orderPhases(putBefore(phaseIds, id, before))
    },
    /** Puts a step into a phase before another step, or last */
    placeStep: (id: string, phaseId: string, before: string | null) =>
      orderSteps(phaseId, putBefore(stepIds(phaseId), id, before)),
    moveStep: (phaseId: string, id: string, by: number) => {
      const ids = shifted(stepIds(phaseId), id, by)
      if (ids) orderSteps(phaseId, ids)
    },
  }
}
export type TplPhases = ReturnType<typeof useTplPhases>
