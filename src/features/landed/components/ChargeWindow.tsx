import { Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint, RecordWindow, Tick } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import { lotKey, partKey, STAGES, type ChargeForm, type Home } from '../lib/landed'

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
  // the newest ones: an invoice for several consignments is an invoice of these weeks
  const others = home.consignments.filter(c => c.consignment !== file.consignment).slice(0, 12)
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
            onChange={lot => set({ lot, also: [] })}
            options={[
              { value: '', label: 'All goods of the consignment' },
              ...(file.parts ?? []).map(p => ({
                value: partKey(p),
                label: `${p.of === 'INVOICE' ? 'INVOICE' : 'DECLARATION'} · ${p.no}`,
              })),
              ...file.lots.map(l => ({ value: lotKey(l), label: `${l.item_code} · ${l.lot_no}` })),
            ]}
          />
        </Field>
        <Field label="NOTE">{box('note', 2000)}</Field>
      </div>
      {!f.lot && others.length > 0 && (
        <div>
          <Hint>One invoice for more consignments? Tick the others: it is divided over all of them the same way.</Hint>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            {others.map(({ consignment: c }) => (
              <Tick
                key={c}
                on={f.also.includes(c)}
                set={on => set({ also: on ? [...f.also, c] : f.also.filter(x => x !== c) })}
              >
                {c}
              </Tick>
            ))}
          </div>
        </div>
      )}
      <Hint>
        Of each kind the most certain stage counts: a budget first, an actual cost last. Do not enter freight again when
        it is already in the value on the declaration: choose a kind that is already in the value of the goods.
      </Hint>
    </RecordWindow>
  )
}
