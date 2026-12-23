'use client'
import type { Enums } from '@/infra/supabase/database.types'
import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/infra/supabase/client'
import { editorPhases } from '../data/reads'
import {
  deletePhase as deletePhaseRow,
  deleteStep as deleteStepRow,
  deleteStepsOfPhase,
  insertPhase,
  insertStep,
  updatePhase,
  updateStep,
  updateTemplate,
} from '../data/tables'
import {
  reorderPhases as savePhaseOrder,
  reorderSteps,
  templateDelete,
  templateStepAssignments,
} from '../data/templates'
import { useRouter } from 'next/navigation'
import { MODULE_COLORS } from '@/shared/lib/modules'
import { rowsOf } from '@/shared/lib/answers'
import { Step, Phase, Template } from './TemplateEditorParts'

export function useTemplateEditor({
  template: initialTemplate,
  phases: initialPhases,
}: {
  template: Template
  phases: Phase[]
}) {
  const supabase = createClient()
  const router = useRouter()
  const accent = MODULE_COLORS[initialTemplate.modules?.code || ''] || '#38BDF8'
  const moduleCode = initialTemplate.modules?.code || 'N/A'

  const [template, setTemplate] = useState(initialTemplate)
  const [phases, setPhases] = useState<Phase[]>(initialPhases)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<'FLOW' | 'STEPS'>('FLOW')
  // The workflow tab can add, rename or move steps; keep this list in step with it
  const reloadPhases = useCallback(async () => {
    const { data } = await editorPhases(supabase, initialTemplate.id)
    setPhases(
      rowsOf<Phase>(data).map(p => ({
        ...p,
        steps: [...(p.steps || [])].sort((a, b) => (a.position || 0) - (b.position || 0)),
      })),
    )
  }, [initialTemplate.id, supabase])
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  // editing state
  const [editingTemplate, setEditingTemplate] = useState(false)
  const [tName, setTName] = useState(template.name)
  const [tDesc, setTDesc] = useState(template.description || '')

  const [editingPhaseId, setEditingPhaseId] = useState<string | null>(null)
  const [phaseDraft, setPhaseDraft] = useState({ name: '', description: '' })

  const [editingStepId, setEditingStepId] = useState<string | null>(null)
  const [stepDraft, setStepDraft] = useState<Partial<Step>>({})

  const [addingStepToPhase, setAddingStepToPhase] = useState<string | null>(null)
  const [newStep, setNewStep] = useState({
    name: '',
    description: '',
    sla_hours: '',
    is_optional: false,
    is_external: false,
    sender_party: '',
    lsp_role: '',
  })

  const [addingPhase, setAddingPhase] = useState(false)
  const [newPhase, setNewPhase] = useState({ name: '', description: '' })

  const flash = (text: string, ok = true) => {
    setMsg({ text, ok })
    setTimeout(() => setMsg(null), 3000)
  }

  // ── Assignment / form counts per step (delete guard + badges) ────────────
  const [counts, setCounts] = useState<Record<string, { departments: number; open: number; fields: number }>>({})
  const loadCounts = useCallback(async () => {
    const { data } = await templateStepAssignments(supabase, { p_template: initialTemplate.id })
    const c: Record<string, { departments: number; open: number; fields: number }> = {}
    ;((data || []) as { step_id: string; departments: number; open_work: number; form_fields: number }[]).forEach(r => {
      c[r.step_id] = { departments: Number(r.departments), open: Number(r.open_work), fields: Number(r.form_fields) }
    })
    setCounts(c)
  }, [initialTemplate.id, supabase])
  useEffect(() => {
    loadCounts()
  }, [loadCounts])

  // ── Form builder ──────────────────────────────────────────────────────────
  const [formFor, setFormFor] = useState<Step | null>(null)

  // ── Drag-to-reorder ───────────────────────────────────────────────────────
  const [dragPhase, setDragPhase] = useState<string | null>(null)
  const [dragStep, setDragStep] = useState<{ id: string; from: string } | null>(null)
  const [dropHint, setDropHint] = useState<string | null>(null) // 'p:<id>' | 's:<id>' | 'end:<phaseId>'

  // Phases start collapsed on every visit
  const collapseKey = 'byk-collapsed-' + initialTemplate.id
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(initialPhases.map(p => p.id)))
  const saveCollapsed = (next: Set<string>) => {
    setCollapsed(next)
    try {
      localStorage.setItem(collapseKey, JSON.stringify(Array.from(next)))
    } catch {}
  }
  const toggleCollapse = (id: string) => {
    const next = new Set(collapsed)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    saveCollapsed(next)
  }
  const collapseAll = () => saveCollapsed(new Set(phases.map(p => p.id)))
  const expandAll = () => saveCollapsed(new Set())
  const allCollapsed = phases.length > 0 && phases.every(p => collapsed.has(p.id))

  const sortSteps = (st: Step[]) => [...st].sort((a, b) => (a.position || 0) - (b.position || 0))

  const reorderPhases = async (ids: string[]) => {
    const before = phases
    const byId = new Map(phases.map(p => [p.id, p]))
    setPhases(ids.map((id, i) => ({ ...byId.get(id)!, position: i + 1 })))
    const { error } = await savePhaseOrder(supabase, { p_template: template.id, p_ids: ids })
    if (error) {
      setPhases(before)
      flash(error.message, false)
    } else flash('Phase order saved')
  }

  const movePhase = (phaseId: string, delta: number) => {
    const ids = phases.map(p => p.id)
    const i = ids.indexOf(phaseId),
      j = i + delta
    if (i < 0 || j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    reorderPhases(ids)
  }

  const dropPhaseOn = (targetId: string) => {
    if (!dragPhase || dragPhase === targetId) return
    const ids = phases.map(p => p.id).filter(id => id !== dragPhase)
    ids.splice(ids.indexOf(targetId), 0, dragPhase)
    reorderPhases(ids)
  }

  // place step `stepId` into `toPhase` before `beforeId` (or at the end)
  const placeStep = async (stepId: string, toPhase: string, beforeId: string | null) => {
    const before = phases
    const moving = phases.flatMap(p => p.steps).find(s => s.id === stepId)
    if (!moving) return
    const target = phases.find(p => p.id === toPhase)!
    const ids = sortSteps(target.steps)
      .map(s => s.id)
      .filter(id => id !== stepId)
    const at = beforeId ? ids.indexOf(beforeId) : -1
    ids.splice(at < 0 ? ids.length : at, 0, stepId)
    setPhases(ps =>
      ps.map(p => {
        if (p.id === toPhase) {
          const pool = new Map([...p.steps, moving].map(s => [s.id, s]))
          return { ...p, steps: ids.map((id, i) => ({ ...pool.get(id)!, position: i + 1 })) }
        }
        if (p.steps.some(s => s.id === stepId)) {
          return {
            ...p,
            steps: sortSteps(p.steps.filter(s => s.id !== stepId)).map((s, i) => ({ ...s, position: i + 1 })),
          }
        }
        return p
      }),
    )
    const { error } = await reorderSteps(supabase, { p_phase: toPhase, p_ids: ids })
    if (error) {
      setPhases(before)
      flash(error.message, false)
    } else flash('Step order saved')
  }

  const moveStep = (phaseId: string, stepId: string, delta: number) => {
    const ids = sortSteps(phases.find(p => p.id === phaseId)!.steps).map(s => s.id)
    const i = ids.indexOf(stepId),
      j = i + delta
    if (j < 0 || j >= ids.length) return
    placeStep(stepId, phaseId, delta < 0 ? ids[j] : (ids[j + 1] ?? null))
  }

  const endDrag = () => {
    setDragPhase(null)
    setDragStep(null)
    setDropHint(null)
  }

  // ── Template header edit ──────────────────────────────────────────────────
  const saveTemplate = async () => {
    setSaving(true)
    const { error } = await updateTemplate(supabase, template.id, { name: tName, description: tDesc || null })
    setSaving(false)
    if (error) {
      flash(error.message, false)
      return
    }
    setTemplate(t => ({ ...t, name: tName, description: tDesc || null }))
    setEditingTemplate(false)
    flash('Template saved')
  }

  const deleteTemplate = async () => {
    if (
      !window.confirm(
        `Delete the template "${template.name}" with all its phases, steps and forms? This cannot be undone.`,
      )
    )
      return
    setSaving(true)
    const { error } = await templateDelete(supabase, { p_id: template.id })
    setSaving(false)
    if (error) {
      flash(error.message, false)
      return
    }
    router.push('/templates')
    router.refresh()
  }

  // ── Phase edit ────────────────────────────────────────────────────────────
  const startEditPhase = (phase: Phase) => {
    setEditingPhaseId(phase.id)
    setPhaseDraft({ name: phase.name, description: phase.description || '' })
  }
  const savePhase = async (phaseId: string) => {
    setSaving(true)
    const { error } = await updatePhase(supabase, phaseId, {
      name: phaseDraft.name,
      description: phaseDraft.description || null,
    })
    setSaving(false)
    if (error) {
      flash(error.message, false)
      return
    }
    setPhases(ps =>
      ps.map(p =>
        p.id === phaseId ? { ...p, name: phaseDraft.name, description: phaseDraft.description || null } : p,
      ),
    )
    setEditingPhaseId(null)
    flash('Phase saved')
  }
  const deletePhase = async (phaseId: string) => {
    const blocked = (phases.find(p => p.id === phaseId)?.steps || []).reduce(
      (n, s) => n + (counts[s.id]?.departments || 0),
      0,
    )
    if (blocked) {
      flash(
        `Blocked: steps in this phase have ${blocked} active assignment(s). Clear them under Step Assignment first.`,
        false,
      )
      return
    }
    if (!confirm('Delete this phase and ALL its steps?')) return
    setSaving(true)
    await deleteStepsOfPhase(supabase, phaseId)
    const { error } = await deletePhaseRow(supabase, phaseId)
    setSaving(false)
    if (error) {
      flash(error.message, false)
      return
    }
    setPhases(ps => ps.filter(p => p.id !== phaseId))
    flash('Phase deleted')
  }
  const addPhase = async () => {
    if (!newPhase.name.trim()) return
    const nextPos = Math.max(0, ...phases.map(p => p.position || 0)) + 1
    setSaving(true)
    const { data, error } = await insertPhase(supabase, {
      template_id: template.id,
      tenant_id: template.tenant_id,
      name: newPhase.name,
      description: newPhase.description || null,
      position: nextPos,
      is_active: true,
    })
      .select('id, name, description, position')
      .single()
    setSaving(false)
    if (error || !data) {
      flash(error?.message || 'Error', false)
      return
    }
    setPhases(ps => [...ps, { ...data, steps: [] }])
    setNewPhase({ name: '', description: '' })
    setAddingPhase(false)
    flash('Phase added')
  }

  // ── Step edit ─────────────────────────────────────────────────────────────
  const startEditStep = (step: Step) => {
    setEditingStepId(step.id)
    setStepDraft({ ...step })
  }
  const saveStep = async (phaseId: string, stepId: string) => {
    setSaving(true)
    const { error } = await updateStep(supabase, stepId, {
      name: stepDraft.name,
      description: stepDraft.description || null,
      position: stepDraft.position,
      is_optional: stepDraft.is_optional,
      is_external: stepDraft.is_external,
      is_milestone: !!stepDraft.is_milestone,
      sla_hours: stepDraft.sla_hours || null,
      sender_party: (stepDraft.sender_party || null) as Enums<'party_code'> | null,
      lsp_role: (stepDraft.lsp_role || null) as Enums<'lsp_role'> | null,
    })
    setSaving(false)
    if (error) {
      flash(error.message, false)
      return
    }
    setPhases(ps =>
      ps.map(p =>
        p.id === phaseId
          ? { ...p, steps: p.steps.map(s => (s.id === stepId ? { ...s, ...(stepDraft as Step) } : s)) }
          : p,
      ),
    )
    setEditingStepId(null)
    flash('Step saved')
  }
  const deleteStep = async (phaseId: string, stepId: string) => {
    const c = counts[stepId]
    if (c?.departments) {
      flash(
        `Blocked: this step is assigned to ${c.departments} department(s). Clear them under Step Assignment first.`,
        false,
      )
      return
    }
    if (!confirm('Delete this step?')) return
    setSaving(true)
    const { error } = await deleteStepRow(supabase, stepId)
    setSaving(false)
    if (error) {
      flash(error.message, false)
      return
    }
    setPhases(ps => ps.map(p => (p.id === phaseId ? { ...p, steps: p.steps.filter(s => s.id !== stepId) } : p)))
    flash('Step deleted')
  }
  const addStep = async (phaseId: string) => {
    if (!newStep.name.trim()) return
    const phase = phases.find(p => p.id === phaseId)
    const nextPos = Math.max(0, ...(phase?.steps || []).map(s => s.position || 0)) + 1
    setSaving(true)
    const { data, error } = await insertStep(supabase, {
      phase_id: phaseId,
      tenant_id: template.tenant_id,
      name: newStep.name,
      description: newStep.description || null,
      position: nextPos,
      is_optional: newStep.is_optional,
      is_external: newStep.is_external,
      sla_hours: newStep.sla_hours ? parseInt(newStep.sla_hours) : null,
      sender_party: (newStep.sender_party || null) as Enums<'party_code'> | null,
      lsp_role: (newStep.lsp_role || null) as Enums<'lsp_role'> | null,
      is_active: true,
      dependency_mode: 'ALL',
    })
      .select('id, name, description, position, is_optional, is_external, sla_hours, sender_party, lsp_role')
      .single()
    setSaving(false)
    if (error || !data) {
      flash(error?.message || 'Error', false)
      return
    }
    setPhases(ps => ps.map(p => (p.id === phaseId ? { ...p, steps: [...p.steps, data] } : p)))
    setNewStep({
      name: '',
      description: '',
      sla_hours: '',
      is_optional: false,
      is_external: false,
      sender_party: '',
      lsp_role: '',
    })
    setAddingStepToPhase(null)
    flash('Step added')
  }

  // ── Styles ────────────────────────────────────────────────────────────────
  const inputStyle: React.CSSProperties = {
    background: 'var(--byk-bg)',
    border: '1px solid var(--byk-border)',
    borderRadius: 6,
    color: 'var(--byk-text)',
    fontFamily: "'Poppins',sans-serif",
    fontSize: 14,
    padding: '7px 10px',
    outline: 'none',
    width: '100%',
    boxSizing: 'border-box',
  }
  const btnPrimary: React.CSSProperties = {
    background: accent,
    color: 'var(--byk-bg)',
    border: 'none',
    borderRadius: 5,
    padding: '6px 14px',
    fontFamily: "'Poppins',sans-serif",
    fontWeight: 700,
    fontSize: 12,
    letterSpacing: '0.03em',
    cursor: 'pointer',
  }
  const btnGhost: React.CSSProperties = {
    background: 'transparent',
    color: 'var(--byk-sub)',
    border: '1px solid var(--byk-muted)',
    borderRadius: 5,
    padding: '5px 12px',
    fontFamily: "'Poppins',sans-serif",
    fontSize: 12,
    letterSpacing: '0.03em',
    cursor: 'pointer',
  }
  const btnDanger: React.CSSProperties = {
    background: 'transparent',
    color: '#EF4444',
    border: '1px solid #EF4444',
    borderRadius: 5,
    padding: '5px 10px',
    fontFamily: "'Poppins',sans-serif",
    fontSize: 12,
    cursor: 'pointer',
  }

  return {
    template,
    phases,
    accent,
    moduleCode,
    saving,
    tab,
    setTab,
    reloadPhases,
    msg,
    editingTemplate,
    setEditingTemplate,
    tName,
    setTName,
    tDesc,
    setTDesc,
    editingPhaseId,
    setEditingPhaseId,
    phaseDraft,
    setPhaseDraft,
    editingStepId,
    setEditingStepId,
    stepDraft,
    setStepDraft,
    addingStepToPhase,
    setAddingStepToPhase,
    newStep,
    setNewStep,
    addingPhase,
    setAddingPhase,
    newPhase,
    setNewPhase,
    flash,
    counts,
    loadCounts,
    formFor,
    setFormFor,
    dragPhase,
    setDragPhase,
    dragStep,
    setDragStep,
    dropHint,
    setDropHint,
    collapsed,
    toggleCollapse,
    collapseAll,
    expandAll,
    allCollapsed,
    movePhase,
    dropPhaseOn,
    placeStep,
    moveStep,
    endDrag,
    saveTemplate,
    deleteTemplate,
    startEditPhase,
    savePhase,
    deletePhase,
    addPhase,
    startEditStep,
    saveStep,
    deleteStep,
    addStep,
    inputStyle,
    btnPrimary,
    btnGhost,
    btnDanger,
  }
}
export type TplEditor = ReturnType<typeof useTemplateEditor>
