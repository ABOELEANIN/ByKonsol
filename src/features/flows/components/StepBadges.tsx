import type { TplEditor } from '../hooks/useTemplateEditor'
import type { Step } from './TemplateEditorParts'
import { badge } from './stepStyles'
import { partyName } from '../lib/stepParties'

export default function StepBadges({ m, step }: { m: TplEditor; step: Step }) {
  const { counts } = m
  return (
    <>
      {step.is_optional && <span style={badge('var(--byk-muted)', 'var(--byk-dim)', 5)}>OPTIONAL</span>}
      {step.is_external && <span style={badge('rgba(99,102,241,0.15)', '#6366F1', 5)}>EXTERNAL</span>}
      {step.is_milestone && (
        <span title="Common milestone on shared shipments" style={badge('rgba(168,85,247,0.15)', '#A855F7', 5)}>
          ◆ MILESTONE
        </span>
      )}
      {!!step.sla_hours && <span style={badge('var(--byk-border)', '#FBBF24', 6)}>SLA {step.sla_hours}H</span>}
      {step.sender_party && (
        <span style={badge('var(--byk-border)', '#38BDF8', 6)}>{partyName(step.sender_party)}</span>
      )}
      {(counts[step.id]?.departments || 0) > 0 && (
        <span title="Departments this step is assigned to" style={badge('rgba(34,197,94,0.12)', '#22C55E', 6)}>
          → {counts[step.id].departments} DEPT
        </span>
      )}
      {(counts[step.id]?.fields || 0) > 0 && (
        <span style={badge('rgba(168,85,247,0.12)', '#A855F7', 6)}>FORM · {counts[step.id].fields}</span>
      )}
    </>
  )
}
