'use client'
import type { TplEditor } from '../hooks/useTemplateEditor'
import type { Phase } from './TemplateEditorParts'
import { byPosition } from '../lib/templateOrder'
import PhaseEditForm from './PhaseEditForm'
import PhaseHeader from './PhaseHeader'
import PhaseStep from './PhaseStep'
import StepAddForm from './StepAddForm'

/** Where a phase or a step that is dragged will land */
function edgeOf({ dropHint, accent }: TplEditor, id: string, isCollapsed: boolean) {
  if (dropHint === 'p:' + id) return `0 -3px 0 0 ${accent}`
  return isCollapsed && dropHint === 'end:' + id ? `inset 0 0 0 1px ${accent}` : 'none'
}

export default function PhaseCard({ m, phase, pi }: { m: TplEditor; phase: Phase; pi: number }) {
  const {
    editingPhaseId,
    addingStepToPhase,
    startAddStep,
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
  const steps = byPosition(phase.steps)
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
        boxShadow: edgeOf(m, phase.id, isCollapsed),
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
                startAddStep(phase.id)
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
