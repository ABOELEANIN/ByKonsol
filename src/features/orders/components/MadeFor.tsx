'use client'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { Hint, RecordWindow, Value } from '@/shared/ui/register'
import type { Quantities } from '../hooks/useQuantities'
import { inStock, type MadeForRow, type ProgressLine, type SoldChoice } from '../lib/quantities'
import { qtyFmt } from '../lib/ordersShared'

/** Under a line that has material bought to order: which sales orders it is for, and what is stock */
export function MadeForList({ l }: { l: ProgressLine }) {
  if (!l.made_for.length) return null
  return (
    <>
      {l.made_for.map(r => (
        <div key={r.so_line_id}>
          <span>Made to order</span>{' '}
          <Value>{`${r.order_no} / ${r.line_no} · ${r.item_code} · ${qtyFmt(Number(r.qty))}`}</Value>{' '}
          {!!r.used && (
            <span style={{ color: C.faint }}>
              <span>Used in exports</span> <Value>{qtyFmt(Number(r.used))}</Value>
            </span>
          )}
        </div>
      ))}
      <div>
        <span>Made to stock</span> <Value>{qtyFmt(inStock(l.ordered, l.made_for))}</Value>
      </div>
    </>
  )
}

const nameOf = (s: SoldChoice) => `${s.order_no} / ${s.line_no} · ${s.item_code} · ${qtyFmt(Number(s.qty))} ${s.uom}`

/** One sales order line and the quantity bought for it */
function Row({ sold, r, set, drop }: RowProps) {
  // an order that was cancelled since is no choice any more, but its row still says what it is
  const known = sold.some(s => s.id === r.so_line_id) || !r.so_line_id
  const options = sold.map(s => ({ value: s.id, label: nameOf(s) }))
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
      <div style={{ flex: '3 1 260px' }}>
        <Field label="SALES ORDER LINE" required>
          <Select
            value={r.so_line_id}
            placeholder="Choose a sales order line"
            onChange={so_line_id => set({ ...r, so_line_id })}
            options={known ? options : [{ value: r.so_line_id, label: r.name }, ...options]}
          />
        </Field>
      </div>
      <div style={{ flex: '1 1 110px' }}>
        <Field label="QUANTITY" required>
          <Input type="number" min={0} step="any" value={r.qty} onChange={e => set({ ...r, qty: e.target.value })} />
        </Field>
      </div>
      <Btn small variant="ghost" onClick={drop}>
        REMOVE
      </Btn>
    </div>
  )
}
type RowProps = { sold: SoldChoice[]; r: MadeForRow; set: (r: MadeForRow) => void; drop: () => void }

/** Splits one line of a purchase order: so much for this sales order, so much for that one, the rest is stock */
export function MadeForWindow({ m }: { m: Quantities }) {
  const { row: f, change, close } = m.madeFor
  if (!f || !m.progress || m.progress.kind === 'SO') return null
  const sold = m.progress.sold
  const rows = (to: (rows: MadeForRow[]) => MadeForRow[]) => change(x => ({ ...x, rows: to(x.rows) }))
  const left = inStock(f.ordered, f.rows)
  return (
    <RecordWindow
      kicker="QUANTITIES"
      title="MADE TO ORDER OR TO STOCK"
      busy={m.busy}
      close={close}
      save={() => void m.saveMadeFor(f)}
    >
      <Value>{f.name}</Value>
      <Hint>
        Material bought for a sales order is kept for the export declarations of that order. The rest of the line is
        stock for any order.
      </Hint>
      {f.rows.map(r => (
        <Row
          key={r.key}
          sold={sold}
          r={r}
          set={to => rows(all => all.map(x => (x.key === r.key ? to : x)))}
          drop={() => rows(all => all.filter(x => x.key !== r.key))}
        />
      ))}
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
        <Btn
          small
          variant="ghost"
          onClick={() => change(x => ({ ...x, next: x.next + 1, rows: [...x.rows, emptyRow(x.next, left)] }))}
        >
          + SALES ORDER LINE
        </Btn>
        <span style={{ color: left < 0 ? C.orange : C.sec }}>
          <span>Made to stock</span> <Value>{qtyFmt(left)}</Value>
        </span>
      </div>
    </RecordWindow>
  )
}
const emptyRow = (key: number, left: number): MadeForRow => ({
  ...{ key, so_line_id: '', name: '', qty: left > 0 ? String(left) : '' },
})
