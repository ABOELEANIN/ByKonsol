import type { NodeEditor } from './useNodeEditor'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { VarInput } from './flowShared'
import StepDocs from './StepDocs'

const NAME: Record<string, string> = {
  DECISION: 'QUESTION (ANSWERED YES OR NO)',
  APPROVAL: 'WHAT IS BEING APPROVED',
}
type Part = { m: NodeEditor }

function ToolField({ m: { s, setS, toolOpts } }: Part) {
  // a tool that was taken off the list stays readable
  const gone = s.tool && !toolOpts.some(o => o.value === s.tool)
  return (
    <Field label="TOOL USED IN THIS STEP">
      <Select
        value={s.tool}
        placeholder="No tool"
        onChange={v => setS({ ...s, tool: v })}
        options={[...toolOpts, ...(gone ? [{ value: s.tool, label: `${s.tool} (not in the tools list)` }] : [])]}
      />
    </Field>
  )
}
function ApprovalFields({ m: { cfg, set, vars } }: Part) {
  return (
    <>
      <Field label="WHO APPROVES">
        <Select
          value={cfg.approver || 'MANAGER'}
          onChange={v => set({ approver: v })}
          options={[
            { value: 'MANAGER', label: 'The manager of the person who started the shipment' },
            { value: 'ASSIGNMENTS', label: 'The departments set in Assignments' },
          ]}
        />
      </Field>
      <Field label="MESSAGE TO THE APPROVER">
        <VarInput
          groups={vars}
          value={cfg.message || ''}
          onChange={v => set({ message: v })}
          placeholder="e.g. Please approve release of {{shipment.reference}}"
        />
      </Field>
    </>
  )
}
function TaskTicks({ m: { s, setS } }: Part) {
  return (
    <div style={{ display: 'flex', gap: 16, fontSize: 13, color: C.sec }}>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input type="checkbox" checked={s.optional} onChange={e => setS({ ...s, optional: e.target.checked })} />
        Optional
      </label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input type="checkbox" checked={s.external} onChange={e => setS({ ...s, external: e.target.checked })} />
        Done by an external party
      </label>
    </div>
  )
}
function StartWhen({ m: { s, setS, incoming } }: Part) {
  return (
    <Field label={`${incoming} ARROWS LEAD HERE · START WHEN`}>
      <Select
        value={s.mode}
        onChange={v => setS({ ...s, mode: v as 'ALL' | 'ANY' })}
        options={[
          { value: 'ALL', label: 'Every path that runs has finished (wait for all)' },
          { value: 'ANY', label: 'The first path finishes' },
        ]}
      />
    </Field>
  )
}

/** A step, approval or decision that a person does. */
export function StepFields({ m }: { m: NodeEditor }) {
  const { n, step, phases, fields, incoming, readOnly, onForm, cfg, set, s, setS } = m
  if (!step) return null
  return (
    <>
      <Field label={NAME[n.kind] || 'STEP NAME'} required>
        <Input value={s.name} onChange={e => setS({ ...s, name: e.target.value })} />
      </Field>
      <Field label="INSTRUCTIONS">
        <Input
          value={s.description}
          onChange={e => setS({ ...s, description: e.target.value })}
          placeholder="What the person should do"
        />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10 }}>
        <Field label="PHASE">
          <Select
            value={s.phase_id}
            onChange={v => setS({ ...s, phase_id: v })}
            options={phases.map(p => ({ value: p.id, label: p.name }))}
          />
        </Field>
        <Field label="SLA (HOURS)">
          <Input type="number" min={0} value={s.sla} onChange={e => setS({ ...s, sla: e.target.value })} />
        </Field>
      </div>
      <ToolField m={m} />
      <StepDocs nodeId={n.id} value={cfg.documents || []} set={v => set({ documents: v })} readOnly={readOnly} />
      {n.kind === 'APPROVAL' && <ApprovalFields m={m} />}
      {n.kind === 'TASK' && <TaskTicks m={m} />}
      {incoming > 1 && <StartWhen m={m} />}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        {!readOnly && (
          <Btn small variant="ghost" color={C.purple} onClick={() => onForm(step)}>
            BUILD FORM ({fields.filter(f => f.step_id === step.id).length} FIELDS)
          </Btn>
        )}
        {n.kind !== 'APPROVAL' && (
          <span style={{ fontSize: 13, color: C.faint }}>Who does it is set in Assignments.</span>
        )}
      </div>
    </>
  )
}
