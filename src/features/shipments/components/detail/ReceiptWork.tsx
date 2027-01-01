'use client'
// The goods of an unloaded LIN, and of a FIN without Customs (docs/adr/0117), wait for their GRN number and lot numbers; then they are in stock (docs/adr/0085).
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn } from '@/shared/ui/kit'
import { saveReceipt } from '../../data/warehouse'
import type { Warehouse, WarehouseLine } from '../../lib/next'
import { complete, fits, receiptForm, receives, restOf, type LotRow } from '../../lib/receipt'
import { useChange } from './bookingPapers'
import { box, Field, grid, Shown } from './fields'
import { Hinted, lotRow } from './Lots'
import { Wrong } from './journeyParts'

const buttons: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }
const number = { type: 'number', min: 0, step: 'any', inputMode: 'decimal', style: box } as const

function Row({ r, set, drop }: { r: LotRow; set: (part: Partial<LotRow>) => void; drop?: () => void }) {
  return (
    <div style={lotRow}>
      <Field label="LOT NUMBER *">
        <input maxLength={60} style={box} value={r.lot} onChange={e => set({ lot: e.target.value })} />
      </Field>
      <Field label="QUANTITY *">
        <input {...number} value={r.qty} onChange={e => set({ qty: e.target.value })} />
      </Field>
      <Field label="OF THEM DAMAGED">
        <input {...number} value={r.damaged} onChange={e => set({ damaged: e.target.value })} />
      </Field>
      {drop && (
        <Btn small variant="ghost" onClick={drop}>
          REMOVE THIS LOT
        </Btn>
      )}
    </div>
  )
}

function Line({ l, rows, set }: { l: WarehouseLine; rows: LotRow[]; set: (rows: LotRow[]) => void }) {
  const typed = l.lots?.filter(x => x.by_hand) ?? []
  return (
    <section aria-label={l.name ?? l.code ?? ''} style={{ marginTop: 16 }}>
      <Shown value={`${l.name ?? l.code}: ${l.done} ${l.uom ?? ''}`} />
      {rows.map((r, i) => (
        <Row
          key={i}
          r={r}
          set={part => set(rows.map((x, at) => (at === i ? { ...x, ...part } : x)))}
          drop={rows.length > 1 ? () => set(rows.filter((_, at) => at !== i)) : undefined}
        />
      ))}
      {!fits(l, rows) && (
        <Hinted alarm text={`The lots have to make ${l.done}, and ${l.damaged ?? 0} of them are damaged`} />
      )}
      {typed.length > 0 && (
        <Hinted
          alarm
          text={`Already in stock, entered by hand: ${typed.map(x => `${x.lot} (${x.have})`).join(', ')}. Do not enter the same goods twice.`}
        />
      )}
      <Btn small variant="ghost" onClick={() => set([...rows, restOf(l, rows)])}>
        + ANOTHER LOT NUMBER
      </Btn>
    </section>
  )
}

type Props = { id: string; w: Warehouse; done: (now: Warehouse) => void }
export function ReceiptWork({ id, w, done }: Props) {
  const [form, set] = useState(() => receiptForm(w))
  const c = useChange<Warehouse>(done)
  const sites = w.receipt?.sites ?? []
  if (!w.receipt?.may) return <Hinted text="Unloaded, waits for the GRN and the lot number" />
  const save = () => c.run(saveReceipt(createClient(), { p_shipment: id, p: form }))
  return (
    <section aria-label="GRN AND LOT NUMBERS" style={{ margin: '18px 0' }}>
      <Hinted
        text={
          w.receipt.earlier
            ? 'Unloaded before stock by lot existed. Bring the goods into stock only if they are still there.'
            : 'The goods come into stock when you save the GRN and a lot number for each line.'
        }
      />
      <div style={grid}>
        <Field label="GOODS RECEIPT NUMBER (GRN) *">
          <input
            maxLength={60}
            style={box}
            value={form.paper}
            onChange={e => set({ ...form, paper: e.target.value })}
          />
        </Field>
        {sites.length > 0 && (
          <Field label="KEPT AT *">
            <select style={box} value={form.site} onChange={e => set({ ...form, site: e.target.value })}>
              <option value="">Choose</option>
              {sites.map(s => (
                <option key={s.code} value={s.code} translate="no">
                  {s.name ?? s.code}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {receives(w).map(l => (
        <Line
          key={l.id}
          l={l}
          rows={form.lines[l.id]}
          set={rows => set({ ...form, lines: { ...form.lines, [l.id]: rows } })}
        />
      ))}
      <Wrong text={c.why} />
      <div style={buttons}>
        <Btn disabled={c.busy || !complete(w, form)} onClick={save}>
          BRING INTO STOCK
        </Btn>
      </div>
    </section>
  )
}
