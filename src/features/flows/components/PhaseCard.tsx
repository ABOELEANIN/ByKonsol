'use client'
import type { TplEditor } from './useTemplateEditor'
import type { Phase } from './TemplateEditorParts'
import PhaseEditForm from './PhaseEditForm'
import PhaseHeader from './PhaseHeader'
import PhaseStep from './PhaseStep'
import StepAddForm from './StepAddForm'

export default function PhaseCard({ m, phase, pi }: { m: TplEditor; phase: Phase; pi: number }) {
  const {
    accent,
    editingPhaseId,
    addingStepToPhase,
    setAddingStepToPhase,
    setNewStep,
    dragPhase,
    dragStep,
    dropHint,
    setDropHint,
    collapsed,
    dropPhaseOn,
    placeStep,
    endDrag,
    btnGhost,
  } = m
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
          <PhaseEditForm m={m} phase={phase} />
        ) : (
          <PhaseHeader m={m} phase={phase} pi={pi} isCollapsed={isCollapsed} />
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
          {steps.map((step, si) => (
            <PhaseStep key={step.id} m={m} phase={phase} step={step} si={si} count={steps.length} />
          ))}

          {/* Add step form */}
          {addingStepToPhase === phase.id ? (
            <StepAddForm m={m} phaseId={phase.id} />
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
}
