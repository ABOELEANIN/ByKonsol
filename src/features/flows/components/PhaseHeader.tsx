import type { TplEditor } from '../hooks/useTemplateEditor'
import { PlusBox } from '@/shared/ui/Collapse'
import type { Phase } from './TemplateEditorParts'
import { Sign } from '@/shared/ui/PageIcon'

export default function PhaseHeader({
  m,
  phase,
  pi,
  isCollapsed,
}: {
  m: TplEditor
  phase: Phase
  pi: number
  isCollapsed: boolean
}) {
  const { phases, accent, setDragPhase, toggleCollapse, movePhase, endDrag, startEditPhase, btnGhost } = m
  return (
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
          role="presentation"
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
          {phase.steps.length} STEPS
        </span>
        <button style={btnGhost} title="Move phase up" disabled={pi === 0} onClick={() => movePhase(phase.id, -1)}>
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
          <Sign name="edit" /> EDIT
        </button>
      </div>
    </div>
  )
}
