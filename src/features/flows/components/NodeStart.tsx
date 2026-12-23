import type { NodeEditor } from './useNodeEditor'
import { C, Field, Input, Select, TextArea, mono } from '@/shared/ui/kit'

/** When a workflow starts, and with which data. */
export function StartFields({ m }: { m: NodeEditor }) {
  const { cfg, set, origin } = m
  return (
    <>
      <Field label="START THE WORKFLOW WHEN">
        <Select
          value={cfg.trigger || 'FORM'}
          onChange={v =>
            set({
              trigger: v,
              token: v === 'WEBHOOK' ? cfg.token || crypto.randomUUID().replace(/-/g, '') : cfg.token,
            })
          }
          options={[
            { value: 'FORM', label: 'Someone submits the New Shipment form' },
            { value: 'MANUAL', label: 'Someone presses "Start a run"' },
            { value: 'SCHEDULE', label: 'A time on the clock (schedule)' },
            { value: 'WEBHOOK', label: 'A message arrives from another app (web link)' },
          ]}
        />
      </Field>
      {cfg.trigger === 'SCHEDULE' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="EVERY">
            <Select
              value={cfg.schedule?.every || ''}
              placeholder="Choose…"
              onChange={v => set({ schedule: { ...(cfg.schedule || {}), every: v } })}
              options={[
                { value: 'hour', label: 'Hour' },
                { value: 'day', label: 'Day' },
                { value: 'week', label: 'Week' },
                { value: 'month', label: 'Month' },
              ]}
            />
          </Field>
          {cfg.schedule?.every && cfg.schedule.every !== 'hour' && (
            <Field label="AT (CAIRO TIME)">
              <Input
                type="time"
                value={cfg.schedule?.at || '08:00'}
                onChange={e => set({ schedule: { ...cfg.schedule, at: e.target.value } })}
              />
            </Field>
          )}
          {cfg.schedule?.every === 'week' && (
            <Field label="ON">
              <Select
                value={String(cfg.schedule?.weekday ?? 0)}
                onChange={v => set({ schedule: { ...cfg.schedule, weekday: Number(v) } })}
                options={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => ({
                  value: String(i),
                  label: d,
                }))}
              />
            </Field>
          )}
          {cfg.schedule?.every === 'month' && (
            <Field label="DAY OF MONTH (1-28)">
              <Input
                type="number"
                min={1}
                max={28}
                value={cfg.schedule?.monthday || 1}
                onChange={e => set({ schedule: { ...cfg.schedule, monthday: Number(e.target.value) } })}
              />
            </Field>
          )}
        </div>
      )}
      {cfg.trigger === 'WEBHOOK' && (
        <div style={{ fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
          Another app sends a POST with JSON to:
          <br />
          <code style={{ wordBreak: 'break-all', color: C.text }}>
            {origin}/api/flow/trigger/{cfg.token}
          </code>
          <br />
          Send an <code>Idempotency-Key</code> header (or an <code>id</code> field): the same key never starts a second
          run. JSON fields become <code>{'{{trigger.field}}'}</code> placeholders, and a <code>reference</code> field
          names the shipment.
        </div>
      )}
      <Field label="EXAMPLE OF THE STARTING DATA (JSON, OPTIONAL)">
        <TextArea
          rows={4}
          value={typeof cfg.sample === 'string' ? cfg.sample : cfg.sample ? JSON.stringify(cfg.sample, null, 2) : ''}
          onChange={e => set({ sample: e.target.value })}
          placeholder={'{"reference":"PO-1001","supplier":"Acme","amount":1250}'}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: 'transparent',
            color: C.text,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: 8,
            fontFamily: mono,
            fontSize: 13,
          }}
        />
      </Field>
      <div style={{ fontSize: 13, color: C.faint }}>
        The example fills the data menu in later boxes ({'{{trigger.…}}'}) and is used by test runs. Trigger changes
        take effect after you publish.
      </div>
    </>
  )
}
