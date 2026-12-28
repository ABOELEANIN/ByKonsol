import type { TplEditor } from '../hooks/useTemplateEditor'
import type { Step } from './TemplateEditorParts'
import { captionStyle, checkStyle } from './stepStyles'
import ChoiceSelect from './ChoiceSelect'
import { LSP_CATEGORIES } from '@/shared/lib/lspCategories'
import { PARTIES } from '../lib/stepParties'

type Props = { m: TplEditor; phaseId: string; step: Step }
/** What a step can be marked as, with the hint where the word does not say it all */
const MARKS: ['is_optional' | 'is_external' | 'is_milestone', string, string?][] = [
  ['is_optional', 'OPTIONAL'],
  ['is_external', 'EXTERNAL'],
  ['is_milestone', 'MILESTONE', "Common milestone: every organization on a shared shipment sees this step's status"],
]
/** A step that is assigned to a department cannot be deleted yet; the button says so */
function DeleteStep({ m: { counts, saving, deleteStep, btnDanger }, phaseId, step }: Props) {
  const assigned = counts[step.id]?.departments || 0
  return (
    <button
      style={{
        ...btnDanger,
        opacity: assigned > 0 ? 0.4 : 1,
      }}
      title={assigned > 0 ? `Assigned to ${assigned} department(s) — clear assignments first` : 'Delete step'}
      disabled={saving}
      onClick={() => deleteStep(phaseId, step.id)}
    >
      DELETE
      {assigned > 0 ? ` (${assigned} ASSIGNED)` : ''}
    </button>
  )
}

export default function StepEditForm({ m, phaseId, step }: Props) {
  const { saving, setEditingStepId, stepDraft, setStepDraft, saveStep, inputStyle, btnPrimary, btnGhost } = m
  const put = (part: Partial<typeof stepDraft>) => setStepDraft(d => ({ ...d, ...part }))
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
            onChange={e => put({ name: e.target.value })}
          />
        </div>
        <div>
          <div style={captionStyle}>SLA (HOURS)</div>
          <input
            style={inputStyle}
            type="number"
            value={stepDraft.sla_hours ?? ''}
            onChange={e => put({ sla_hours: e.target.value ? parseInt(e.target.value) : null })}
            placeholder="e.g. 24"
          />
        </div>
      </div>
      <div>
        <div style={captionStyle}>DESCRIPTION</div>
        <input
          style={inputStyle}
          value={stepDraft.description || ''}
          onChange={e => put({ description: e.target.value })}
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
            onChange={v => put({ sender_party: v })}
          />
        </div>
        <div>
          <div style={captionStyle}>LSP CATEGORY</div>
          <ChoiceSelect
            style={inputStyle}
            name="LSP category"
            choices={LSP_CATEGORIES}
            value={stepDraft.lsp_role}
            onChange={v => put({ lsp_role: v })}
          />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        {MARKS.map(([key, label, title]) => (
          <label key={key} title={title} style={checkStyle}>
            <input type="checkbox" checked={stepDraft[key] || false} onChange={e => put({ [key]: e.target.checked })} />
            {label}
          </label>
        ))}
        <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 8 }}>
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
          <DeleteStep m={m} phaseId={phaseId} step={step} />
        </div>
      </div>
    </div>
  )
}
