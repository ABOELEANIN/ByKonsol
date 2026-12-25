import { cellIn, partyLabel } from '@/features/orders/parts'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { C, Field, Input } from '@/shared/ui/kit'
import { grid, Hint, RecordWindow, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRequests'
import type { OrderForm, OrderLineForm } from '../lib/requests'

/** A purchase order out of an approved request */
export function OrderWindow({ m }: { m: Loaded }) {
  const { row: f, change, close } = m.order
  if (!f) return null
  const set = (part: Partial<OrderForm>) => change(x => ({ ...x, ...part }))
  const setLine = (at: number, part: Partial<OrderLineForm>) =>
    change(x => ({ ...x, lines: x.lines.map((l, i) => (i === at ? { ...l, ...part } : l)) }))
  return (
    <RecordWindow kicker="PURCHASE REQUESTS" title="MAKE ORDER" busy={m.busy} close={close} save={() => m.saveOrder(f)}>
      <div style={{ color: C.sec, fontSize: 13, marginBottom: 10 }}>
        <Value>{f.request_no}</Value>
      </div>
      <div style={grid}>
        <Field label="ORDER NUMBER" required>
          <Input value={f.order_no} maxLength={100} onChange={e => set({ order_no: e.target.value })} />
        </Field>
        <Field label="ORDER DATE" required>
          <Input type="date" value={f.order_date} onChange={e => set({ order_date: e.target.value })} />
        </Field>
        <Field label="EXTERNAL ORGANIZATION" required>
          <input
            aria-label="External organization"
            list="request-parties"
            value={f.party}
            style={cellIn}
            onChange={e => {
              const party = e.target.value
              const found = m.parties.find(p => partyLabel(p) === party)
              set({ party, stakeholder_id: found?.id ?? '', partner_key: found?.key ?? '' })
            }}
          />
          <datalist id="request-parties">
            {m.parties.map(p => (
              <option key={p.key} value={partyLabel(p)} />
            ))}
          </datalist>
        </Field>
        <Field label="CURRENCY">
          <CurrencySelect style={cellIn} value={f.currency} onChange={currency => set({ currency })} />
        </Field>
      </div>
      <Hint>An order can hold a part of the request. Leave the quantity empty for goods that come later.</Hint>
      {f.lines.map((l, i) => (
        <div key={l.line_id} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 12 }}>
          <div style={{ color: C.text, fontSize: 13, marginBottom: 8 }}>
            <Value>{l.label}</Value> · <Word>Still to order</Word> <Value>{l.left}</Value>
          </div>
          <div style={grid}>
            <Field label="QUANTITY">
              <Input
                type="number"
                min={0}
                step="any"
                value={l.qty}
                onChange={e => setLine(i, { qty: e.target.value })}
              />
            </Field>
            <Field label="UNIT PRICE" required>
              <Input
                type="number"
                min={0}
                step="any"
                value={l.unit_price}
                onChange={e => setLine(i, { unit_price: e.target.value })}
              />
            </Field>
          </div>
        </div>
      ))}
    </RecordWindow>
  )
}
