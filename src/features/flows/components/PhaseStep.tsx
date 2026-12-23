import type { TplEditor } from '../hooks/useTemplateEditor'
import type { Phase, Step } from './TemplateEditorParts'
import StepEditForm from './StepEditForm'
import StepLine from './StepLine'

export default function PhaseStep({
  m,
  phase,
  step,
  si,
  count,
}: {
  m: TplEditor
  phase: Phase
  step: Step
  si: number
  count: number
}) {
  const { accent, editingStepId, addingStepToPhase, dragStep, dropHint, setDropHint, placeStep, endDrag } = m
  return (
    <div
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
        borderBottom: si < count - 1 || addingStepToPhase === phase.id ? '1px solid var(--byk-border)' : 'none',
        opacity: dragStep?.id === step.id ? 0.4 : 1,
        boxShadow: dropHint === 's:' + step.id ? `0 -2px 0 0 ${accent}` : 'none',
      }}
    >
      {editingStepId === step.id ? (
        <StepEditForm m={m} phaseId={phase.id} step={step} />
      ) : (
        <StepLine m={m} phase={phase} step={step} si={si} count={count} />
      )}
    </div>
  )
}
