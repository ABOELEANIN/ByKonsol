'use client'
import type { TplEditor } from './useTemplateEditor'
import { PlusBox } from '@/shared/ui/Collapse'
import { Phase } from './TemplateEditorParts'

export default function PhaseCard({ m, phase, pi }: { m: TplEditor; phase: Phase; pi: number }) {
  const {
    phases,
    accent,
    saving,
    editingPhaseId,
    setEditingPhaseId,
    phaseDraft,
    setPhaseDraft,
    editingStepId,
    setEditingStepId,
    stepDraft,
    setStepDraft,
    addingStepToPhase,
    setAddingStepToPhase,
    newStep,
    setNewStep,
    counts,
    setFormFor,
    dragPhase,
    setDragPhase,
    dragStep,
    setDragStep,
    dropHint,
    setDropHint,
    collapsed,
    toggleCollapse,
    movePhase,
    dropPhaseOn,
    placeStep,
    moveStep,
    endDrag,
    startEditPhase,
    savePhase,
    deletePhase,
    startEditStep,
    saveStep,
    deleteStep,
    addStep,
    inputStyle,
    btnPrimary,
    btnGhost,
    btnDanger,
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
                    si < steps.length - 1 || addingStepToPhase === phase.id ? '1px solid var(--byk-border)' : 'none',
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
                        title="Common milestone: every organization on a shared shipment sees this step's status"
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
                        <button style={btnPrimary} onClick={() => saveStep(phase.id, step.id)} disabled={saving}>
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
                          {(counts[step.id]?.departments || 0) > 0 ? ` (${counts[step.id].departments} ASSIGNED)` : ''}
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
}
