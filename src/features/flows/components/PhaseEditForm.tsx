import type { TplEditor } from './useTemplateEditor'
import type { Phase } from './TemplateEditorParts'

export default function PhaseEditForm({ m, phase }: { m: TplEditor; phase: Phase }) {
  const {
    saving,
    setEditingPhaseId,
    phaseDraft,
    setPhaseDraft,
    savePhase,
    deletePhase,
    inputStyle,
    btnPrimary,
    btnGhost,
    btnDanger,
  } = m
  return (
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
  )
}
