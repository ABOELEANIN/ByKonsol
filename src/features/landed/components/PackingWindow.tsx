import { Btn, Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint, RecordWindow } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import { notInside, PACKED, qty, type PackingForm } from '../lib/landed'

type Inside = PackingForm['containers'][number]

/** How a lot came: packages, pallets, its purchase order, and what is in which container */
export function PackingWindow({ m }: { m: Landed }) {
  const { row: f, change, close } = m.packing
  if (!f) return null
  const set = (part: Partial<PackingForm>) => change(x => ({ ...x, ...part }))
  const box = (i: number, part: Partial<Inside>) =>
    set({ containers: f.containers.map((c, n) => (n === i ? { ...c, ...part } : c)) })
  const rest = notInside(f)
  return (
    <RecordWindow
      kicker="PACKING"
      title={`${f.item_code} · ${f.lot_no}`}
      busy={m.busy}
      close={close}
      save={() => m.savePacking(f)}
    >
      <div style={grid}>
        <Field label="PACKAGES">
          <Input type="number" min={0} value={f.packages} onChange={e => set({ packages: e.target.value })} />
        </Field>
        <Field label="PALLETS">
          <Input type="number" min={0} value={f.pallets} onChange={e => set({ pallets: e.target.value })} />
        </Field>
        <Field label="PURCHASE ORDER">
          <Input value={f.order_ref} maxLength={100} onChange={e => set({ order_ref: e.target.value })} />
        </Field>
      </div>
      {f.containers.map((c, i) => (
        <div key={i} style={{ ...grid, alignItems: 'end' }}>
          <Field label="CONTAINER NUMBER" required>
            <Input value={c.container_no} maxLength={20} onChange={e => box(i, { container_no: e.target.value })} />
          </Field>
          <Field label="SIZE" required>
            <Select value={c.feet} placeholder="Choose a size" onChange={feet => box(i, { feet })} options={PACKED} />
          </Field>
          <Field label="QUANTITY IN IT" required>
            <Input type="number" min={0} step="any" value={c.qty} onChange={e => box(i, { qty: e.target.value })} />
          </Field>
          <div>
            <Btn small variant="ghost" onClick={() => set({ containers: f.containers.filter((_, n) => n !== i) })}>
              REMOVE
            </Btn>
          </div>
        </div>
      ))}
      <div>
        <Btn
          small
          variant="ghost"
          onClick={() =>
            set({ containers: [...f.containers, { container_no: '', feet: '', qty: String(rest || '') }] })
          }
        >
          + CONTAINER
        </Btn>
      </div>
      {f.containers.length > 0 && rest > 0 && <Hint>{`Not in a container yet: ${qty(rest)} ${f.uom}`}</Hint>}
      <Hint>
        A cost can be divided by packages, pallets, purchase orders, containers or TEU only when they are known for all
        goods of the consignment. Goods in one container share it by their value. 20 ft is one TEU, 40 and 45 ft are
        two.
      </Hint>
    </RecordWindow>
  )
}
