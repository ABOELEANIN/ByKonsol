import type { NodeEditor } from './useNodeEditor'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { VarInput } from './flowShared'
import StepDocs from './StepDocs'

/** A step, approval or decision that a person does. */
export function StepFields({ m }: { m: NodeEditor }) {
  const { n, step, phases, fields, incoming, vars, readOnly, onForm, cfg, set, s, setS, toolOpts } = m
  if (!step) return null
  return (
    <>
      <Field
        label={
          n.kind === 'DECISION'
            ? 'QUESTION (ANSWERED YES OR NO)'
            : n.kind === 'APPROVAL'
              ? 'WHAT IS BEING APPROVED'
              : 'STEP NAME'
        }
        required
      >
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
      <Field label="TOOL USED IN THIS STEP">
        <Select
          value={s.tool}
          placeholder="No tool"
          onChange={v => setS({ ...s, tool: v })}
          options={[
            ...toolOpts,
            ...(s.tool && !toolOpts.some(o => o.value === s.tool)
              ? [{ value: s.tool, label: `${s.tool} (not in the tools list)` }]
              : []),
          ]}
        />
      </Field>
      <StepDocs nodeId={n.id} value={cfg.documents || []} set={v => set({ documents: v })} readOnly={readOnly} />
      {n.kind === 'APPROVAL' && (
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
      )}
      {n.kind === 'TASK' && (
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
      )}
      {incoming > 1 && (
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
      )}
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
