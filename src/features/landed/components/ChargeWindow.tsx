import { Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint, RecordWindow } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import { lotKey, STAGES, type ChargeForm, type Home } from '../lib/landed'

/** A cost of the consignment. Saving divides it over the goods at once. */
export function ChargeWindow({ m, home }: { m: Landed; home: Home }) {
  const { row: f, change, close } = m.charge
  const file = m.file.record
  if (!f || !file) return null
  const set = (part: Partial<ChargeForm>) => change(x => ({ ...x, ...part }))
  const box = (key: keyof ChargeForm, max: number) => (
    <Input value={f[key]} maxLength={max} onChange={e => set({ [key]: e.target.value })} />
  )
  const number = (key: 'amount' | 'fx_rate') => (
    <Input type="number" step="any" value={f[key]} onChange={e => set({ [key]: e.target.value })} />
  )
  const foreign = !!f.currency && f.currency !== file.currency
  return (
    <RecordWindow kicker="LANDED COST" title="ADD COST" busy={m.busy} close={close} save={() => m.saveCharge(f)}>
      <div style={grid}>
        <Field label="KIND OF COST" required>
          <Select
            value={f.charge_code}
            placeholder="Choose a kind of cost"
            onChange={charge_code => set({ charge_code })}
            options={home.types.map(k => ({ value: k.charge_code, label: `${k.charge_code} · ${k.name}` }))}
          />
        </Field>
        <Field label="STAGE">
          <Select value={f.stage} onChange={stage => set({ stage })} options={STAGES} />
        </Field>
        <Field label="AMOUNT" required>
          {number('amount')}
        </Field>
        <Field label="CURRENCY" required>
          <Input
            value={f.currency}
            maxLength={3}
            placeholder="EGP"
            onChange={e => set({ currency: e.target.value.toUpperCase() })}
          />
        </Field>
        {foreign && <Field label="EXCHANGE RATE">{number('fx_rate')}</Field>}
        <Field label="DAY OF THE COST" required>
          <Input type="date" value={f.charge_date} onChange={e => set({ charge_date: e.target.value })} />
        </Field>
        <Field label="INVOICE">{box('invoice_ref', 200)}</Field>
        <Field label="GOODS">
          <Select
            value={f.lot}
            onChange={lot => set({ lot })}
            options={[
              { value: '', label: 'All goods of the consignment' },
              ...file.lots.map(l => ({ value: lotKey(l), label: `${l.item_code} · ${l.lot_no}` })),
            ]}
          />
        </Field>
        <Field label="NOTE">{box('note', 2000)}</Field>
      </div>
      <Hint>
        An actual cost takes the place of the estimate of the same kind. Do not enter freight again when it is already
        in the value on the declaration: choose a kind that is already in the value of the goods.
      </Hint>
    </RecordWindow>
  )
}
