import { useMemo } from 'react'
import { GoodsSearch, nameOf } from '@/features/customs/goods'
import { createClient } from '@/infra/supabase/client'
import { Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint } from '@/shared/ui/register'
import type { MakingTab } from '../hooks/useMaking'
import { OUTSIDE, type OrderForm, type OutsideForm } from '../lib/making'
import { ZONES } from '../lib/zones'
import { FormWindow } from './parts'

/** Goods or services of the organization, found by code or name */
export function PickGoods({ value, set }: { value: string; set: (code: string) => void }) {
  const db = useMemo(() => createClient(), [])
  return (
    <GoodsSearch
      rpc="fn_bom_item_search"
      supabase={db}
      value={value}
      placeholder="Code or name"
      keyOf={h => h.item_code}
      render={h => `${h.item_code} · ${nameOf(h)}`}
      onPick={h => set(h.item_code)}
      onType={() => set('')}
    />
  )
}
export const Quantity = ({ value, set }: { value: string; set: (n: string) => void }) => (
  <Input type="number" min={0} step="any" value={value} onChange={e => set(e.target.value)} />
)
export const Day = ({ value, set }: { value: string; set: (day: string) => void }) => (
  <Input type="date" value={value} onChange={e => set(e.target.value)} />
)

export function NewOrderWindow({ t, busy }: { t: MakingTab; busy: boolean }) {
  const { row: f, change, close } = t.order
  if (!f) return null
  const set = (part: Partial<OrderForm>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow
      title={f.id ? 'EDIT PRODUCTION ORDER' : 'NEW PRODUCTION ORDER'}
      busy={busy}
      close={close}
      save={() => t.saveOrder(f)}
    >
      <div style={grid}>
        <Field label="ORDER NUMBER">
          <Input
            value={f.order_no}
            maxLength={60}
            placeholder="Empty = the next number"
            onChange={e => set({ order_no: e.target.value })}
          />
        </Field>
        <Field label="ZONE">
          <Select value={f.regime} onChange={regime => set({ regime })} options={ZONES} />
        </Field>
        <Field label="PRODUCT" required>
          <PickGoods value={f.item_code} set={item_code => set({ item_code })} />
        </Field>
        <Field label="PLANNED QUANTITY" required>
          <Quantity value={f.planned} set={planned => set({ planned })} />
        </Field>
        <Field label="FIRST DAY">
          <Day value={f.started_on} set={started_on => set({ started_on })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
      <Hint>
        One order is one batch. If the products are ready in parts, open the order and deliver each part there.
      </Hint>
    </FormWindow>
  )
}

export function OutsideWindow({ t, busy }: { t: MakingTab; busy: boolean }) {
  const { row: f, change, close } = t.outside
  if (!f) return null
  const set = (part: Partial<OutsideForm>) => change(x => ({ ...x, ...part }))
  return (
    <FormWindow title="GOODS WITHOUT AN IMPORT LINE" busy={busy} close={close} save={() => t.saveOutside(f)}>
      <div style={grid}>
        <Field label="WHAT HAPPENED">
          <Select value={f.kind} onChange={kind => set({ kind })} options={OUTSIDE} />
        </Field>
        <Field label="ZONE">
          <Select value={f.regime} onChange={regime => set({ regime })} options={ZONES} />
        </Field>
        <Field label="GOODS" required>
          <PickGoods value={f.item_code} set={item_code => set({ item_code })} />
        </Field>
        <Field label="QUANTITY" required>
          <Quantity value={f.qty} set={n => set({ qty: n })} />
        </Field>
        <Field label="DAY">
          <Day value={f.moved_on} set={moved_on => set({ moved_on })} />
        </Field>
        <Field label="NUMBER OF THE PAPER" required>
          <Input value={f.reference} maxLength={200} onChange={e => set({ reference: e.target.value })} />
        </Field>
      </div>
      <Hint>Exports and component certificates are counted by themselves. Do not enter them here again.</Hint>
    </FormWindow>
  )
}
