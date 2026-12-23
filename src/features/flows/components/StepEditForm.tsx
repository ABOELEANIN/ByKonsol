import type { TplEditor } from '../hooks/useTemplateEditor'
import type { Step } from './TemplateEditorParts'
import { captionStyle, checkStyle } from './stepStyles'
import ChoiceSelect from './ChoiceSelect'
import { LSP_ROLES, PARTIES } from '../lib/stepParties'

export default function StepEditForm({ m, phaseId, step }: { m: TplEditor; phaseId: string; step: Step }) {
  const {
    saving,
    setEditingStepId,
    stepDraft,
    setStepDraft,
    counts,
    saveStep,
    deleteStep,
    inputStyle,
    btnPrimary,
    btnGhost,
    btnDanger,
  } = m
  return (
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
          <div style={captionStyle}>NAME *</div>
          <input
            style={inputStyle}
            aria-label="Step name"
            value={stepDraft.name || ''}
            onChange={e => setStepDraft(d => ({ ...d, name: e.target.value }))}
          />
        </div>
        <div>
          <div style={captionStyle}>SLA (HOURS)</div>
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
        <div style={captionStyle}>DESCRIPTION</div>
        <input
          style={inputStyle}
          value={stepDraft.description || ''}
          onChange={e => setStepDraft(d => ({ ...d, description: e.target.value }))}
        />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div>
          <div style={captionStyle}>SENDER PARTY</div>
          <ChoiceSelect
            style={inputStyle}
            name="Sender party"
            choices={PARTIES}
            value={stepDraft.sender_party}
            onChange={v => setStepDraft(d => ({ ...d, sender_party: v }))}
          />
        </div>
        <div>
          <div style={captionStyle}>LSP ROLE</div>
          <ChoiceSelect
            style={inputStyle}
            name="LSP role"
            choices={LSP_ROLES}
            value={stepDraft.lsp_role}
            onChange={v => setStepDraft(d => ({ ...d, lsp_role: v }))}
          />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        <label style={checkStyle}>
          <input
            type="checkbox"
            checked={stepDraft.is_optional || false}
            onChange={e => setStepDraft(d => ({ ...d, is_optional: e.target.checked }))}
          />
          OPTIONAL
        </label>
        <label style={checkStyle}>
          <input
            type="checkbox"
            checked={stepDraft.is_external || false}
            onChange={e => setStepDraft(d => ({ ...d, is_external: e.target.checked }))}
          />
          EXTERNAL
        </label>
        <label
          title="Common milestone: every organization on a shared shipment sees this step's status"
          style={checkStyle}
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
            onClick={() => saveStep(phaseId, step.id)}
            disabled={saving || !stepDraft.name?.trim()}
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
            disabled={saving}
            onClick={() => deleteStep(phaseId, step.id)}
          >
            DELETE
            {(counts[step.id]?.departments || 0) > 0 ? ` (${counts[step.id].departments} ASSIGNED)` : ''}
          </button>
        </div>
      </div>
    </div>
  )
}
