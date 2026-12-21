'use client'
import type { Enums } from '@/infra/supabase/database.types'
import Link from 'next/link'

import { useState, useEffect, useCallback } from 'react'
import FormBuilder from '@/components/portal/FormBuilder'
import { createClient } from '@/infra/supabase/client'
import { useRouter } from 'next/navigation'
import FlowBuilder from './FlowBuilder'
import { PlusBox } from '@/shared/ui/Collapse'
import { MODULE_COLORS } from '@/shared/lib/modules'

type Step = {
  id: string
  name: string
  description: string | null
  position: number
  is_optional: boolean
  is_external: boolean
  is_milestone?: boolean
  sla_hours: number | null
  sender_party: string | null
  lsp_role: string | null
}

type Phase = {
  id: string
  name: string
  description: string | null
  position: number
  steps: Step[]
}

type Template = {
  id: string
  name: string
  description: string | null
  is_default: boolean
  tenant_id: string
  module_id: string
  modules: { code: string; name: string } | null
}

export default function TemplateEditor({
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
    const { data } = await supabase
      .from('phases')
      .select(
        'id, name, description, position, steps(id, name, description, position, is_optional, is_external, is_milestone, sla_hours, sender_party, lsp_role)',
      )
      .eq('template_id', initialTemplate.id)
      .order('position')
    setPhases(
      ((data || []) as any[]).map(p => ({
        ...p,
        steps: [...(p.steps || [])].sort((a: any, b: any) => (a.position || 0) - (b.position || 0)),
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
    const { data } = await supabase.rpc('fn_template_step_assignments', { p_template: initialTemplate.id })
    const c: Record<string, { departments: number; open: number; fields: number }> = {}
    ;((data || []) as any[]).forEach(r => {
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
    const { error } = await supabase.rpc('fn_reorder_phases', { p_template: template.id, p_ids: ids })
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
    const { error } = await supabase.rpc('fn_reorder_steps', { p_phase: toPhase, p_ids: ids })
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
    const { error } = await supabase
      .from('templates')
      .update({ name: tName, description: tDesc || null })
      .eq('id', template.id)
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
    const { error } = await supabase.rpc('fn_template_delete', { p_id: template.id })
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
    const { error } = await supabase
      .from('phases')
      .update({ name: phaseDraft.name, description: phaseDraft.description || null })
      .eq('id', phaseId)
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
    await supabase.from('steps').delete().eq('phase_id', phaseId)
    const { error } = await supabase.from('phases').delete().eq('id', phaseId)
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
    const { data, error } = await supabase
      .from('phases')
      .insert({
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
    const { error } = await supabase
      .from('steps')
      .update({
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
      .eq('id', stepId)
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
    const { error } = await supabase.from('steps').delete().eq('id', stepId)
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
    const { data, error } = await supabase
      .from('steps')
      .insert({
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

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {/* Flash message */}
      {msg && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 999,
            background: msg.ok ? '#16a34a' : '#dc2626',
            color: '#fff',
            borderRadius: 6,
            padding: '10px 18px',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 13,
            letterSpacing: '0.03em',
          }}
        >
          {msg.text}
        </div>
      )}

      {/* Breadcrumb */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 20,
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
        }}
      >
        <Link href="/templates" style={{ color: 'var(--byk-dim)', textDecoration: 'none' }}>
          PROCESSES
        </Link>
        <span>/</span>
        <span style={{ color: accent }}>{template.name}</span>
      </div>

      {/* Template Header */}
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          padding: '20px 24px',
          marginBottom: 20,
        }}
      >
        {editingTemplate ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input
              style={inputStyle}
              value={tName}
              onChange={e => setTName(e.target.value)}
              placeholder="Template name"
            />
            <input
              style={inputStyle}
              value={tDesc}
              onChange={e => setTDesc(e.target.value)}
              placeholder="Description (optional)"
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button style={btnPrimary} onClick={saveTemplate} disabled={saving}>
                SAVE
              </button>
              <button
                style={btnGhost}
                onClick={() => {
                  setEditingTemplate(false)
                  setTName(template.name)
                  setTDesc(template.description || '')
                }}
              >
                CANCEL
              </button>
              {!template.is_default && (
                <button style={{ ...btnDanger, marginLeft: 'auto' }} onClick={deleteTemplate} disabled={saving}>
                  DELETE TEMPLATE
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <span
                  style={{
                    background: accent,
                    color: 'var(--byk-bg)',
                    borderRadius: 4,
                    padding: '2px 8px',
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 900,
                    fontSize: 12,
                  }}
                >
                  {moduleCode}
                </span>
                {template.is_default && (
                  <span
                    style={{
                      background: 'var(--byk-muted)',
                      color: '#6366F1',
                      borderRadius: 3,
                      padding: '2px 7px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      letterSpacing: '0.03em',
                    }}
                  >
                    DEFAULT
                  </span>
                )}
              </div>
              <h1
                style={{
                  margin: '0 0 6px',
                  fontFamily: "'Poppins',sans-serif",
                  fontWeight: 700,
                  fontSize: 20,
                  color: 'var(--byk-text)',
                  letterSpacing: '0.01em',
                }}
              >
                {template.name}
              </h1>
              {template.description && (
                <p
                  style={{
                    margin: '0 0 8px',
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 14,
                    color: 'var(--byk-sub)',
                  }}
                >
                  {template.description}
                </p>
              )}
              <div
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 12,
                  color: 'var(--byk-dim)',
                  letterSpacing: '0.03em',
                }}
              >
                {phases.length} PHASES · {phases.reduce((s, p) => s + p.steps.length, 0)} STEPS
              </div>
            </div>
            <button style={btnGhost} onClick={() => setEditingTemplate(true)}>
              ✏ EDIT
            </button>
          </div>
        )}
      </div>

      {formFor && (
        <FormBuilder
          stepId={formFor.id}
          stepName={formFor.name}
          accent={accent}
          onClose={() => setFormFor(null)}
          onSaved={n => {
            flash(`Form saved · ${n} field${n !== 1 ? 's' : ''}`)
            setFormFor(null)
            loadCounts()
          }}
        />
      )}

      <div role="tablist" style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
        {(
          [
            ['FLOW', 'WORKFLOW'],
            ['STEPS', 'PHASES & STEPS'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            style={{
              ...btnGhost,
              padding: '8px 16px',
              color: tab === k ? 'var(--byk-text)' : 'var(--byk-dim)',
              borderColor: tab === k ? accent : 'var(--byk-border)',
              background: tab === k ? `${accent}14` : 'transparent',
            }}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'FLOW' ? (
        <FlowBuilder templateId={template.id} accent={accent} onChanged={reloadPhases} />
      ) : (
        <>
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 8 }}
          >
            <div
              style={{
                fontFamily: "'Poppins',sans-serif",
                fontSize: 12,
                color: 'var(--byk-dim)',
                letterSpacing: '0.03em',
              }}
            >
              DRAG ⠿ TO REORDER PHASES AND STEPS · DROP A STEP ONTO ANOTHER PHASE (EVEN A COLLAPSED ONE) TO MOVE IT
            </div>
            {phases.length > 0 && (
              <button style={btnGhost} onClick={allCollapsed ? expandAll : collapseAll}>
                {allCollapsed ? '▾ EXPAND ALL' : '▸ COLLAPSE ALL'}
              </button>
            )}
          </div>

          {/* Phases */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onDragEnd={endDrag}>
            {phases.map((phase, pi) => {
              const steps = [...phase.steps].sort((a, b) => (a.position || 0) - (b.position || 0))
              const isEditingPhase = editingPhaseId === phase.id
              const isCollapsed = collapsed.has(phase.id) && !isEditingPhase && addingStepToPhase !== phase.id
              return (
                <div
                  key={phase.id}
                  onDragOver={e => {
                    if (dragPhase && dragPhase !== phase.id) {
                      e.preventDefault()
                      setDropHint('p:' + phase.id)
                    } else if (dragStep && isCollapsed) {
                      e.preventDefault()
                      setDropHint('end:' + phase.id)
                    }
                  }}
                  onDrop={e => {
                    if (dragPhase) {
                      e.preventDefault()
                      dropPhaseOn(phase.id)
                      endDrag()
                    } else if (dragStep && isCollapsed) {
                      e.preventDefault()
                      placeStep(dragStep.id, phase.id, null)
                      endDrag()
                    }
                  }}
                  style={{
                    background: 'var(--byk-surface)',
                    border: '1px solid var(--byk-border)',
                    borderRadius: 10,
                    overflow: 'hidden',
                    opacity: dragPhase === phase.id ? 0.45 : 1,
                    boxShadow:
                      dropHint === 'p:' + phase.id
                        ? `0 -3px 0 0 ${accent}`
                        : isCollapsed && dropHint === 'end:' + phase.id
                          ? `inset 0 0 0 1px ${accent}`
                          : 'none',
                  }}
                >
                  {/* Phase header */}
                  <div
                    style={{
                      padding: '12px 20px',
                      background: 'var(--byk-bg)',
                      borderBottom: isCollapsed ? 'none' : '1px solid var(--byk-border)',
                    }}
                  >
                    {isEditingPhase ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <input
                          style={inputStyle}
                          value={phaseDraft.name}
                          onChange={e => setPhaseDraft(d => ({ ...d, name: e.target.value }))}
                          placeholder="Phase name"
                        />
                        <input
                          style={inputStyle}
                          value={phaseDraft.description}
                          onChange={e => setPhaseDraft(d => ({ ...d, description: e.target.value }))}
                          placeholder="Description (optional)"
                        />
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button style={btnPrimary} onClick={() => savePhase(phase.id)} disabled={saving}>
                            SAVE
                          </button>
                          <button style={btnGhost} onClick={() => setEditingPhaseId(null)}>
                            CANCEL
                          </button>
                          <button style={btnDanger} onClick={() => deletePhase(phase.id)}>
                            DELETE PHASE
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span
                            draggable
                            title="Drag to reorder phases"
                            onDragStart={e => {
                              e.dataTransfer.effectAllowed = 'move'
                              e.dataTransfer.setData('text/plain', phase.id)
                              setDragPhase(phase.id)
                            }}
                            onDragEnd={endDrag}
                            style={{ cursor: 'grab', color: 'var(--byk-dim2)', fontSize: 15, userSelect: 'none' }}
                          >
                            ⠿
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleCollapse(phase.id)}
                            title={isCollapsed ? 'Expand phase' : 'Collapse phase'}
                            aria-expanded={!isCollapsed}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              cursor: 'pointer',
                              padding: 0,
                              lineHeight: 0,
                              display: 'inline-flex',
                            }}
                          >
                            <PlusBox open={!isCollapsed} color={accent} />
                          </button>
                          <span
                            onClick={() => toggleCollapse(phase.id)}
                            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10 }}
                          >
                            <span
                              style={{
                                fontFamily: "'Poppins',sans-serif",
                                fontSize: 12,
                                color: 'var(--byk-dim)',
                                letterSpacing: '0.03em',
                              }}
                            >
                              PHASE {pi + 1}
                            </span>
                            <span
                              style={{
                                fontFamily: "'Poppins',sans-serif",
                                fontWeight: 700,
                                fontSize: 13,
                                color: 'var(--byk-text)',
                                letterSpacing: '0.03em',
                              }}
                            >
                              {phase.name}
                            </span>
                          </span>
                          {phase.description && (
                            <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-sub)' }}>
                              {phase.description}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }}>
                            {steps.length} STEPS
                          </span>
                          <button
                            style={btnGhost}
                            title="Move phase up"
                            disabled={pi === 0}
                            onClick={() => movePhase(phase.id, -1)}
                          >
                            ↑
                          </button>
                          <button
                            style={btnGhost}
                            title="Move phase down"
                            disabled={pi === phases.length - 1}
                            onClick={() => movePhase(phase.id, 1)}
                          >
                            ↓
                          </button>
                          <button style={btnGhost} onClick={() => startEditPhase(phase)}>
                            ✏ EDIT
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Steps */}
                  {!isCollapsed && (
                    <div
                      style={{ padding: '12px 20px', minHeight: dragStep ? 40 : undefined }}
                      onDragOver={e => {
                        if (dragStep) {
                          e.preventDefault()
                          if (dropHint?.startsWith('s:') !== true) setDropHint('end:' + phase.id)
                        }
                      }}
                      onDrop={e => {
                        if (dragStep && dropHint === 'end:' + phase.id) {
                          e.preventDefault()
                          placeStep(dragStep.id, phase.id, null)
                          endDrag()
                        }
                      }}
                    >
                      {steps.map((step, si) => {
                        const isEditingStep = editingStepId === step.id
                        return (
                          <div
                            key={step.id}
                            onDragOver={e => {
                              if (dragStep && dragStep.id !== step.id) {
                                e.preventDefault()
                                e.stopPropagation()
                                setDropHint('s:' + step.id)
                              }
                            }}
                            onDrop={e => {
                              if (dragStep) {
                                e.preventDefault()
                                e.stopPropagation()
                                if (dragStep.id !== step.id) placeStep(dragStep.id, phase.id, step.id)
                                endDrag()
                              }
                            }}
                            style={{
                              padding: '10px 0',
                              borderBottom:
                                si < steps.length - 1 || addingStepToPhase === phase.id
                                  ? '1px solid var(--byk-border)'
                                  : 'none',
                              opacity: dragStep?.id === step.id ? 0.4 : 1,
                              boxShadow: dropHint === 's:' + step.id ? `0 -2px 0 0 ${accent}` : 'none',
                            }}
                          >
                            {isEditingStep ? (
                              <div
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 8,
                                  background: 'var(--byk-bg)',
                                  borderRadius: 8,
                                  padding: 12,
                                }}
                              >
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                  <div>
                                    <div
                                      style={{
                                        fontFamily: "'Poppins',sans-serif",
                                        fontSize: 11,
                                        color: 'var(--byk-dim)',
                                        letterSpacing: '0.03em',
                                        marginBottom: 4,
                                      }}
                                    >
                                      NAME *
                                    </div>
                                    <input
                                      style={inputStyle}
                                      value={stepDraft.name || ''}
                                      onChange={e => setStepDraft(d => ({ ...d, name: e.target.value }))}
                                    />
                                  </div>
                                  <div>
                                    <div
                                      style={{
                                        fontFamily: "'Poppins',sans-serif",
                                        fontSize: 11,
                                        color: 'var(--byk-dim)',
                                        letterSpacing: '0.03em',
                                        marginBottom: 4,
                                      }}
                                    >
                                      SLA (HOURS)
                                    </div>
                                    <input
                                      style={inputStyle}
                                      type="number"
                                      value={stepDraft.sla_hours ?? ''}
                                      onChange={e =>
                                        setStepDraft(d => ({
                                          ...d,
                                          sla_hours: e.target.value ? parseInt(e.target.value) : null,
                                        }))
                                      }
                                      placeholder="e.g. 24"
                                    />
                                  </div>
                                </div>
                                <div>
                                  <div
                                    style={{
                                      fontFamily: "'Poppins',sans-serif",
                                      fontSize: 11,
                                      color: 'var(--byk-dim)',
                                      letterSpacing: '0.03em',
                                      marginBottom: 4,
                                    }}
                                  >
                                    DESCRIPTION
                                  </div>
                                  <input
                                    style={inputStyle}
                                    value={stepDraft.description || ''}
                                    onChange={e => setStepDraft(d => ({ ...d, description: e.target.value }))}
                                  />
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                  <div>
                                    <div
                                      style={{
                                        fontFamily: "'Poppins',sans-serif",
                                        fontSize: 11,
                                        color: 'var(--byk-dim)',
                                        letterSpacing: '0.03em',
                                        marginBottom: 4,
                                      }}
                                    >
                                      SENDER PARTY
                                    </div>
                                    <input
                                      style={inputStyle}
                                      value={stepDraft.sender_party || ''}
                                      onChange={e => setStepDraft(d => ({ ...d, sender_party: e.target.value }))}
                                      placeholder="e.g. SALES, LSP, CUSTOMS"
                                    />
                                  </div>
                                  <div>
                                    <div
                                      style={{
                                        fontFamily: "'Poppins',sans-serif",
                                        fontSize: 11,
                                        color: 'var(--byk-dim)',
                                        letterSpacing: '0.03em',
                                        marginBottom: 4,
                                      }}
                                    >
                                      LSP ROLE
                                    </div>
                                    <input
                                      style={inputStyle}
                                      value={stepDraft.lsp_role || ''}
                                      onChange={e => setStepDraft(d => ({ ...d, lsp_role: e.target.value }))}
                                      placeholder="e.g. FREIGHT_FORWARDER"
                                    />
                                  </div>
                                </div>
                                <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                                  <label
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      fontFamily: "'Poppins',sans-serif",
                                      fontSize: 12,
                                      color: 'var(--byk-sub)',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={stepDraft.is_optional || false}
                                      onChange={e => setStepDraft(d => ({ ...d, is_optional: e.target.checked }))}
                                    />
                                    OPTIONAL
                                  </label>
                                  <label
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      fontFamily: "'Poppins',sans-serif",
                                      fontSize: 12,
                                      color: 'var(--byk-sub)',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={stepDraft.is_external || false}
                                      onChange={e => setStepDraft(d => ({ ...d, is_external: e.target.checked }))}
                                    />
                                    EXTERNAL
                                  </label>
                                  <label
                                    title="Common milestone: every company on a shared shipment sees this step's status"
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      fontFamily: "'Poppins',sans-serif",
                                      fontSize: 12,
                                      color: 'var(--byk-sub)',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={stepDraft.is_milestone || false}
                                      onChange={e => setStepDraft(d => ({ ...d, is_milestone: e.target.checked }))}
                                    />
                                    MILESTONE
                                  </label>
                                  <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                                    <button
                                      style={btnPrimary}
                                      onClick={() => saveStep(phase.id, step.id)}
                                      disabled={saving}
                                    >
                                      SAVE
                                    </button>
                                    <button style={btnGhost} onClick={() => setEditingStepId(null)}>
                                      CANCEL
                                    </button>
                                    <button
                                      style={{
                                        ...btnDanger,
                                        opacity: (counts[step.id]?.departments || 0) > 0 ? 0.4 : 1,
                                      }}
                                      title={
                                        (counts[step.id]?.departments || 0) > 0
                                          ? `Assigned to ${counts[step.id].departments} department(s) — clear assignments first`
                                          : 'Delete step'
                                      }
                                      onClick={() => deleteStep(phase.id, step.id)}
                                    >
                                      DELETE
                                      {(counts[step.id]?.departments || 0) > 0
                                        ? ` (${counts[step.id].departments} ASSIGNED)`
                                        : ''}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                                <span
                                  draggable
                                  title="Drag to reorder — you can also drop it into another phase"
                                  onDragStart={e => {
                                    e.dataTransfer.effectAllowed = 'move'
                                    e.dataTransfer.setData('text/plain', step.id)
                                    setDragStep({ id: step.id, from: phase.id })
                                  }}
                                  onDragEnd={endDrag}
                                  style={{
                                    cursor: 'grab',
                                    color: 'var(--byk-dim2)',
                                    fontSize: 14,
                                    userSelect: 'none',
                                    marginTop: 1,
                                  }}
                                >
                                  ⠿
                                </span>
                                <div
                                  style={{
                                    width: 20,
                                    height: 20,
                                    borderRadius: '50%',
                                    border: `1px solid ${accent}`,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                    marginTop: 1,
                                  }}
                                >
                                  <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 11, color: accent }}>
                                    {si + 1}
                                  </span>
                                </div>
                                <div style={{ flex: 1 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <span
                                      style={{
                                        fontFamily: "'Poppins',sans-serif",
                                        fontWeight: 600,
                                        fontSize: 14,
                                        color: 'var(--byk-text)',
                                      }}
                                    >
                                      {step.name}
                                    </span>
                                    {step.is_optional && (
                                      <span
                                        style={{
                                          background: 'var(--byk-muted)',
                                          color: 'var(--byk-dim)',
                                          borderRadius: 3,
                                          padding: '1px 5px',
                                          fontFamily: "'Poppins',sans-serif",
                                          fontSize: 11,
                                        }}
                                      >
                                        OPTIONAL
                                      </span>
                                    )}
                                    {step.is_external && (
                                      <span
                                        style={{
                                          background: 'rgba(99,102,241,0.15)',
                                          color: '#6366F1',
                                          borderRadius: 3,
                                          padding: '1px 5px',
                                          fontFamily: "'Poppins',sans-serif",
                                          fontSize: 11,
                                        }}
                                      >
                                        EXTERNAL
                                      </span>
                                    )}
                                    {step.is_milestone && (
                                      <span
                                        title="Common milestone on shared shipments"
                                        style={{
                                          background: 'rgba(168,85,247,0.15)',
                                          color: '#A855F7',
                                          borderRadius: 3,
                                          padding: '1px 5px',
                                          fontFamily: "'Poppins',sans-serif",
                                          fontSize: 11,
                                        }}
                                      >
                                        ◆ MILESTONE
                                      </span>
                                    )}
                                    {step.sla_hours && (
                                      <span
                                        style={{
                                          background: 'var(--byk-border)',
                                          color: '#FBBF24',
                                          borderRadius: 3,
                                          padding: '1px 6px',
                                          fontFamily: "'Poppins',sans-serif",
                                          fontSize: 11,
                                        }}
                                      >
                                        SLA {step.sla_hours}H
                                      </span>
                                    )}
                                    {step.sender_party && (
                                      <span
                                        style={{
                                          background: 'var(--byk-border)',
                                          color: '#38BDF8',
                                          borderRadius: 3,
                                          padding: '1px 6px',
                                          fontFamily: "'Poppins',sans-serif",
                                          fontSize: 11,
                                        }}
                                      >
                                        {step.sender_party}
                                      </span>
                                    )}
                                    {(counts[step.id]?.departments || 0) > 0 && (
                                      <span
                                        title="Departments this step is assigned to"
                                        style={{
                                          background: 'rgba(34,197,94,0.12)',
                                          color: '#22C55E',
                                          borderRadius: 3,
                                          padding: '1px 6px',
                                          fontFamily: "'Poppins',sans-serif",
                                          fontSize: 11,
                                        }}
                                      >
                                        → {counts[step.id].departments} DEPT
                                      </span>
                                    )}
                                    {(counts[step.id]?.fields || 0) > 0 && (
                                      <span
                                        style={{
                                          background: 'rgba(168,85,247,0.12)',
                                          color: '#A855F7',
                                          borderRadius: 3,
                                          padding: '1px 6px',
                                          fontFamily: "'Poppins',sans-serif",
                                          fontSize: 11,
                                        }}
                                      >
                                        FORM · {counts[step.id].fields}
                                      </span>
                                    )}
                                  </div>
                                  {step.description && (
                                    <div
                                      style={{
                                        fontFamily: "'Poppins',sans-serif",
                                        fontSize: 13,
                                        color: 'var(--byk-sub)',
                                        marginTop: 2,
                                      }}
                                    >
                                      {step.description}
                                    </div>
                                  )}
                                </div>
                                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                                  <button
                                    style={btnGhost}
                                    title="Move up"
                                    disabled={si === 0}
                                    onClick={() => moveStep(phase.id, step.id, -1)}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    style={btnGhost}
                                    title="Move down"
                                    disabled={si === steps.length - 1}
                                    onClick={() => moveStep(phase.id, step.id, 1)}
                                  >
                                    ↓
                                  </button>
                                  <button
                                    style={{ ...btnGhost, color: '#A855F7', borderColor: 'rgba(168,85,247,0.4)' }}
                                    onClick={() => setFormFor(step)}
                                  >
                                    {(counts[step.id]?.fields || 0) > 0 ? 'EDIT FORM' : '+ FORM'}
                                  </button>
                                  <button style={btnGhost} onClick={() => startEditStep(step)}>
                                    ✏
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}

                      {/* Add step form */}
                      {addingStepToPhase === phase.id ? (
                        <div
                          style={{
                            marginTop: 10,
                            background: 'var(--byk-bg)',
                            borderRadius: 8,
                            padding: 12,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              fontFamily: "'Poppins',sans-serif",
                              fontSize: 12,
                              color: accent,
                              letterSpacing: '0.03em',
                            }}
                          >
                            + NEW STEP
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <div>
                              <div
                                style={{
                                  fontFamily: "'Poppins',sans-serif",
                                  fontSize: 11,
                                  color: 'var(--byk-dim)',
                                  marginBottom: 4,
                                }}
                              >
                                NAME *
                              </div>
                              <input
                                style={inputStyle}
                                value={newStep.name}
                                onChange={e => setNewStep(d => ({ ...d, name: e.target.value }))}
                                placeholder="Step name"
                              />
                            </div>
                            <div>
                              <div
                                style={{
                                  fontFamily: "'Poppins',sans-serif",
                                  fontSize: 11,
                                  color: 'var(--byk-dim)',
                                  marginBottom: 4,
                                }}
                              >
                                SLA (HOURS)
                              </div>
                              <input
                                style={inputStyle}
                                type="number"
                                value={newStep.sla_hours}
                                onChange={e => setNewStep(d => ({ ...d, sla_hours: e.target.value }))}
                                placeholder="e.g. 24"
                              />
                            </div>
                          </div>
                          <input
                            style={inputStyle}
                            value={newStep.description}
                            onChange={e => setNewStep(d => ({ ...d, description: e.target.value }))}
                            placeholder="Description (optional)"
                          />
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <input
                              style={inputStyle}
                              value={newStep.sender_party}
                              onChange={e => setNewStep(d => ({ ...d, sender_party: e.target.value }))}
                              placeholder="Sender party (e.g. SALES)"
                            />
                            <input
                              style={inputStyle}
                              value={newStep.lsp_role}
                              onChange={e => setNewStep(d => ({ ...d, lsp_role: e.target.value }))}
                              placeholder="LSP role (optional)"
                            />
                          </div>
                          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                            <label
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontFamily: "'Poppins',sans-serif",
                                fontSize: 12,
                                color: 'var(--byk-sub)',
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={newStep.is_optional}
                                onChange={e => setNewStep(d => ({ ...d, is_optional: e.target.checked }))}
                              />
                              OPTIONAL
                            </label>
                            <label
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontFamily: "'Poppins',sans-serif",
                                fontSize: 12,
                                color: 'var(--byk-sub)',
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={newStep.is_external}
                                onChange={e => setNewStep(d => ({ ...d, is_external: e.target.checked }))}
                              />
                              EXTERNAL
                            </label>
                            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                              <button
                                style={btnPrimary}
                                onClick={() => addStep(phase.id)}
                                disabled={saving || !newStep.name.trim()}
                              >
                                ADD STEP
                              </button>
                              <button style={btnGhost} onClick={() => setAddingStepToPhase(null)}>
                                CANCEL
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <button
                          style={{
                            ...btnGhost,
                            marginTop: steps.length > 0 ? 10 : 0,
                            width: '100%',
                            textAlign: 'center',
                          }}
                          onClick={() => {
                            setAddingStepToPhase(phase.id)
                            setNewStep({
                              name: '',
                              description: '',
                              sla_hours: '',
                              is_optional: false,
                              is_external: false,
                              sender_party: '',
                              lsp_role: '',
                            })
                          }}
                        >
                          + ADD STEP
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}

            {/* Add Phase */}
            {addingPhase ? (
              <div
                style={{
                  background: 'var(--byk-surface)',
                  border: `1px solid ${accent}`,
                  borderRadius: 10,
                  padding: '20px',
                }}
              >
                <div
                  style={{
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 12,
                    color: accent,
                    letterSpacing: '0.03em',
                    marginBottom: 10,
                  }}
                >
                  + NEW PHASE
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    style={inputStyle}
                    value={newPhase.name}
                    onChange={e => setNewPhase(d => ({ ...d, name: e.target.value }))}
                    placeholder="Phase name *"
                  />
                  <input
                    style={inputStyle}
                    value={newPhase.description}
                    onChange={e => setNewPhase(d => ({ ...d, description: e.target.value }))}
                    placeholder="Description (optional)"
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button style={btnPrimary} onClick={addPhase} disabled={saving || !newPhase.name.trim()}>
                      ADD PHASE
                    </button>
                    <button style={btnGhost} onClick={() => setAddingPhase(false)}>
                      CANCEL
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                style={{
                  ...btnGhost,
                  padding: '14px',
                  textAlign: 'center',
                  borderStyle: 'dashed',
                  borderColor: accent,
                  color: accent,
                }}
                onClick={() => {
                  setAddingPhase(true)
                  setNewPhase({ name: '', description: '' })
                }}
              >
                + ADD PHASE
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
