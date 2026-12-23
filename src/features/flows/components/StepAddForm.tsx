import type { TplEditor } from '../hooks/useTemplateEditor'
import { captionStyle, checkStyle } from './stepStyles'

export default function StepAddForm({ m, phaseId }: { m: TplEditor; phaseId: string }) {
  const { accent, saving, setAddingStepToPhase, newStep, setNewStep, addStep, inputStyle, btnPrimary, btnGhost } = m
  return (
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
          <div style={{ ...captionStyle, letterSpacing: undefined }}>NAME *</div>
          <input
            style={inputStyle}
            value={newStep.name}
            onChange={e => setNewStep(d => ({ ...d, name: e.target.value }))}
            placeholder="Step name"
          />
        </div>
        <div>
          <div style={{ ...captionStyle, letterSpacing: undefined }}>SLA (HOURS)</div>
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
        <label style={checkStyle}>
          <input
            type="checkbox"
            checked={newStep.is_optional}
            onChange={e => setNewStep(d => ({ ...d, is_optional: e.target.checked }))}
          />
          OPTIONAL
        </label>
        <label style={checkStyle}>
          <input
            type="checkbox"
            checked={newStep.is_external}
            onChange={e => setNewStep(d => ({ ...d, is_external: e.target.checked }))}
          />
          EXTERNAL
        </label>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button style={btnPrimary} onClick={() => addStep(phaseId)} disabled={saving || !newStep.name.trim()}>
            ADD STEP
          </button>
          <button style={btnGhost} onClick={() => setAddingStepToPhase(null)}>
            CANCEL
          </button>
        </div>
      </div>
    </div>
  )
}
