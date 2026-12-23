import type { NodeEditor } from './useNodeEditor'
import { C, Field, Input, Select } from '@/shared/ui/kit'
import { Chips, VarInput } from './flowShared'
import { OutKey } from './flowDrawerParts'

export function WaitFields({ m }: { m: NodeEditor }) {
  const { cfg, set } = m
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      <Field label="WAIT FOR" required>
        <Input type="number" min={1} value={cfg.amount ?? 1} onChange={e => set({ amount: Number(e.target.value) })} />
      </Field>
      <Field label="UNIT">
        <Select
          value={cfg.unit || 'days'}
          onChange={v => set({ unit: v })}
          options={[
            { value: 'minutes', label: 'Minutes' },
            { value: 'hours', label: 'Hours' },
            { value: 'days', label: 'Days' },
          ]}
        />
      </Field>
    </div>
  )
}

export function EmailFields({ m }: { m: NodeEditor }) {
  const { depts, fns, vars, cfg, set } = m
  return (
    <>
      <Field label="TO (EMAIL ADDRESSES, COMMA-SEPARATED)">
        <VarInput
          groups={vars}
          value={Array.isArray(cfg.to) ? cfg.to.join(', ') : cfg.to || ''}
          onChange={v => set({ to: v })}
          placeholder="e.g. ops@company.com, {{trigger.email}}"
        />
      </Field>
      <Field label="AND EVERYONE IN THESE DEPARTMENTS">
        <Chips items={depts} value={cfg.department_ids || []} set={v => set({ department_ids: v })} />
      </Field>
      <Field label="AND EVERYONE WITH THESE FUNCTIONS">
        <Chips items={fns} value={cfg.function_ids || []} set={v => set({ function_ids: v })} />
      </Field>
      <Field label="SUBJECT">
        <VarInput
          groups={vars}
          value={cfg.subject || ''}
          onChange={v => set({ subject: v })}
          placeholder="e.g. Shipment {{shipment.reference}} has arrived"
        />
      </Field>
      <Field label="MESSAGE">
        <VarInput
          area
          rows={6}
          groups={vars}
          value={cfg.body || ''}
          onChange={v => set({ body: v })}
          placeholder={'Hi,\n\nShipment {{shipment.reference}} for {{company}} has arrived.\n\nRegards'}
        />
      </Field>
      <div style={{ fontSize: 13, color: C.amber }}>
        Until a mail service is connected, the email is delivered as an in-app notification and the workflow carries on.
      </div>
    </>
  )
}

export function WebhookFields({ m }: { m: NodeEditor }) {
  const { vars, cfg, set } = m
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 10 }}>
        <Field label="METHOD">
          <Select
            value={cfg.method || 'POST'}
            onChange={v => set({ method: v })}
            options={[
              { value: 'POST', label: 'POST' },
              { value: 'GET', label: 'GET' },
            ]}
          />
        </Field>
        <Field label="WEB ADDRESS" required>
          <VarInput
            code
            groups={vars}
            value={cfg.url || ''}
            onChange={v => set({ url: v })}
            placeholder="https://hooks.zapier.com/…"
          />
        </Field>
      </div>
      <Field label="HEADERS (JSON)">
        <VarInput
          code
          groups={vars}
          value={typeof cfg.headers === 'string' ? cfg.headers : ''}
          onChange={v => set({ headers: v })}
          placeholder='{"Authorization":"Bearer …"}'
        />
      </Field>
      {(cfg.method || 'POST') === 'POST' && (
        <Field label="BODY (JSON, OPTIONAL)">
          <VarInput
            area
            code
            rows={5}
            groups={vars}
            value={cfg.body || ''}
            onChange={v => set({ body: v })}
            placeholder={'{"shipment":"{{shipment.reference}}","status":"arrived"}'}
          />
        </Field>
      )}
      <Field label="IF IT FAILS, TRY AGAIN">
        <Select
          value={String(cfg.retries ?? 3)}
          onChange={v => set({ retries: Number(v) })}
          options={[0, 1, 2, 3, 5].map(x => ({
            value: String(x),
            label: x ? `${x} more time${x > 1 ? 's' : ''} (waits 20s, 40s, 80s…)` : 'Do not retry',
          }))}
        />
      </Field>
      <div style={{ fontSize: 13, color: C.faint }}>
        An empty body sends the shipment reference, id and trigger data. A 2xx answer continues the flow; after the last
        retry the run stops as FAILED and a manager can retry or skip it from the shipment page.
      </div>
    </>
  )
}

export function NotifyFields({ m }: { m: NodeEditor }) {
  const { depts, fns, vars, cfg, set } = m
  return (
    <>
      <Field label="MESSAGE">
        <VarInput
          groups={vars}
          value={cfg.message || ''}
          onChange={v => set({ message: v })}
          placeholder="e.g. Goods for {{shipment.reference}} arrived"
        />
      </Field>
      <Field label="DEPARTMENTS">
        <Chips items={depts} value={cfg.department_ids || []} set={v => set({ department_ids: v })} />
      </Field>
      <Field label="FUNCTIONS">
        <Chips items={fns} value={cfg.function_ids || []} set={v => set({ function_ids: v })} />
      </Field>
    </>
  )
}

export function SubflowFields({ m }: { m: NodeEditor }) {
  const { templates, cfg, set } = m
  return (
    <>
      <Field label="WORKFLOW TO RUN" required>
        <Select
          value={cfg.template_id || ''}
          placeholder="Choose a workflow…"
          onChange={v => set({ template_id: v })}
          options={templates.map(t => ({ value: t.id, label: t.name }))}
        />
      </Field>
      <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6 }}>
        The other workflow starts with this run's starting data and results, and this box waits until it finishes. Its
        form answers come back as {'{{vars.' + (cfg.out_key || 'result') + '.<field>}}'}. Real runs use its published
        version; test runs use its draft.
      </div>
      <OutKey cfg={cfg} set={set} hint="field" />
    </>
  )
}
