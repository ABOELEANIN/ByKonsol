import type { TplEditor } from '../hooks/useTemplateEditor'
import type { Phase, Step } from './TemplateEditorParts'
import StepBadges from './StepBadges'
import { Sign } from '@/shared/ui/PageIcon'

export default function StepLine({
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
  const { accent, counts, setFormFor, setDragStep, moveStep, endDrag, startEditStep, btnGhost } = m
  return (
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
        <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 11, color: accent }}>{si + 1}</span>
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
          <StepBadges m={m} step={step} />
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
        <button style={btnGhost} title="Move up" disabled={si === 0} onClick={() => moveStep(phase.id, step.id, -1)}>
          ↑
        </button>
        <button
          style={btnGhost}
          title="Move down"
          disabled={si === count - 1}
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
        <button style={btnGhost} title="Edit" aria-label="Edit" onClick={() => startEditStep(step)}>
          <Sign name="edit" />
        </button>
      </div>
    </div>
  )
}
