import type { NodeEditor } from './useNodeEditor'
import { C, Field, Input, Select, TextArea, mono } from '@/shared/ui/kit'

type Schedule = NonNullable<NodeEditor['cfg']['schedule']>
/** How often a workflow starts by the clock, and the moment that belongs to it */
const Schedule = ({ s, put }: { s: Schedule; put: (s: Schedule) => void }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
    <Field label="EVERY">
      <Select
        value={s.every || ''}
        placeholder="Choose…"
        onChange={v => put({ ...s, every: v })}
        options={[
          { value: 'hour', label: 'Hour' },
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
        ]}
      />
    </Field>
    {s.every && s.every !== 'hour' && (
      <Field label="AT (CAIRO TIME)">
        <Input type="time" value={s.at || '08:00'} onChange={e => put({ ...s, at: e.target.value })} />
      </Field>
    )}
    {s.every === 'week' && (
      <Field label="ON">
        <Select
          value={String(s.weekday ?? 0)}
          onChange={v => put({ ...s, weekday: Number(v) })}
          options={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => ({
            value: String(i),
            label: d,
          }))}
        />
      </Field>
    )}
    {s.every === 'month' && (
      <Field label="DAY OF MONTH (1-28)">
        <Input
          type="number"
          min={1}
          max={28}
          value={s.monthday || 1}
          onChange={e => put({ ...s, monthday: Number(e.target.value) })}
        />
      </Field>
    )}
  </div>
)
const WebLink = ({ address }: { address: string }) => (
  <div style={{ fontSize: 13, color: C.sec, lineHeight: 1.6 }}>
    Another app sends a POST with JSON to:
    <br />
    <code style={{ wordBreak: 'break-all', color: C.text }}>{address}</code>
    <br />
    Send an <code>Idempotency-Key</code> header (or an <code>id</code> field): the same key never starts a second run.
    JSON fields become <code>{'{{trigger.field}}'}</code> placeholders, and a <code>reference</code> field names the
    shipment. <span>The field order_no names the approved order that the shipment starts from.</span>{' '}
    <span>
      The field mode names the mode of transport, such as OFCL or DOMT; it stands in the reference that the app gives.
    </span>
  </div>
)
/** The example as it was typed, or written out when it was saved as data */
function sampleText(sample: unknown) {
  if (typeof sample === 'string') return sample
  return sample ? JSON.stringify(sample, null, 2) : ''
}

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
      {cfg.trigger === 'SCHEDULE' && <Schedule s={cfg.schedule || {}} put={schedule => set({ schedule })} />}
      {cfg.trigger === 'WEBHOOK' && <WebLink address={`${origin}/api/flow/trigger/${cfg.token}`} />}
      <Field label="EXAMPLE OF THE STARTING DATA (JSON, OPTIONAL)">
        <TextArea
          rows={4}
          value={sampleText(cfg.sample)}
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
