import PortPicker from '@/shared/ui/PortPicker'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { BASIS, SERVICE, SIZE, type LineForm, type StepForm } from '../lib/contract'
import { grid } from './look'

function Steps({ steps, set }: { steps: StepForm[]; set: (s: StepForm[]) => void }) {
  const change = (at: number, part: Partial<StepForm>) => set(steps.map((s, i) => (i === at ? { ...s, ...part } : s)))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {steps.map((s, i) => (
        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Input
            type="number"
            min={1}
            aria-label="From day"
            placeholder="From day"
            value={s.from}
            onChange={e => change(i, { from: e.target.value })}
            style={{ width: 130 }}
          />
          <Input
            type="number"
            min={0}
            step="any"
            aria-label="Price per day"
            placeholder="Price per day"
            value={s.price}
            onChange={e => change(i, { price: e.target.value })}
            style={{ width: 160 }}
          />
          <Btn small variant="ghost" color={C.red} onClick={() => set(steps.filter((_, x) => x !== i))}>
            REMOVE
          </Btn>
        </div>
      ))}
      <div>
        <Btn small variant="ghost" onClick={() => set([...steps, { from: '', price: '' }])}>
          + ADD PRICE
        </Btn>
      </div>
    </div>
  )
}

/** One service at one port for one container size: free days and the prices after them */
export function TariffLine({ l, set }: { l: LineForm; set: (l: LineForm | null) => void }) {
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 14 }}>
      <div style={{ ...grid, marginBottom: 12 }}>
        <Field label="SERVICE">
          <Select value={l.svc} onChange={svc => set({ ...l, svc })} options={SERVICE} />
        </Field>
        <Field label="PORT OF ARRIVAL (EMPTY = EVERY PORT)">
          <PortPicker value={l.port} onChange={port => set({ ...l, port })} />
        </Field>
        <Field label="CONTAINER SIZE">
          <Select value={l.size} onChange={size => set({ ...l, size })} options={SIZE} placeholder="Every size" />
        </Field>
        <Field label="PRICE IS">
          <Select value={l.basis} onChange={basis => set({ ...l, basis })} options={BASIS} />
        </Field>
        <Field label="FREE DAYS" required>
          <Input type="number" min={0} max={365} value={l.free} onChange={e => set({ ...l, free: e.target.value })} />
        </Field>
      </div>
      <Steps steps={l.steps} set={steps => set({ ...l, steps })} />
      <div style={{ textAlign: 'end' }}>
        <Btn small variant="ghost" color={C.red} onClick={() => set(null)}>
          REMOVE LINE
        </Btn>
      </div>
    </div>
  )
}
