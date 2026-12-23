'use client'
import type { TplEditor } from '../hooks/useTemplateEditor'
import FlowBuilder from './FlowBuilder'
import PhaseCard from './PhaseCard'

export default function TplBody({ m }: { m: TplEditor }) {
  const {
    template,
    phases,
    accent,
    saving,
    tab,
    reloadPhases,
    addingPhase,
    setAddingPhase,
    newPhase,
    setNewPhase,
    collapseAll,
    expandAll,
    allCollapsed,
    endDrag,
    addPhase,
    inputStyle,
    btnPrimary,
    btnGhost,
  } = m
  return (
    <>
      {tab === 'FLOW' ? (
        <FlowBuilder templateId={template.id} accent={accent} onChanged={reloadPhases} />
      ) : (
        <>
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 8 }}
          >
            <div
              style={{
                fontFamily: "'Poppins',sans-serif",
                fontSize: 12,
                color: 'var(--byk-dim)',
                letterSpacing: '0.03em',
              }}
            >
              DRAG ⠿ TO REORDER PHASES AND STEPS · DROP A STEP ONTO ANOTHER PHASE (EVEN A COLLAPSED ONE) TO MOVE IT
            </div>
            {phases.length > 0 && (
              <button style={btnGhost} onClick={allCollapsed ? expandAll : collapseAll}>
                {allCollapsed ? '▾ EXPAND ALL' : '▸ COLLAPSE ALL'}
              </button>
            )}
          </div>

          {/* Phases */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onDragEnd={endDrag}>
            {phases.map((phase, pi) => (
              <PhaseCard key={phase.id} m={m} phase={phase} pi={pi} />
            ))}

            {/* Add Phase */}
            {addingPhase ? (
              <div
                style={{
                  background: 'var(--byk-surface)',
                  border: `1px solid ${accent}`,
                  borderRadius: 10,
                  padding: '20px',
                }}
              >
                <div
                  style={{
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 12,
                    color: accent,
                    letterSpacing: '0.03em',
                    marginBottom: 10,
                  }}
                >
                  + NEW PHASE
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    style={inputStyle}
                    value={newPhase.name}
                    onChange={e => setNewPhase(d => ({ ...d, name: e.target.value }))}
                    placeholder="Phase name *"
                  />
                  <input
                    style={inputStyle}
                    value={newPhase.description}
                    onChange={e => setNewPhase(d => ({ ...d, description: e.target.value }))}
                    placeholder="Description (optional)"
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button style={btnPrimary} onClick={addPhase} disabled={saving || !newPhase.name.trim()}>
                      ADD PHASE
                    </button>
                    <button style={btnGhost} onClick={() => setAddingPhase(false)}>
                      CANCEL
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                style={{
                  ...btnGhost,
                  padding: '14px',
                  textAlign: 'center',
                  borderStyle: 'dashed',
                  borderColor: accent,
                  color: accent,
                }}
                onClick={() => {
                  setAddingPhase(true)
                  setNewPhase({ name: '', description: '' })
                }}
              >
                + ADD PHASE
              </button>
            )}
          </div>
        </>
      )}
    </>
  )
}
