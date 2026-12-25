import { useState } from 'react'
import { Fields, type Values } from '@/features/customs/fields'
import { Hint, Tick, Value } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useAdjustments'
import type { ImportLine } from '../lib/adjustments'
import { adjustmentFields, lotFields, lotKey, STEP_TITLES, stepFields } from '../lib/forms'
import { FormWindow } from './parts'

type Form = { line: ImportLine; values: Values; set: (part: Values) => void }

/** Goods that were sold in the country are not always written down here: a person can say where the material is */
function ByHand({ line, values, set }: Form) {
  const [open, setOpen] = useState(line.lots.some(l => !!values[lotKey(l, 'by_hand_why')]))
  return (
    <div style={{ marginTop: 14 }}>
      <Tick on={open} set={setOpen}>
        Divide the lots by hand
      </Tick>
      <Hint>
        Without it the change is divided over stock, work, finished goods and what left, as the app knows them today.
      </Hint>
      {open &&
        line.lots.map(l => (
          <section key={`${l.item_code}/${l.lot_no}`} style={{ marginTop: 10 }}>
            <Value>{`${l.item_code} · ${l.lot_no} · ${l.qty}`}</Value>
            <Fields specs={lotFields(l)} values={values} set={set} />
          </section>
        ))}
    </div>
  )
}

export function AdjustmentForm({ m }: { m: Loaded }) {
  const f = m.form.row
  if (!f) return null
  const line = m.home.lines.find(l => l.line_id === f.line_id)
  const set = (part: Values) => m.form.change(x => ({ ...x, ...part }))
  return (
    <FormWindow title="LANDED COST ADJUSTMENT" busy={m.busy} close={m.form.close} save={() => m.save(f)}>
      {f.settlement_id && (
        <Hint>The amounts come from the assessment of customs, less what earlier adjustments brought in.</Hint>
      )}
      <Fields specs={adjustmentFields(m.home)} values={f} set={set} />
      {line && <ByHand key={line.line_id} line={line} values={f} set={set} />}
    </FormWindow>
  )
}

export function StepForm({ m }: { m: Loaded }) {
  const f = m.step.row
  if (!f) return null
  const action = f.action ?? ''
  return (
    <FormWindow title={STEP_TITLES[action] ?? ''} busy={m.busy} close={m.step.close} save={() => m.saveStep(f)}>
      <Fields specs={stepFields(action)} values={f} set={part => m.step.change(x => ({ ...x, ...part }))} />
    </FormWindow>
  )
}
