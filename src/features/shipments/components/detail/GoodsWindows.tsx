import { C, Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint, RecordWindow, Tick, Value } from '@/shared/ui/register'
import type { GoodsModel } from '../../hooks/useGoods'
import { STEP, STEPS, type StepForm } from '../../lib/goods'
import type { OrderKind } from '../../lib/shipmentOrders'
import LinePicker from '../LinePicker'

/** Why the last save was refused; it stays in the window it belongs to */
const Refused = ({ why }: { why: string }) =>
  why ? (
    <div role="alert" style={{ color: C.red, fontSize: 13, margin: '8px 0' }}>
      {why}
    </div>
  ) : null

function StepWindow({ m, held }: { m: GoodsModel; held: boolean }) {
  const { row: f, change, close } = m.step
  if (!f) return null
  const set = (part: Partial<StepForm>) => change(x => ({ ...x, ...part }))
  const box = (key: 'qty' | 'happened_on' | 'lot_no' | 'reference' | 'note', type = 'text') => (
    <Input type={type} step="any" value={f[key]} onChange={e => set({ [key]: e.target.value })} />
  )
  const proof = f.happened || f.kind === 'DELIVERED' || f.kind === 'RETURNED'
  return (
    <RecordWindow
      kicker="GOODS OF THE SHIPMENT"
      title="WRITE DOWN A STEP"
      busy={m.busy}
      close={close}
      save={() => void m.saveStep(f)}
    >
      <Value>{f.name}</Value>
      <Refused why={m.why} />
      <div style={grid}>
        <Field label="WHAT HAPPENED" required>
          <Select
            value={f.kind}
            onChange={kind => set({ kind })}
            options={STEPS.map(k => ({ value: k, label: STEP[k] }))}
          />
        </Field>
        <Field label="QUANTITY" required>
          {box('qty', 'number')}
        </Field>
        <Field label="DAY" required>
          {box('happened_on', 'date')}
        </Field>
        <Field label="LOT">{box('lot_no')}</Field>
        <Field label="NUMBER OF THE PAPER" required={proof}>
          {box('reference')}
        </Field>
        <Field label="NOTE" required={f.happened}>
          {box('note')}
        </Field>
      </div>
      {held && f.kind === 'DISPATCHED' && (
        <Tick on={f.happened} set={happened => set({ happened })}>
          The goods have left already, although the shipment is on hold
        </Tick>
      )}
      <Hint>Goods that are sent back stay with their order line. They give no right to send others.</Hint>
    </RecordWindow>
  )
}

function BackWindow({ m }: { m: GoodsModel }) {
  const { row: f, change, close } = m.back
  if (!f) return null
  return (
    <RecordWindow
      kicker="GOODS OF THE SHIPMENT"
      title="TAKE BACK"
      busy={m.busy}
      close={close}
      save={() => void m.takeBack(f)}
    >
      <Refused why={m.why} />
      <Field label="REASON" required>
        <Input value={f.note} maxLength={1000} onChange={e => change(x => ({ ...x, note: e.target.value }))} />
      </Field>
      <Hint>The step stays in the history with your reason.</Hint>
    </RecordWindow>
  )
}

function AmountWindow({ m }: { m: GoodsModel }) {
  const { row: f, change, close } = m.amount
  if (!f) return null
  return (
    <RecordWindow
      kicker="GOODS OF THE SHIPMENT"
      title="QUANTITY"
      busy={m.busy}
      close={close}
      save={() => void m.saveAmount(f)}
    >
      <Value>{f.name}</Value>
      <Refused why={m.why} />
      <Field label="QUANTITY" required>
        <Input
          type="number"
          min={0}
          step="any"
          value={f.qty}
          onChange={e => change(x => ({ ...x, qty: e.target.value }))}
        />
      </Field>
      <Hint>The quantity replaces the one this shipment had of the line. 0 takes the line off it.</Hint>
    </RecordWindow>
  )
}

function MoreWindow({ m, kind }: { m: GoodsModel; kind: OrderKind }) {
  const { row: lines, change, close } = m.more
  if (!lines) return null
  return (
    <RecordWindow
      kicker="GOODS OF THE SHIPMENT"
      title="ADD GOODS"
      busy={m.busy}
      close={close}
      save={lines.length ? () => void m.addGoods(lines) : undefined}
    >
      <Refused why={m.why} />
      <LinePicker kind={kind} chosen={lines} set={now => change(() => now)} />
    </RecordWindow>
  )
}

export function GoodsWindows({ m, kind, held }: { m: GoodsModel; kind: OrderKind; held: boolean }) {
  return (
    <>
      <StepWindow m={m} held={held} />
      <BackWindow m={m} />
      <AmountWindow m={m} />
      <MoreWindow m={m} kind={kind} />
    </>
  )
}
